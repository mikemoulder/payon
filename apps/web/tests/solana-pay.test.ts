import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { Keypair, PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { devnetUsdcMint } from "@devpack/contracts";
import { decimalAmount, newReference, transferRequestUrl } from "../src/server/solana-pay";
import { assessReferenceTransfer, usdcAccount } from "../src/server/verify-transfer";

const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const payer = Keypair.generate().publicKey.toBase58();
const recipient = Keypair.generate().publicKey.toBase58();
const reference = newReference();
const signature = "2".repeat(87);
const expected = { recipient, reference, signature, amount: "1500000", issuedSlot: 100 };

function walletTransfer() {
  const source = usdcAccount(payer);
  const destination = usdcAccount(recipient);
  const balance = (accountIndex: number, owner: string, amount: string) => ({
    accountIndex, owner, programId: tokenProgram.toBase58(), mint: devnetUsdcMint,
    uiTokenAmount: { amount, decimals: 6, uiAmount: null, uiAmountString: amount },
  });
  // Shape of a Phantom or Solflare Solana Pay transfer: the payer signs and pays fees,
  // and the reference rides as a read-only key on the transfer instruction. Because of that
  // extra key the RPC parses the owner as "multisigAuthority", with the reference in "signers"
  // (observed on devnet, 2026-11-28, transaction TWQtSWDj...).
  return {
    slot: 101, blockTime: 120_000,
    meta: {
      err: null as unknown,
      preTokenBalances: [balance(1, payer, "2500000"), balance(2, recipient, "500000")],
      postTokenBalances: [balance(1, payer, "1000000"), balance(2, recipient, "2000000")],
    },
    transaction: {
      signatures: [signature],
      message: {
        accountKeys: [payer, source, destination, reference].map((address, index) => ({
          pubkey: new PublicKey(address), signer: index === 0, writable: index < 3,
        })),
        instructions: [{
          program: "spl-token", programId: tokenProgram,
          parsed: {
            type: "transferChecked",
            info: { multisigAuthority: payer, signers: [reference], mint: devnetUsdcMint, source, destination, tokenAmount: { amount: "1500000", decimals: 6 } } as Record<string, unknown>,
          },
        }],
      },
    },
  };
}
const assess = (tx: ReturnType<typeof walletTransfer>, proposal = expected) =>
  assessReferenceTransfer(tx as unknown as ParsedTransactionWithMeta, proposal).kind;

test("transfer request URL carries the exact amount, devnet USDC mint and reference", () => {
  assert.equal(decimalAmount("1"), "0.000001");
  assert.equal(decimalAmount("1000000"), "1");
  assert.equal(decimalAmount("1500000"), "1.5");
  assert.equal(decimalAmount("12100005"), "12.100005");
  const url = transferRequestUrl({ recipient, amount: "1500000", reference, label: "Field Supply & Co", message: "Order A-1" });
  assert.match(url, new RegExp("^solana:" + recipient + "\\?"));
  const params = new URLSearchParams(url.slice(url.indexOf("?") + 1));
  assert.equal(params.get("amount"), "1.5");
  assert.equal(params.get("spl-token"), devnetUsdcMint);
  assert.equal(params.get("reference"), reference);
  assert.equal(params.get("label"), "Field Supply & Co");
  assert.ok(!url.includes("+"), "spaces must be percent-encoded for wallet parsers");
  assert.notEqual(newReference(), newReference());
});

test("attributes an exact any-wallet transfer and reports the on-chain payer", () => {
  const result = assessReferenceTransfer(walletTransfer() as unknown as ParsedTransactionWithMeta, expected);
  assert.deepEqual(result, { kind: "match", payer });
  const firstCredit = walletTransfer();
  firstCredit.meta.preTokenBalances.pop();
  firstCredit.meta.postTokenBalances[1].uiTokenAmount.amount = "1500000";
  assert.equal(assess(firstCredit), "match", "a receiving account created in the same transaction still matches");
  const plain = walletTransfer();
  const info = plain.transaction.message.instructions[0].parsed.info;
  info.authority = info.multisigAuthority;
  delete info.multisigAuthority;
  delete info.signers;
  assert.equal(assess(plain), "match", "a reference outside the transfer instruction parses as a plain authority");
});

test("ignores failed or unreferenced transactions", () => {
  const failed = walletTransfer();
  failed.meta.err = { InstructionError: [0, "Custom"] };
  const unreferenced = walletTransfer();
  unreferenced.transaction.message.accountKeys.pop();
  assert.equal(assess(failed), "unrelated");
  assert.equal(assess(unreferenced), "unrelated");
});

test("sends wrong amount, early slot, unsigned authority, duplicate credit or wrong delta to review", () => {
  const variants = Array.from({ length: 7 }, walletTransfer);
  variants[0].transaction.message.instructions[0].parsed.info.tokenAmount = { amount: "1400000", decimals: 6 };
  variants[1].slot = 100;
  variants[2].transaction.message.accountKeys[0].signer = false;
  variants[3].transaction.message.instructions.push(variants[3].transaction.message.instructions[0]);
  variants[4].meta.postTokenBalances[1].uiTokenAmount.amount = "1999999";
  variants[5].transaction.message.instructions[0].parsed.info.mint = Keypair.generate().publicKey.toBase58();
  // A real multisig owner: the named authority is not a transaction signer.
  variants[6].transaction.message.instructions[0].parsed.info.multisigAuthority = Keypair.generate().publicKey.toBase58();
  for (const variant of variants) assert.equal(assess(variant), "mismatch");
  assert.equal(assess(walletTransfer(), { ...expected, recipient: payer }), "mismatch", "no credit to the merchant account");
});

test("migration reserves one reusable reference per checkout and records the observed payer atomically", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon, service_role;
    `);
    for (const file of ["202611270001_verified_checkout.sql", "202611270002_solana_pay_reference.sql"]) {
      await db.exec(await readFile(new URL("../../../supabase/migrations/" + file, import.meta.url), "utf8"));
    }
    const owner = "1a2177d6-5ffd-4665-a321-d08488b70586";
    const buyer = "2b2177d6-5ffd-4665-a321-d08488b70586";
    const merchant = "3c2177d6-5ffd-4665-a321-d08488b70586";
    const payee = "3".repeat(32);
    const wallet = "2".repeat(32);
    await db.query("insert into auth.users values ($1), ($2)", [owner, buyer]);
    await db.query("insert into merchants (id, owner_id, name, slug, recipient) values ($1, $2, 'Field Supply', 'field-supply', $3)", [merchant, owner, payee]);
    const create = async (key: string) =>
      (await db.query<{ id: string }>("select id from create_checkout($1, 'counter', 1500000, null, $2)", [merchant, key])).rows[0].id;
    const reserveReference = async (payment: string, ref: string) =>
      (await db.query<{ id: string; reference: string }>("select id, reference from reserve_reference_checkout($1, $2, 100)", [payment, ref])).rows[0];
    const confirm = (attempt: string, payerAddress: string, sig: string, blockTime = Math.trunc(Date.now() / 1000)) =>
      db.query<{ status: string; signature: string }>("select status, signature from confirm_reference_checkout($1, $2, $3, 101, $4)", [attempt, sig, payerAddress, blockTime]);

    const first = await create("counter-0001");
    const attempt = await reserveReference(first, "4".repeat(43));
    const again = await reserveReference(first, "5".repeat(43));
    assert.deepEqual(again, attempt, "reopening the checkout keeps the reference already shown");
    assert.equal((await db.query<{ status: string }>("select status from payments where id = $1", [first])).rows[0].status, "confirming");
    await assert.rejects(db.query("select reserve_checkout($1, $2, $3, 100)", [first, buyer, wallet]), /payment_unavailable/);
    await assert.rejects(db.query(
      "insert into payment_attempts (payment_id, method, recipient, base_units, issued_slot) values ($1, 'solana_pay', $2, 1, 1)", [first, payee],
    ), /attempts_method_binding/);

    // The same wallet can hold a Pollar reservation for the same amount on another checkout.
    const second = await create("counter-0002");
    await db.query("select reserve_checkout($1, $2, $3, 100)", [second, buyer, wallet]);
    await assert.rejects(confirm(attempt.id, payee, "6".repeat(87)), /self_payment/);
    const paid = await Promise.all([confirm(attempt.id, wallet, "6".repeat(87)), confirm(attempt.id, wallet, "6".repeat(87))]);
    assert.deepEqual(paid.map((result) => result.rows[0].status), ["paid", "paid"]);
    assert.equal((await db.query<{ payer: string }>("select payer from payment_attempts where id = $1", [attempt.id])).rows[0].payer, wallet);
    await assert.rejects(confirm(attempt.id, wallet, "7".repeat(87)), /payment_already_paid/);
    await assert.rejects(reserveReference(first, "8".repeat(43)), /payment_unavailable/);

    const late = await create("counter-0003");
    const lateAttempt = await reserveReference(late, "9".repeat(43));
    const held = await confirm(lateAttempt.id, wallet, "8".repeat(87), Math.trunc(Date.now() / 1000) + 3600);
    assert.equal(held.rows[0].status, "review");
    assert.equal((await db.query("select signature from verified_transfers")).rows.length, 1);

    await db.exec("set role authenticated");
    await assert.rejects(db.query("select reserve_reference_checkout($1, $2, 1)", [late, "A".repeat(43)]), /permission denied/);
  } finally { await db.close(); }
});
