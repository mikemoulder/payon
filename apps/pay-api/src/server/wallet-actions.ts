import { ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { z } from "zod";
import type { Network } from "./bill";
import { connection, signedBy, walletAddress } from "./chain";
import { markets } from "./coingecko";
import { PayError } from "./errors";
import { exactInQuote, swapTransaction } from "./jupiter";
import { SOL, USDC } from "./tokens";

const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
/** Lamports kept back when sending SOL, so the wallet can still pay network fees afterwards. */
const SEND_RESERVE = 1_000_000n;

export function mintAddress(value: string) {
  try { return new PublicKey(value); } catch { throw new PayError(400, "That is not a Solana token address.", "bad_mint"); }
}

/** The mint's program (classic or Token-2022) and decimals, read from the chain. */
async function mintInfo(mint: PublicKey, network: Network) {
  const { value } = await connection(network).getParsedAccountInfo(mint, "confirmed");
  const parsed = value && "parsed" in value.data ? value.data.parsed as { type?: string; info?: { decimals?: number } } : null;
  if (!value || parsed?.type !== "mint" || typeof parsed.info?.decimals !== "number") throw new PayError(404, "No token exists at that address on this network.", "no_mint");
  return { program: value.owner, decimals: parsed.info.decimals };
}

const ata = (owner: PublicKey, mint: PublicKey, program: PublicKey) => PublicKey.findProgramAddressSync([owner.toBuffer(), program.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];

/** A token named by its address, for importing one the wallet scan did not list. */
export async function tokenInfo(mintText: string, network: Network, walletText?: string) {
  const mint = mintAddress(mintText);
  const key = mint.toBase58();
  if (key === SOL) {
    const market = network === "mainnet" ? await markets([SOL]).then((m) => m.get(SOL) ?? null).catch(() => null) : null;
    const held = walletText ? (await connection(network).getBalance(walletAddress(walletText), "confirmed")).toString() : null;
    return { mint: key, symbol: "SOL", name: "Solana", image: market?.image ?? null, decimals: 9, priceUsd: market?.priceUsd || null, held };
  }
  const [{ decimals }, market] = await Promise.all([mintInfo(mint, network), network === "mainnet" ? markets([key]).then((m) => m.get(key) ?? null).catch(() => null) : Promise.resolve(null)]);
  let held: string | null = null;
  if (walletText) {
    const accounts = await connection(network).getParsedTokenAccountsByOwner(walletAddress(walletText), { mint }, "confirmed");
    held = accounts.value.reduce((sum, { account }) => sum + BigInt((account.data.parsed?.info?.tokenAmount?.amount as string | undefined) ?? "0"), 0n).toString();
  }
  return { mint: key, symbol: market?.symbol ?? key.slice(0, 4).toUpperCase(), name: market?.name ?? "Unlisted token", image: market?.image ?? null, decimals, priceUsd: market?.priceUsd || null, held };
}

async function finish(payer: PublicKey, instructions: TransactionInstruction[], network: Network) {
  const { blockhash } = await connection(network).getLatestBlockhash("confirmed");
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions }).compileToV0Message());
  return Buffer.from(tx.serialize()).toString("base64");
}

/** Sends SOL or any token to another wallet. Creates the receiver's token account when it has none. */
export async function buildTransfer(input: { wallet: string; network: Network; mint: string; to: string; amount: string }) {
  const from = walletAddress(input.wallet);
  let to: PublicKey;
  try { to = walletAddress(input.to); } catch { throw new PayError(400, "Send to a wallet address. That one is not a Solana wallet.", "bad_to"); }
  if (to.equals(from)) throw new PayError(400, "That is your own wallet.", "self");
  const amount = BigInt(input.amount);
  if (amount <= 0n) throw new PayError(400, "Enter an amount to send.", "bad_amount");
  const rpc = connection(input.network);
  const instructions: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units: 60_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 })];

  if (input.mint === SOL) {
    const lamports = BigInt(await rpc.getBalance(from, "confirmed"));
    if (amount + SEND_RESERVE > lamports) throw new PayError(400, "That leaves too little SOL for the network fee. Send a little less.", "balance");
    instructions.push(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: amount }));
    return { transaction: await finish(from, instructions, input.network) };
  }

  const mint = mintAddress(input.mint);
  const [{ program, decimals }, owned, lamports] = await Promise.all([mintInfo(mint, input.network), rpc.getParsedTokenAccountsByOwner(from, { mint }, "confirmed"), rpc.getBalance(from, "confirmed")]);
  const source = owned.value.map(({ pubkey, account }) => ({ pubkey, amount: BigInt((account.data.parsed?.info?.tokenAmount?.amount as string | undefined) ?? "0") })).sort((a, b) => (b.amount > a.amount ? 1 : -1))[0];
  if (!source || source.amount < amount) throw new PayError(400, "You do not have that much of this token.", "balance");
  const destination = ata(to, mint, program);
  const opens = !(await rpc.getAccountInfo(destination, "confirmed"));
  if (BigInt(lamports) < 30_000n + (opens ? 2_039_280n : 0n)) throw new PayError(400, "Your wallet needs a little SOL for the network fee.", "no_fee");
  if (opens) instructions.push(new TransactionInstruction({ programId: ATA_PROGRAM, data: Buffer.from([1]), keys: [
    { pubkey: from, isSigner: true, isWritable: true }, { pubkey: destination, isSigner: false, isWritable: true }, { pubkey: to, isSigner: false, isWritable: false },
    { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: program, isSigner: false, isWritable: false },
  ] }));
  const data = Buffer.alloc(10);
  data.writeUInt8(12, 0); data.writeBigUInt64LE(amount, 1); data.writeUInt8(decimals, 9);
  instructions.push(new TransactionInstruction({ programId: program, data, keys: [
    { pubkey: source.pubkey, isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false },
    { pubkey: destination, isSigner: false, isWritable: true }, { pubkey: from, isSigner: true, isWritable: false },
  ] }));
  return { transaction: await finish(from, instructions, input.network), opensAccount: opens };
}

