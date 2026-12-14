import { createPublicKey, verify } from "node:crypto";
import { Connection, PublicKey, SystemProgram, TransactionInstruction, VersionedTransaction, type VersionedTransactionResponse } from "@solana/web3.js";
import { billReference, type Bill, type Network } from "./bill";
import { env } from "./env";
import { PayError } from "./errors";
import { SOL, USDC } from "./tokens";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

const connections = new Map<string, Connection>();
export function connection(network: Network) {
  const url = env.rpc(network);
  const existing = connections.get(url);
  if (existing) return existing;
  const created = new Connection(url, "confirmed");
  connections.set(url, created);
  return created;
}

export function walletAddress(value: string) {
  let key: PublicKey;
  try { key = new PublicKey(value); } catch { throw new PayError(400, "That is not a Solana address.", "bad_address"); }
  if (!PublicKey.isOnCurve(key.toBytes())) throw new PayError(400, "Use a wallet address, not a token or program account.", "bad_address");
  return key;
}

export function usdcAccount(owner: string, network: Network) {
  return PublicKey.findProgramAddressSync([new PublicKey(owner).toBuffer(), TOKEN_PROGRAM.toBuffer(), new PublicKey(USDC[network]).toBuffer()], ATA_PROGRAM)[0];
}

/** Creates the seller's USDC account when it does not exist yet; does nothing when it does. */
export function createUsdcAccount(payer: PublicKey, owner: string, network: Network) {
  return new TransactionInstruction({ programId: ATA_PROGRAM, data: Buffer.from([1]), keys: [
    { pubkey: payer, isSigner: true, isWritable: true }, { pubkey: usdcAccount(owner, network), isSigner: false, isWritable: true },
    { pubkey: new PublicKey(owner), isSigner: false, isWritable: false }, { pubkey: new PublicKey(USDC[network]), isSigner: false, isWritable: false },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
  ] });
}

export function transferUsdc(payer: PublicKey, recipient: string, amount: bigint, network: Network) {
  const data = Buffer.alloc(10);
  data.writeUInt8(12, 0); data.writeBigUInt64LE(amount, 1); data.writeUInt8(6, 9);
  return new TransactionInstruction({ programId: TOKEN_PROGRAM, data, keys: [
    { pubkey: usdcAccount(payer.toBase58(), network), isSigner: false, isWritable: true }, { pubkey: new PublicKey(USDC[network]), isSigner: false, isWritable: false },
    { pubkey: usdcAccount(recipient, network), isSigner: false, isWritable: true }, { pubkey: payer, isSigner: true, isWritable: false },
  ] });
}

/** A transfer of nothing to yourself that carries the bill's reference key into the transaction. */
export function tagWithReference(payer: PublicKey, reference: string) {
  const ix = SystemProgram.transfer({ fromPubkey: payer, toPubkey: payer, lamports: 0 });
  ix.keys.push({ pubkey: new PublicKey(reference), isSigner: false, isWritable: false });
  return ix;
}

/** Balances straight from the chain. CoinGecko values them; this decides what can be spent. */
export async function chainBalances(wallet: PublicKey, network: Network) {
  const rpc = connection(network);
  const [lamports, classic, extended] = await Promise.all([
    rpc.getBalance(wallet, "confirmed"),
    rpc.getParsedTokenAccountsByOwner(wallet, { programId: TOKEN_PROGRAM }, "confirmed"),
    rpc.getParsedTokenAccountsByOwner(wallet, { programId: TOKEN_2022 }, "confirmed"),
  ]);
  const tokens = new Map<string, bigint>(), decimals = new Map<string, number>([[SOL, 9]]);
  for (const { account } of [...classic.value, ...extended.value]) {
    const info = account.data.parsed?.info as { mint?: string; state?: string; tokenAmount?: { amount?: string; decimals?: number } } | undefined;
    if (!info?.mint || info.state !== "initialized" || !info.tokenAmount?.amount) continue;
    // Jupiter spends one token account, so the largest counts, not the sum.
    const amount = BigInt(info.tokenAmount.amount);
    if (amount > (tokens.get(info.mint) ?? 0n)) tokens.set(info.mint, amount);
    decimals.set(info.mint, info.tokenAmount.decimals ?? 0);
  }
  return { lamports: BigInt(lamports), tokens, decimals };
}

export async function usdcUnits(account: PublicKey, network: Network): Promise<bigint | null> {
  const info = await connection(network).getAccountInfo(account, "confirmed");
  return info ? Buffer.from(info.data).readBigUInt64LE(64) : null;
}

