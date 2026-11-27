import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { Keypair, PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { devnetUsdcMint, formatAsset, formatSol, workspaceSchema } from "@devpack/contracts";
import { incomingDeposits } from "../src/server/deposits";
import { usdcAccount } from "../src/server/verify-transfer";

const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA").toBase58();
const merchant = Keypair.generate().publicKey.toBase58();
const customer = Keypair.generate().publicKey.toBase58();
const sponsor = Keypair.generate().publicKey.toBase58();
const systemProgram = "11111111111111111111111111111111";

type Account = { address: string; signer: boolean; pre: number; post: number };
function tx(accounts: Account[], tokens: { pre: object[]; post: object[] } = { pre: [], post: [] }) {
  return {
    slot: 500, blockTime: 1_800_000_000,
    meta: {
      err: null as unknown, fee: 5000,
      preBalances: accounts.map((account) => account.pre), postBalances: accounts.map((account) => account.post),
      preTokenBalances: tokens.pre, postTokenBalances: tokens.post,
    },
    transaction: {
      signatures: ["5".repeat(87)],
      message: {
        accountKeys: accounts.map((account) => ({ pubkey: new PublicKey(account.address), signer: account.signer, writable: true })),
        instructions: [],
      },
    },
  };
}
const usdc = (accountIndex: number, owner: string, amount: string) => ({
  accountIndex, owner, programId: tokenProgram, mint: devnetUsdcMint,
  uiTokenAmount: { amount, decimals: 6, uiAmount: null, uiAmountString: amount },
});
const read = (transaction: ReturnType<typeof tx>, wallet = merchant) =>
  incomingDeposits(transaction as unknown as ParsedTransactionWithMeta, wallet);

test("records a SOL payment from any wallet at the lamports the merchant actually received", () => {
  const sent = tx([
    { address: customer, signer: true, pre: 2_000_000_000, post: 1_749_995_000 },
    { address: merchant, signer: false, pre: 10_000_000, post: 260_000_000 },
    { address: systemProgram, signer: false, pre: 1, post: 1 },
  ]);
  assert.deepEqual(read(sent), [{ asset: "SOL", amount: 250_000_000n, source: customer }]);
});

test("records a USDC payment, including to a token account created in the same transaction", () => {
  const accounts = [
    { address: sponsor, signer: true, pre: 1_000_000_000, post: 997_955_720 },
    { address: customer, signer: true, pre: 0, post: 0 },
    { address: usdcAccount(customer), signer: false, pre: 2_039_280, post: 2_039_280 },
    { address: usdcAccount(merchant), signer: false, pre: 0, post: 2_039_280 },
    { address: merchant, signer: false, pre: 0, post: 0 },
  ];
  const payment = tx(accounts, { pre: [usdc(2, customer, "9000000")], post: [usdc(2, customer, "4000000"), usdc(3, merchant, "5000000")] });
  assert.deepEqual(read(payment), [{ asset: "USDC", amount: 5_000_000n, source: customer }]);
});

test("ignores the merchant's own transactions, failures, outflows and other tokens", () => {
  const own = tx([
    { address: merchant, signer: true, pre: 500_000_000, post: 499_995_000 },
    { address: customer, signer: false, pre: 0, post: 0 },
  ], { pre: [usdc(2, merchant, "1")], post: [usdc(2, merchant, "2")] });
  assert.deepEqual(read(own), []);

  const failed = tx([
    { address: customer, signer: true, pre: 2_000_000_000, post: 1_000_000_000 },
    { address: merchant, signer: false, pre: 0, post: 1_000_000_000 },
  ]);
  failed.meta.err = { InstructionError: [0, "Custom"] };
  assert.deepEqual(read(failed), []);

  const outflow = tx([
    { address: customer, signer: true, pre: 2_000_000_000, post: 1_999_995_000 },
    { address: usdcAccount(merchant), signer: false, pre: 2_039_280, post: 2_039_280 },
  ], { pre: [usdc(1, merchant, "5000000")], post: [usdc(1, merchant, "4000000")] });
  assert.deepEqual(read(outflow), []);

  const otherMint = tx([
    { address: customer, signer: true, pre: 2_000_000_000, post: 1_999_995_000 },
    { address: usdcAccount(merchant), signer: false, pre: 2_039_280, post: 2_039_280 },
  ], { pre: [], post: [{ ...usdc(1, merchant, "5000000"), mint: Keypair.generate().publicKey.toBase58() }] });
  assert.deepEqual(read(otherMint), []);
});

test("formats SOL exactly and accepts the extended merchant workspace", () => {
  assert.equal(formatSol("1"), "0.000000001");
  assert.equal(formatSol("250000000"), "0.25");
  assert.equal(formatSol("12000000000"), "12.00");
  assert.equal(formatAsset("USDC", "1500000"), "1.50");
  const legacy = workspaceSchema.parse({ merchant: null, linkedWallet: null, usdcBalance: null, activity: [] });
  assert.deepEqual([legacy.deposits, legacy.solBalance], [[], null]);
});

test("deposit table keeps one row per transfer and asset and limits reads to the owner", async () => {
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
    for (const file of ["202611270001_verified_checkout.sql", "202611270002_solana_pay_reference.sql", "202611270003_wallet_deposits.sql"]) {
      await db.exec(await readFile(new URL("../../../supabase/migrations/" + file, import.meta.url), "utf8"));
    }
    const owner = "1a2177d6-5ffd-4665-a321-d08488b70586";
    const outsider = "2b2177d6-5ffd-4665-a321-d08488b70586";
    const store = "3c2177d6-5ffd-4665-a321-d08488b70586";
    await db.query("insert into auth.users values ($1), ($2)", [owner, outsider]);
    await db.query("insert into merchants (id, owner_id, name, slug, recipient) values ($1, $2, 'Field Supply', 'field-supply', $3)", [store, owner, merchant]);
    const insert = (asset: string, amount: number) => db.query(
      "insert into wallet_deposits (merchant_id, signature, asset, base_units, source, slot) values ($1, $2, $3, $4, $5, 500) on conflict do nothing",
      [store, "6".repeat(87), asset, amount, customer],
    );
    await insert("USDC", 5_000_000);
    await insert("USDC", 5_000_000);
    await insert("SOL", 1_000);
    assert.equal((await db.query("select 1 from wallet_deposits")).rows.length, 2);
    await assert.rejects(insert("USDT", 1), /wallet_deposits_asset_check/);
    await assert.rejects(insert("SOL", 0), /wallet_deposits_base_units_check/);

    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [outsider]);
    assert.equal((await db.query("select 1 from wallet_deposits")).rows.length, 0);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner]);
    assert.equal((await db.query("select 1 from wallet_deposits")).rows.length, 2);
    await assert.rejects(db.query("select * from wallet_scans"), /permission denied/);
    await assert.rejects(insert("SOL", 2_000), /permission denied/);
  } finally { await db.close(); }
});
