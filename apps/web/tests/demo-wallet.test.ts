import assert from "node:assert/strict";
import { test } from "node:test";
import { devnetUsdcMint } from "@devpack/contracts";
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { acceptableSignIn, assessDemoTransaction, recoverTransactionBytes } from "../src/server/demo-wallet";
import { usdcAccount } from "../src/server/verify-transfer";

const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const wallet = Keypair.generate().publicKey;
const address = wallet.toBase58();
const other = Keypair.generate().publicKey;
const cap = 5_000_000n;

function transferChecked(amount: bigint, source = new PublicKey(usdcAccount(address)), mint = new PublicKey(devnetUsdcMint), authority = wallet) {
  const data = Buffer.alloc(10); data[0] = 12; data.writeBigUInt64LE(amount, 1); data[9] = 6;
  return new TransactionInstruction({ programId: tokenProgram, data, keys: [
    { pubkey: source, isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false },
    { pubkey: new PublicKey(usdcAccount(other.toBase58())), isSigner: false, isWritable: true }, { pubkey: authority, isSigner: true, isWritable: false },
  ] });
}
const assess = (instructions: TransactionInstruction[], signers = [address]) => assessDemoTransaction(instructions, signers, address, cap);

test("signs a capped devnet USDC withdrawal from the demo wallet's own account", () => {
  const result = assess([ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }), transferChecked(2_000_000n)]);
  assert.deepEqual(result, { ok: true, amount: 2_000_000n });
});

test("refuses anything that could drain the demo wallet another way", () => {
  assert.equal(assess([transferChecked(6_000_000n)]).ok, false, "over the cap");
  assert.equal(assess([transferChecked(3_000_000n), transferChecked(3_000_000n)]).ok, false, "over the cap in total");
  assert.equal(assess([transferChecked(1_000_000n, new PublicKey(usdcAccount(other.toBase58())))]).ok, false, "another source account");
  assert.equal(assess([transferChecked(1_000_000n, undefined, Keypair.generate().publicKey)]).ok, false, "another mint");
  assert.equal(assess([SystemProgram.transfer({ fromPubkey: wallet, toPubkey: other, lamports: 1_000_000 })]).ok, false, "a SOL transfer");
  const approve = new TransactionInstruction({ programId: tokenProgram, data: Buffer.from([4, 1, 0, 0, 0, 0, 0, 0, 0]), keys: [] });
  assert.equal(assess([approve]).ok, false, "a token approval");
  assert.equal(assess([transferChecked(1_000_000n)], [other.toBase58()]).ok, false, "the wallet is not a signer");
});

test("signs only a Sign In With Solana message for this wallet from a known domain", () => {
  const message = (domain: string, who: string) => `${domain} wants you to sign in with your Solana account:\n${who}\n\nSign in\n\nURI: https://${domain}\nVersion: 1\nNonce: a1b2c3d4e5f6\nIssued At: 2026-11-28T10:00:00Z`;
  const hosts = ["localhost", "pollar.xyz"];
  assert.equal(acceptableSignIn(message("auth.pollar.xyz", address), address, hosts), true);
  assert.equal(acceptableSignIn(message("localhost", address), address, hosts), true);
  assert.equal(acceptableSignIn(message("localhost:3001", address), address, hosts), true, "a host with its port");
  assert.equal(acceptableSignIn(message("evil.example", address), address, hosts), false, "unknown domain");
  assert.equal(acceptableSignIn(message("localhost", other.toBase58()), address, hosts), false, "another wallet");
  assert.equal(acceptableSignIn("transfer everything", address, hosts), false, "not a sign-in message");
});

test("recovers a transaction Pollar sent as hex and the SDK decoded as base64", () => {
  const transaction = Buffer.from(Array.from({ length: 576 }, (_, i) => (i * 37) % 256));
  const asHex = transaction.toString("hex");
  const mangled = Buffer.from(asHex, "base64");               // what @pollar/core 0.12.0 hands the wallet
  assert.equal(mangled.length, 864);
  assert.deepEqual(recoverTransactionBytes(mangled), { raw: transaction, hex: true });
  const plain = Buffer.from([1, 2, 3, 250, 251]);
  assert.deepEqual(recoverTransactionBytes(plain), { raw: plain, hex: false });
});