/** Runs the payment without sending it and checks that the seller would receive exactly the bill. */
export async function rehearse(tx: VersionedTransaction, bill: Bill, sigVerify: boolean) {
  const rpc = connection(bill.network);
  const account = usdcAccount(bill.recipient, bill.network);
  const before = (await usdcUnits(account, bill.network)) ?? 0n;
  const { value } = await rpc.simulateTransaction(tx, { commitment: "confirmed", ...(sigVerify ? { sigVerify: true } : { sigVerify: false, replaceRecentBlockhash: true }), accounts: { encoding: "base64", addresses: [account.toBase58()] } });
  if (value.err) return { ok: false as const, error: JSON.stringify(value.err), logs: value.logs ?? [] };
  const data = value.accounts?.[0]?.data?.[0];
  const after = data ? Buffer.from(data, "base64").readBigUInt64LE(64) : 0n;
  return after - before === bill.usdc ? { ok: true as const } : { ok: false as const, error: "wrong_amount", logs: [] };
}

const ed25519Prefix = Buffer.from("302a300506032b6570032100", "hex");
export function signedBy(tx: VersionedTransaction, payer: PublicKey) {
  if (!tx.message.staticAccountKeys[0]?.equals(payer) || tx.message.header.numRequiredSignatures !== 1) return false;
  const key = createPublicKey({ key: Buffer.concat([ed25519Prefix, payer.toBuffer()]), format: "der", type: "spki" });
  return verify(null, tx.message.serialize(), key, tx.signatures[0]);
}

export type Receipt = { signature: string; payer: string; paidWith: { mint: string; amount: string; decimals: number }; usdc: string; feeLamports: number; at: number | null; slot: number; final: boolean };

/** Reads a payment back from the chain. It settles a bill only if it carries the bill's key and paid the seller exactly. */
export function readPayment(tx: VersionedTransactionResponse, token: string, bill: Bill, signature: string, final: boolean): Receipt | null {
  if (!tx.meta || tx.meta.err) return null;
  const keys = [...tx.transaction.message.staticAccountKeys, ...(tx.meta.loadedAddresses?.writable ?? []), ...(tx.meta.loadedAddresses?.readonly ?? [])].map((k) => new PublicKey(k).toBase58());
  if (!keys.includes(billReference(token))) return null;
  const seller = keys.indexOf(usdcAccount(bill.recipient, bill.network).toBase58());
  if (seller < 0) return null;
  const pre = tx.meta.preTokenBalances ?? [], post = tx.meta.postTokenBalances ?? [];
  const units = (list: typeof pre, index: number) => BigInt(list.find((b) => b.accountIndex === index)?.uiTokenAmount.amount ?? "0");
  const credit = post.find((b) => b.accountIndex === seller);
  if (credit?.mint !== USDC[bill.network] || units(post, seller) - units(pre, seller) !== bill.usdc) return null;

  const payer = keys[0];
  let paidWith = { mint: SOL, amount: BigInt(tx.meta.preBalances[0] - tx.meta.postBalances[0] - tx.meta.fee).toString(), decimals: 9 };
  for (const balance of pre) {
    if (balance.owner !== payer || balance.accountIndex === seller || balance.mint === SOL) continue;
    const spent = units(pre, balance.accountIndex) - units(post, balance.accountIndex);
    if (spent > 0n) { paidWith = { mint: balance.mint, amount: spent.toString(), decimals: balance.uiTokenAmount.decimals }; break; }
  }
  return { signature, payer, paidWith, usdc: bill.usdc.toString(), feeLamports: tx.meta.fee, at: tx.blockTime ? tx.blockTime * 1000 : null, slot: tx.slot, final };
}

/** Finds the payment for a bill through its reference key. */
export async function findPayment(token: string, bill: Bill): Promise<Receipt | null> {
  const rpc = connection(bill.network);
  const found = await rpc.getSignaturesForAddress(new PublicKey(billReference(token)), { limit: 10 }, "confirmed");
  for (const item of found.reverse()) {
    if (item.err) continue;
    // Anyone can attach the key to a transaction of their own, so one that cannot be read is skipped.
    const tx = await rpc.getTransaction(item.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null);
    const receipt = tx && readPayment(tx, token, bill, item.signature, item.confirmationStatus === "finalized");
    if (receipt) return receipt;
  }
  return null;
}
