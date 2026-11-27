import { createPublicKey, verify } from "node:crypto";
import { PublicKey } from "@solana/web3.js";

const ed25519SpkiPrefix = Buffer.from("302a300506032b6570032100", "hex");

export function validWalletSignature(address: string, message: string, signature: string): boolean {
  try {
    const publicKey = createPublicKey({
      key: Buffer.concat([ed25519SpkiPrefix, new PublicKey(address).toBuffer()]),
      format: "der",
      type: "spki",
    });
    const bytes = Buffer.from(signature, "base64");
    return bytes.length === 64 && verify(null, Buffer.from(message, "utf8"), publicKey, bytes);
  } catch {
    return false;
  }
}
