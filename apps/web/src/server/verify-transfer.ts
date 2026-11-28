import { devnetUsdcMint } from "@devpack/contracts";
import { PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { z } from "zod";

const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const associatedTokenProgram = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const mint = new PublicKey(devnetUsdcMint);
const checkedAmount = z.object({ amount: z.string(), decimals: z.literal(6) });
// The RPC's jsonParsed output names the owner account "multisigAuthority" whenever the
// instruction carries extra accounts, which is how wallets attach a Solana Pay reference.
// It is the same account in both shapes; callers still require it to sign the transaction,
// which a real multisig account cannot do, so a multisig transfer is never attributed.
const transferInfo = z.object({
  authority: z.string().optional(), multisigAuthority: z.string().optional(), source: z.string(), destination: z.string(),
  amount: z.string().optional(), tokenAmount: checkedAmount.optional(), mint: z.string().optional(),
}).transform(({ multisigAuthority, ...info }) => ({ ...info, authority: info.authority ?? multisigAuthority }))
  .refine((info): info is typeof info & { authority: string } => typeof info.authority === "string");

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

type ExpectedReferenceTransfer = { recipient: string; amount: string; reference: string; issuedSlot: number; signature: string };
export type ReferenceAssessment = { kind: "match"; payer: string } | { kind: "mismatch" } | { kind: "unrelated" };

/**
 * Classifies a transaction found through a Solana Pay reference key.
 *
 * The payer is unknown until the transfer lands, so attribution rests on the unique
 * reference key plus an exact USDC credit to the merchant's canonical token account.
 * "mismatch" means the transaction carries the reference or moves USDC into the
 * merchant account but does not satisfy the checkout exactly. Callers send those to
 * review rather than ignore them, because real funds may have moved.
 */
export function assessReferenceTransfer(tx: ParsedTransactionWithMeta, expected: ExpectedReferenceTransfer): ReferenceAssessment {
  if (!tx.meta || tx.meta.err || tx.transaction.signatures[0] !== expected.signature) return { kind: "unrelated" };
  const message = tx.transaction.message;
  const keys = message.accountKeys.map((key) => key.pubkey.toBase58());
  if (!keys.includes(expected.reference)) return { kind: "unrelated" };
  if (tx.slot <= expected.issuedSlot) return { kind: "mismatch" };

  const destination = usdcAccount(expected.recipient);
  const destinationIndex = keys.indexOf(destination);
  const balanceAt = (balances: typeof tx.meta.preTokenBalances, index: number) => {
    const entry = balances?.find((balance) => balance.accountIndex === index);
    if (!entry) return undefined;
    if (entry.mint !== devnetUsdcMint || entry.uiTokenAmount.decimals !== 6) return null;
    return BigInt(entry.uiTokenAmount.amount);
  };

  const credits = message.instructions.flatMap((instruction) => {
    if (!instruction.programId.equals(tokenProgram) || !("parsed" in instruction)) return [];
    const { type, info } = instruction.parsed as { type?: string; info?: unknown };
    if (type !== "transfer" && type !== "transferChecked") return [];
    const parsed = transferInfo.safeParse(info);
    if (!parsed.success || parsed.data.destination !== destination) return [];
    return [{ type, ...parsed.data }];
  });
  if (credits.length !== 1 || destinationIndex < 0) return { kind: "mismatch" };

  const credit = credits[0];
  const amountMatches = credit.type === "transfer"
    ? credit.amount === expected.amount
    : credit.mint === devnetUsdcMint && credit.tokenAmount?.amount === expected.amount;
  const authoritySigned = message.accountKeys.some((key) => key.signer && key.pubkey.toBase58() === credit.authority);
  if (!amountMatches || !authoritySigned || credit.authority === expected.recipient || credit.source === destination) {
    return { kind: "mismatch" };
  }

  const amount = BigInt(expected.amount);
  const destBefore = balanceAt(tx.meta.preTokenBalances, destinationIndex);
  const destAfter = balanceAt(tx.meta.postTokenBalances, destinationIndex);
  const sourceIndex = keys.indexOf(credit.source);
  const srcBefore = sourceIndex < 0 ? null : balanceAt(tx.meta.preTokenBalances, sourceIndex);
  const srcAfter = sourceIndex < 0 ? null : balanceAt(tx.meta.postTokenBalances, sourceIndex);
  if (destBefore === null || typeof destAfter !== "bigint" || typeof srcBefore !== "bigint" || typeof srcAfter !== "bigint") {
    return { kind: "mismatch" };
  }
  if (destAfter - (destBefore ?? 0n) !== amount || srcBefore - srcAfter < amount) return { kind: "mismatch" };
  return { kind: "match", payer: credit.authority };
}
