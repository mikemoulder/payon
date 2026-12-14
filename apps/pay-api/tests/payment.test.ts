import assert from "node:assert/strict";
import test from "node:test";
import { Keypair, TransactionMessage, VersionedTransaction, type VersionedTransactionResponse } from "@solana/web3.js";
import { billReference, encodeBill, newBill } from "../src/server/bill";
import { readPayment, signedBy, tagWithReference, transferUsdc, usdcAccount } from "../src/server/chain";
import { MemoryStore } from "../src/server/store";
import { USDC } from "../src/server/tokens";

const payer = Keypair.generate(), seller = Keypair.generate().publicKey.toBase58();
const bill = newBill({ network: "mainnet", currency: "NGN", fiatMinor: 100_000n, usdc: 723_000n, recipient: seller, expiresAt: Date.now() + 60_000, label: "Shop" });
const token = encodeBill(bill, "s");

function landed(options: { credit?: bigint; tag?: string; err?: unknown; mint?: string } = {}) {
  const { credit = bill.usdc, tag = token, err = null, mint = USDC.mainnet } = options;
  const message = new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: "11111111111111111111111111111111", instructions: [transferUsdc(payer.publicKey, seller, bill.usdc, "mainnet"), tagWithReference(payer.publicKey, billReference(tag))] }).compileToV0Message();
  const keys = message.staticAccountKeys.map((k) => k.toBase58());
  const from = keys.indexOf(usdcAccount(payer.publicKey.toBase58(), "mainnet").toBase58()), to = keys.indexOf(usdcAccount(seller, "mainnet").toBase58());
  const balance = (accountIndex: number, owner: string, amount: bigint) => ({ accountIndex, owner, mint, uiTokenAmount: { amount: amount.toString(), decimals: 6, uiAmount: null } });
  return { slot: 1, blockTime: 1, transaction: { message, signatures: [] }, meta: { err, fee: 5000, preBalances: keys.map(() => 0), postBalances: keys.map(() => 0),
    preTokenBalances: [balance(from, payer.publicKey.toBase58(), 5_000_000n), balance(to, seller, 1_000n)],
    postTokenBalances: [balance(from, payer.publicKey.toBase58(), 5_000_000n - credit), balance(to, seller, 1_000n + credit)] } } as unknown as VersionedTransactionResponse;
}
const read = (tx: VersionedTransactionResponse) => readPayment(tx, token, bill, "sig", true);

test("an exact payment carrying the bill's key settles it", () => {
  const receipt = read(landed());
  assert.equal(receipt?.payer, payer.publicKey.toBase58());
  assert.deepEqual(receipt?.paidWith, { mint: USDC.mainnet, amount: "723000", decimals: 6 });
});

test("anything else does not settle it", () => {
  assert.equal(read(landed({ credit: bill.usdc - 1n })), null, "one unit short");
  assert.equal(read(landed({ credit: bill.usdc + 1n })), null, "one unit over");
  assert.equal(read(landed({ err: { InstructionError: [0, "x"] } })), null, "failed transaction");
  assert.equal(read(landed({ mint: USDC.devnet })), null, "another token");
  assert.equal(read(landed({ tag: encodeBill({ ...bill, nonce: new Uint8Array(8) }, "s") })), null, "another bill's key");
});

test("only the connected wallet's own signature is accepted", () => {
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: "11111111111111111111111111111111", instructions: [tagWithReference(payer.publicKey, billReference(token))] }).compileToV0Message());
  assert.equal(signedBy(tx, payer.publicKey), false, "unsigned");
  tx.sign([payer]);
  assert.equal(signedBy(tx, payer.publicKey), true);
  assert.equal(signedBy(tx, Keypair.generate().publicKey), false, "someone else");
});

test("a bill accepts one payment in flight at a time", async () => {
  const store = new MemoryStore();
  const first = { billId: "b", signature: "one", lastValidBlockHeight: 10 }, second = { billId: "b", signature: "two", lastValidBlockHeight: 20 };
  assert.equal((await store.claim(first)).signature, "one");
  assert.equal((await store.claim(second)).signature, "one");
  assert.equal(await store.replace({ ...first, signature: "stale" }, second), false);
  assert.equal(await store.replace(first, second), true);
  assert.equal((await store.find("b"))?.signature, "two");
});
