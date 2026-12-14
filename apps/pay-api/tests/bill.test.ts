import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@solana/web3.js";
import { billId, billReference, decodeBill, encodeBill, newBill, toUsdc } from "../src/server/bill";

const secret = "test-secret";
const recipient = Keypair.generate().publicKey.toBase58();
const make = () => newBill({ network: "mainnet", currency: "NGN", fiatMinor: 1_500_000n, usdc: 10_850_537n, recipient, expiresAt: 1_800_000_000_000, label: "Ada’s Shoes" });

test("a bill survives its QR code unchanged", () => {
  const bill = make();
  const back = decodeBill(encodeBill(bill, secret), secret);
  assert.deepEqual({ ...back, nonce: [...back.nonce] }, { ...bill, nonce: [...bill.nonce] });
});

test("changing any byte of a bill makes it invalid", () => {
  const bytes = Buffer.from(encodeBill(make(), secret), "base64url");
  for (let i = 0; i < bytes.length; i++) {
    const copy = Buffer.from(bytes);
    copy[i] ^= 1;
    assert.throws(() => decodeBill(copy.toString("base64url"), secret), /not a valid PayOn bill/, `byte ${i}`);
  }
});

test("a bill signed with another key is refused", () => {
  assert.throws(() => decodeBill(encodeBill(make(), "other"), secret), /not a valid PayOn bill/);
});

test("two bills for the same sale have different keys on chain", () => {
  const a = encodeBill(make(), secret), b = encodeBill(make(), secret);
  assert.notEqual(billReference(a), billReference(b));
  assert.notEqual(billId(a), billId(b));
});

test("conversion rounds up by less than one base unit", () => {
  assert.equal(toUsdc(1_500_000n, 1500), 10_000_000n);
  assert.equal(toUsdc(100n, 3), 333_334n);
  assert.throws(() => toUsdc(100n, 0));
  assert.throws(() => toUsdc(100n, Number.NaN));
});