const usd = (raw: string, decimals: number, price: number | undefined) => price ? (Number(raw) / 10 ** decimals) * price : null;

/** A live swap price, with what it costs against CoinGecko's market price. Mainnet only: Jupiter has no devnet. */
export async function swapQuote(input: { inputMint: string; outputMint: string; amount: string }) {
  if (input.inputMint === input.outputMint) throw new PayError(400, "Choose two different tokens.", "same");
  const amount = BigInt(input.amount);
  if (amount <= 0n) throw new PayError(400, "Enter an amount to swap.", "bad_amount");
  const [quote, prices, infoIn, infoOut] = await Promise.all([
    exactInQuote(input.inputMint, input.outputMint, amount), markets([input.inputMint, input.outputMint]).catch(() => new Map()),
    decimalsOf(input.inputMint), decimalsOf(input.outputMint),
  ]);
  if (!quote) throw new PayError(409, "No exchange can swap these tokens right now.", "route");
  const inUsd = usd(quote.inAmount, infoIn, prices.get(input.inputMint)?.priceUsd), outUsd = usd(quote.outAmount, infoOut, prices.get(input.outputMint)?.priceUsd);
  return {
    inAmount: quote.inAmount, outAmount: quote.outAmount, minimumOut: quote.otherAmountThreshold, inDecimals: infoIn, outDecimals: infoOut,
    inUsd, outUsd, cost: inUsd && outUsd ? (inUsd - outUsd) / inUsd : null, priceImpact: Number(quote.priceImpactPct ?? 0), slippageBps: quote.slippageBps,
    via: [...new Set(quote.routePlan.map((leg) => leg.swapInfo.label ?? "DEX"))], quotedAt: Date.now(),
  };
}

const known: Record<string, number> = { [SOL]: 9, [USDC.mainnet]: 6 };
async function decimalsOf(mint: string) {
  return known[mint] ?? (await mintInfo(mintAddress(mint), "mainnet")).decimals;
}

/** The swap as one transaction for the wallet to sign, on a fresh quote. */
export async function buildSwap(input: { wallet: string; inputMint: string; outputMint: string; amount: string }) {
  const wallet = walletAddress(input.wallet);
  const quote = await exactInQuote(input.inputMint, input.outputMint, BigInt(input.amount));
  if (!quote) throw new PayError(409, "No exchange can swap these tokens right now.", "route");
  const lamports = BigInt(await connection("mainnet").getBalance(wallet, "confirmed"));
  if (lamports < 3_000_000n) throw new PayError(400, "Your wallet needs a little SOL (about 0.003) for the network fee and token accounts.", "no_fee");
  const transaction = await swapTransaction(quote, wallet.toBase58());
  const tx = VersionedTransaction.deserialize(Buffer.from(transaction, "base64"));
  const { value } = await connection("mainnet").simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  if (value.err) {
    console.error("swap rehearsal failed", JSON.stringify(value.err), (value.logs ?? []).slice(-3).join(" | "));
    throw new PayError(409, "A test run of this swap failed, so PayOn stopped it. Nothing was spent. Try a smaller amount or try again.", "rehearsal");
  }
  return { transaction, outAmount: quote.outAmount, minimumOut: quote.otherAmountThreshold };
}

const signatureText = (bytes: Uint8Array) => {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = BigInt("0x" + Buffer.from(bytes).toString("hex")), text = "";
  while (value > 0n) { text = alphabet[Number(value % 58n)] + text; value /= 58n; }
  for (const byte of bytes) { if (byte !== 0) break; text = "1" + text; }
  return text;
};

/** Sends a transfer or swap the wallet signed, and resends the same bytes until the network confirms it. */
export async function relay(input: { wallet: string; network: Network; transaction: string }) {
  const wallet = walletAddress(input.wallet);
  let tx: VersionedTransaction;
  const wire = Buffer.from(input.transaction, "base64");
  try { tx = VersionedTransaction.deserialize(wire); } catch { throw new PayError(400, "The wallet returned an unreadable transaction.", "bad_transaction"); }
  if (!signedBy(tx, wallet)) throw new PayError(400, "This transaction was not signed by the connected wallet.", "bad_signature");
  const signature = signatureText(tx.signatures[0]);
  const rpc = connection(input.network);
  const known = await rpc.getSignatureStatus(signature, { searchTransactionHistory: true });
  if (!known.value) {
    const { value } = await rpc.simulateTransaction(tx, { sigVerify: true, commitment: "confirmed" });
    if (value.err) throw new PayError(409, "A test run failed, so PayOn did not send it. Nothing was spent. Try again.", "rehearsal");
  }
  for (let attempt = 0; attempt < 14; attempt++) {
    const { value } = await rpc.getSignatureStatus(signature);
    if (value?.err) throw new PayError(409, "The network rejected it. Nothing was spent.", "failed");
    if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return { signature, status: "confirmed" as const };
    await rpc.sendRawTransaction(wire, { skipPreflight: true, maxRetries: 0 }).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return { signature, status: "sent" as const };
}

/** Whether a sent transaction has landed. */
export async function transactionStatus(signature: string, network: Network) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) throw new PayError(400, "That is not a transaction signature.", "bad_signature");
  const { value } = await connection(network).getSignatureStatus(signature, { searchTransactionHistory: true });
  return { signature, status: value?.err ? "failed" : value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized" ? "confirmed" : value ? "sent" : "unknown" };
}

export const networkSchema = z.enum(["mainnet", "devnet"]);
