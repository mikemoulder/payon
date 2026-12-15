import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { z } from "zod";
import { env } from "./env";
import { PayError } from "./errors";

const quoteSchema = z.looseObject({
  inputMint: z.string(), outputMint: z.string(), inAmount: z.string(), outAmount: z.string(), otherAmountThreshold: z.string(),
  swapMode: z.literal("ExactOut"), slippageBps: z.number(), routePlan: z.array(z.looseObject({ swapInfo: z.looseObject({ label: z.string().optional() }) })),
});
export type Quote = z.infer<typeof quoteSchema>;

const instructionSchema = z.object({ programId: z.string(), accounts: z.array(z.object({ pubkey: z.string(), isSigner: z.boolean(), isWritable: z.boolean() })), data: z.string() });
const swapSchema = z.object({
  setupInstructions: z.array(instructionSchema).nullish(), swapInstruction: instructionSchema, cleanupInstruction: instructionSchema.nullish(),
  otherInstructions: z.array(instructionSchema).nullish(), addressLookupTableAddresses: z.array(z.string()).nullish(),
});

async function call(path: string, init?: RequestInit) {
  const key = env.jupiterKey();
  const origin = key ? "https://api.jup.ag" : "https://lite-api.jup.ag";
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(origin + path, { ...init, headers: { "content-type": "application/json", ...(key ? { "x-api-key": key } : {}) }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (response.status === 429 && attempt < 3) { await new Promise((r) => setTimeout(r, 500 * attempt)); continue; }
    return response;
  }
}

const exactInSchema = z.looseObject({
  inputMint: z.string(), outputMint: z.string(), inAmount: z.string(), outAmount: z.string(), otherAmountThreshold: z.string(), priceImpactPct: z.string().nullish(),
  swapMode: z.literal("ExactIn"), slippageBps: z.number(), routePlan: z.array(z.looseObject({ swapInfo: z.looseObject({ label: z.string().optional() }) })),
});
export type ExactInQuote = z.infer<typeof exactInSchema>;

/** A quote that spends exactly `amount` of the input token, for the wallet's own swaps. */
export async function exactInQuote(inputMint: string, outputMint: string, amount: bigint): Promise<ExactInQuote | null> {
  const query = new URLSearchParams({ inputMint, outputMint, amount: amount.toString(), swapMode: "ExactIn", slippageBps: "50", restrictIntermediateTokens: "true" });
  const response = await call("/swap/v1/quote?" + query);
  if (response.status >= 500 || response.status === 429) throw new Error(`Jupiter answered ${response.status}`);
  if (!response.ok) return null;
  const quote = exactInSchema.safeParse(await response.json());
  if (!quote.success || quote.data.inAmount !== amount.toString() || quote.data.inputMint !== inputMint || quote.data.outputMint !== outputMint) return null;
  return quote.data;
}

/** The whole swap as one transaction, the wallet as its only signer. */
export async function swapTransaction(quote: ExactInQuote, payer: string) {
  const response = await call("/swap/v1/swap", { method: "POST", body: JSON.stringify({ quoteResponse: quote, userPublicKey: payer, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 500_000, priorityLevel: "high" } } }) });
  if (!response.ok) throw new PayError(409, "The swap route changed. Try again.", "route");
  return z.object({ swapTransaction: z.string() }).parse(await response.json()).swapTransaction;
}

/** A quote that delivers exactly `amount` of USDC, or null when no route can. */
export async function exactOutQuote(inputMint: string, outputMint: string, amount: bigint): Promise<Quote | null> {
  const query = new URLSearchParams({ inputMint, outputMint, amount: amount.toString(), swapMode: "ExactOut", slippageBps: "100", maxAccounts: "40" });
  const response = await call("/swap/v1/quote?" + query);
  if (response.status >= 500 || response.status === 429) throw new Error(`Jupiter answered ${response.status}`);
  if (!response.ok) return null;
  const quote = quoteSchema.safeParse(await response.json());
  if (!quote.success || quote.data.outAmount !== amount.toString() || quote.data.inputMint !== inputMint || quote.data.outputMint !== outputMint) return null;
  return quote.data;
}

const toInstruction = (ix: z.infer<typeof instructionSchema>) => new TransactionInstruction({
  programId: new PublicKey(ix.programId), data: Buffer.from(ix.data, "base64"),
  keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
});

/** The swap as instructions, paying out to the seller's own USDC account. */
export async function swapInstructions(quote: Quote, payer: string, destinationTokenAccount: string) {
  const response = await call("/swap/v1/swap-instructions", { method: "POST", body: JSON.stringify({ quoteResponse: quote, userPublicKey: payer, destinationTokenAccount, wrapAndUnwrapSol: true }) });
  if (!response.ok) throw new PayError(409, "The swap route changed. Try again.", "route");
  const swap = swapSchema.parse(await response.json());
  return {
    instructions: [...(swap.setupInstructions ?? []), swap.swapInstruction, ...(swap.cleanupInstruction ? [swap.cleanupInstruction] : []), ...(swap.otherInstructions ?? [])].map(toInstruction),
    lookupTables: swap.addressLookupTableAddresses ?? [],
  };
}
