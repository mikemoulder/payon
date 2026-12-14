import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { currencies, type Currency } from "./currencies";
import { PayError } from "./errors";

export type Network = "mainnet" | "devnet";

/**
 * A bill is a compact signed token, so its QR holds everything and nobody can edit the amount,
 * the seller or the expiry. The USDC amount is fixed when the seller creates it.
 */
export type Bill = {
  network: Network;
  currency: Currency;
  /** Amount in the seller's currency, in hundredths. */
  fiatMinor: bigint;
  /** What the seller receives, in USDC base units (6 decimals). */
  usdc: bigint;
  recipient: string;
  expiresAt: number;
  label: string;
  nonce: Uint8Array;
};

const version = 1;
const macLength = 16;
const fixedLength = 1 + 1 + 1 + 4 + 8 + 8 + 32 + 8;

function mac(payload: Uint8Array, secret: string) {
  return createHmac("sha256", secret).update("payon-bill").update(payload).digest().subarray(0, macLength);
}

export function newBill(input: Omit<Bill, "nonce">): Bill {
  return { ...input, nonce: randomBytes(8) };
}

export function encodeBill(bill: Bill, secret: string) {
  const label = Buffer.from(bill.label, "utf8");
  if (label.length > 40) throw new PayError(400, "Use a shorter shop name.");
  const head = Buffer.alloc(fixedLength);
  head.writeUInt8(version, 0);
  head.writeUInt8(bill.network === "devnet" ? 1 : 0, 1);
  head.writeUInt8(currencies.findIndex((c) => c.code === bill.currency), 2);
  head.writeUInt32BE(Math.floor(bill.expiresAt / 1000), 3);
  head.writeBigUInt64BE(bill.fiatMinor, 7);
  head.writeBigUInt64BE(bill.usdc, 15);
  Buffer.from(new PublicKey(bill.recipient).toBytes()).copy(head, 23);
  Buffer.from(bill.nonce).copy(head, 55);
  const payload = Buffer.concat([head, label]);
  return Buffer.concat([payload, mac(payload, secret)]).toString("base64url");
}

export function decodeBill(token: string, secret: string): Bill {
  const invalid = () => new PayError(400, "This is not a valid PayOn bill.", "bad_bill");
  if (!/^[A-Za-z0-9_-]{100,240}$/.test(token)) throw invalid();
  const bytes = Buffer.from(token, "base64url");
  if (bytes.length < fixedLength + macLength || bytes.toString("base64url") !== token) throw invalid();
  const payload = bytes.subarray(0, -macLength);
  if (!timingSafeEqual(mac(payload, secret), bytes.subarray(-macLength))) throw invalid();
  const currency = currencies[payload.readUInt8(2)];
  if (payload.readUInt8(0) !== version || !currency) throw invalid();
  return {
    network: payload.readUInt8(1) === 1 ? "devnet" : "mainnet",
    currency: currency.code,
    expiresAt: payload.readUInt32BE(3) * 1000,
    fiatMinor: payload.readBigUInt64BE(7),
    usdc: payload.readBigUInt64BE(15),
    recipient: new PublicKey(payload.subarray(23, 55)).toBase58(),
    nonce: new Uint8Array(payload.subarray(55, 63)),
    label: payload.subarray(fixedLength).toString("utf8"),
  };
}

/** A key only this bill produces. It is added to the payment, so the chain itself links the two. */
export function billReference(token: string) {
  return new PublicKey(createHash("sha256").update("payon-reference").update(token).digest()).toBase58();
}

export function billId(token: string) {
  return createHash("sha256").update("payon-id").update(token).digest("hex");
}

/** Converts the seller's price to USDC base units, rounding up by at most one millionth of a dollar. */
export function toUsdc(fiatMinor: bigint, fiatPerUsdc: number) {
  if (!Number.isFinite(fiatPerUsdc) || fiatPerUsdc <= 0) throw new Error("No exchange rate.");
  const scale = 1_000_000_000n;
  const rate = BigInt(Math.round(fiatPerUsdc * Number(scale)));
  const numerator = fiatMinor * 1_000_000n * scale;
  const denominator = rate * 100n;
  return (numerator + denominator - 1n) / denominator;
}
