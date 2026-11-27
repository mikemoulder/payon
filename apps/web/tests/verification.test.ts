import { createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { amountSchema, devnetUsdcMint, formatUsdc, parseUsdc } from "@devpack/contracts";
import { matchesUsdcTransfer, usdcAccount } from "../src/server/verify-transfer";
import { validWalletSignature } from "../src/server/wallet-signature";

const payer = Keypair.generate().publicKey.toBase58();
const recipient = Keypair.generate().publicKey.toBase58();
const sponsor = Keypair.generate().publicKey.toBase58();
const signature = "2".repeat(87);
const expected = { payer, recipient, signature, amount: "1500000", issuedSlot: 100 };

function transfer() {
  const source = usdcAccount(payer);
  const destination = usdcAccount(recipient);
  const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
  const balance = (accountIndex: number, owner: string, amount: string) => ({
    accountIndex, owner, programId: tokenProgram.toBase58(), mint: devnetUsdcMint,
    uiTokenAmount: { amount, decimals: 6, uiAmount: null, uiAmountString: amount },
  });
  return {
    slot: 101, blockTime: 120_000,
    meta: {
      err: null,
      preTokenBalances: [balance(2, payer, "2500000")],
      postTokenBalances: [balance(2, payer, "1000000"), balance(3, recipient, "1500000")],
    },
    transaction: {
      signatures: [signature],
      message: {
        accountKeys: [sponsor, payer, source, destination].map((address, index) => ({
          pubkey: new PublicKey(address), signer: index < 2, writable: true,
        })),
        instructions: [{
          program: "spl-token", programId: tokenProgram,
          parsed: {
            type: "transferChecked",
            info: { authority: payer, mint: devnetUsdcMint, source, destination, tokenAmount: { amount: "1500000", decimals: 6 } },
          },
        }],
      },
    },
  };
}
const check = (transaction: ReturnType<typeof transfer>, proposal = expected) =>
  matchesUsdcTransfer(transaction as unknown as ParsedTransactionWithMeta, proposal);

test("decimal input is exact and rejects invalid or out-of-range amounts", () => {
  assert.equal(parseUsdc("0.000001"), "1");
  assert.equal(parseUsdc("12.100005"), "12100005");
  assert.equal(formatUsdc("12100005"), "12.100005");
  for (const value of ["0", "1e-4", "-1", "1000.000001", "0.0000001", "NaN"]) {
    assert.throws(() => parseUsdc(value));
    assert.equal(amountSchema.safeParse(value).success, false);
  }
});

test("accepts a sponsored canonical USDC transfer and new receiving ATA", () => {
  assert.equal(check(transfer()), true);
});

test("rejects an old transfer, substituted payer, recipient, amount, or signature", () => {
  for (const changes of [
    { issuedSlot: 101 }, { payer: sponsor }, { recipient: sponsor }, { amount: "1500001" }, { signature: "3".repeat(87) },
  ]) assert.equal(check(transfer(), { ...expected, ...changes }), false);
});

test("rejects wrong mint, missing signer, extra transfer and wrong balance delta", () => {
  const variants = [transfer(), transfer(), transfer(), transfer()];
  variants[0].transaction.message.instructions[0].parsed.info.mint = sponsor;
  variants[1].transaction.message.accountKeys[1].signer = false;
  variants[2].transaction.message.instructions.push(variants[2].transaction.message.instructions[0]);
  variants[3].meta.postTokenBalances[1].uiTokenAmount.amount = "1499999";
  for (const variant of variants) assert.equal(check(variant), false);
});

test("verifies a detached wallet signature and rejects the wrong wallet or challenge", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const rawKey = createPublicKey({ key: publicKey.export({ type: "spki", format: "der" }), type: "spki", format: "der" })
    .export({ type: "spki", format: "der" }).subarray(-32);
  const address = new PublicKey(rawKey).toBase58();
  const challenge = "Link this wallet to Merchant";
  const proof = sign(null, Buffer.from(challenge), privateKey).toString("base64");
  assert.equal(validWalletSignature(address, challenge, proof), true);
  assert.equal(validWalletSignature(address, challenge + "!", proof), false);
  assert.equal(validWalletSignature(payer, challenge, proof), false);
});
