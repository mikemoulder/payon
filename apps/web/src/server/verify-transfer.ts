import { devnetUsdcMint } from "@devpack/contracts";
import { PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { z } from "zod";

const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const associatedTokenProgram = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const mint = new PublicKey(devnetUsdcMint);
const checkedAmount = z.object({ amount: z.string(), decimals: z.literal(6) });
const transferInfo = z.object({
  authority: z.string(), source: z.string(), destination: z.string(),
  amount: z.string().optional(), tokenAmount: checkedAmount.optional(), mint: z.string().optional(),
});

export function usdcAccount(owner: string) {
  return PublicKey.findProgramAddressSync(
    [new PublicKey(owner).toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()],
    associatedTokenProgram,
  )[0].toBase58();
}

type ExpectedTransfer = { payer: string; recipient: string; amount: string; issuedSlot: number; signature: string };

export function matchesUsdcTransfer(tx: ParsedTransactionWithMeta, expected: ExpectedTransfer): boolean {
  if (!tx.meta || tx.meta.err || tx.slot <= expected.issuedSlot || tx.transaction.signatures[0] !== expected.signature) return false;
  if (expected.payer === expected.recipient) return false;
  const message = tx.transaction.message;
  if (!message.accountKeys.some((key) => key.signer && key.pubkey.toBase58() === expected.payer)) return false;

  const source = usdcAccount(expected.payer);
  const destination = usdcAccount(expected.recipient);
  const matchedInstructions = message.instructions.filter((instruction) => {
    if (!instruction.programId.equals(tokenProgram) || !("parsed" in instruction)) return false;
    const { type, info } = instruction.parsed as { type?: string; info?: unknown };
    const parsed = transferInfo.safeParse(info);
    if (!parsed.success) return false;
    const fields = parsed.data;
    if (fields.authority !== expected.payer || fields.source !== source || fields.destination !== destination) return false;
    if (type === "transfer") return fields.amount === expected.amount;
    return type === "transferChecked" && fields.mint === devnetUsdcMint && fields.tokenAmount?.amount === expected.amount;
  });
  if (matchedInstructions.length !== 1) return false;

  const indexOf = (address: string) => message.accountKeys.findIndex((key) => key.pubkey.toBase58() === address);
  const sourceIndex = indexOf(source);
  const destinationIndex = indexOf(destination);
  if (sourceIndex < 0 || destinationIndex < 0) return false;

  const amountAt = (balances: typeof tx.meta.preTokenBalances, index: number, owner: string) => {
    const entry = balances?.find((balance) => balance.accountIndex === index);
    if (!entry) return undefined;
    if (entry.mint !== devnetUsdcMint || entry.owner !== owner || entry.uiTokenAmount.decimals !== 6) return null;
    return BigInt(entry.uiTokenAmount.amount);
  };
  const srcBefore = amountAt(tx.meta.preTokenBalances, sourceIndex, expected.payer);
  const srcAfter = amountAt(tx.meta.postTokenBalances, sourceIndex, expected.payer);
  const destBefore = amountAt(tx.meta.preTokenBalances, destinationIndex, expected.recipient);
  const destAfter = amountAt(tx.meta.postTokenBalances, destinationIndex, expected.recipient);
  if (typeof srcBefore !== "bigint" || typeof srcAfter !== "bigint" || destBefore === null || typeof destAfter !== "bigint") return false;
  const amount = BigInt(expected.amount);
  return srcBefore - srcAfter === amount && destAfter - (destBefore ?? 0n) === amount;
}
