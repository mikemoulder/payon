import { randomBytes } from "node:crypto";
import { devnetUsdcMint } from "@devpack/contracts";
import { PublicKey } from "@solana/web3.js";

/** A fresh 32-byte reference key. It never signs, so it need not lie on the curve. */
export function newReference() {
  return new PublicKey(randomBytes(32)).toBase58();
}

/** Base units to the shortest exact decimal, as Solana Pay amounts expect ("1", "1.5"). */
export function decimalAmount(baseUnits: string) {
  if (!/^[0-9]+$/.test(baseUnits)) throw new Error("Amount must be integer base units.");
  const digits = baseUnits.padStart(7, "0");
  const whole = digits.slice(0, -6).replace(/^0+(?=\d)/, "");
  const fraction = digits.slice(-6).replace(/0+$/, "");
  return fraction ? whole + "." + fraction : whole;
}

/** Solana Pay transfer request understood by Phantom, Solflare, Backpack and other wallets. */
export function transferRequestUrl(input: { recipient: string; amount: string; reference: string; label: string; message: string }) {
  const params = new URLSearchParams({
    amount: decimalAmount(input.amount),
    "spl-token": devnetUsdcMint,
    reference: input.reference,
    label: input.label,
    message: input.message,
  });
  return "solana:" + new PublicKey(input.recipient).toBase58() + "?" + params.toString().replace(/\+/g, "%20");
}
