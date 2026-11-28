import { createPrivateKey, sign } from "node:crypto";
import { devnetUsdcMint } from "@devpack/contracts";
import {
  Connection, Keypair, TransactionMessage, VersionedTransaction,
  type AddressLookupTableAccount, type TransactionInstruction,
} from "@solana/web3.js";
import { z } from "zod";
import { CheckoutError, database, env, requireDemoUser } from "./checkout";
import { usdcAccount } from "./verify-transfer";

/**
 * The shared demo store's own Solana wallet, signed for on this server so that anyone who opens
 * the demo store can run Pollar's real withdrawal flows with it: Pollar signs the wallet in with
 * Sign In With Solana and asks it to sign each transfer it builds. The key never leaves the
 * server, and it signs only two things:
 *
 * - a Sign In With Solana message for this wallet's address, from PayOn's or Pollar's domain;
 * - a transaction whose only effect on this wallet is sending up to DEMO_WITHDRAW_CAP of devnet
 *   USDC out of its USDC account (plus compute-budget, memo and token-account creation).
 *
 * Anything else, a SOL transfer, another token, an approval or a closed account, is refused.
 */

const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const associatedTokenProgram = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const computeBudgetProgram = "ComputeBudget111111111111111111111111111111";
const memoPrograms = new Set(["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo"]);

let cached: Keypair | undefined;
function demoKeypair() {
  if (cached) return cached;
  const raw = process.env.DEMO_SETTLEMENT_SECRET;
  if (!raw) throw new CheckoutError(404, "This deployment has no demo store wallet.");
  const parsed = z.array(z.number().int().min(0).max(255)).length(64).safeParse(JSON.parse(raw));
  if (!parsed.success) throw new CheckoutError(503, "The demo store wallet is misconfigured.");
  cached = Keypair.fromSecretKey(Uint8Array.from(parsed.data));
  return cached;
}

function cap() {
  const value = BigInt(process.env.DEMO_WITHDRAW_CAP ?? "5000000");
  return value > 0n ? value : 5000000n;
}

/** At most 30 signatures a minute per server instance, and 20 USDC of withdrawals an hour for the
 *  whole demo store, so no single visitor empties it for the next one. The hourly total lives in
 *  Postgres (reserve_demo_withdrawal) so it holds across serverless instances; the in-memory list
 *  is only the fallback while that migration is not applied. */
const recent: number[] = [];
const withdrawn: { at: number; amount: bigint }[] = [];
const hourlyLimit = 20_000_000n;
async function reserveWithdrawal(amount: bigint) {
  const { data, error } = await database().rpc("reserve_demo_withdrawal", { p_amount: amount.toString(), p_limit: hourlyLimit.toString() });
  if (!error) {
    if (data !== true) throw new CheckoutError(429, "The demo store has sent its 20 USDC for this hour. Try again later.");
    return;
  }
  // PGRST202: the function is not in the schema yet (migration 202611280004 not applied).
  if (error.code !== "PGRST202") throw new CheckoutError(503, "The demo store's withdrawal limit could not be checked. Try again.");
  console.warn("reserve_demo_withdrawal is missing; using this instance's in-memory hourly limit");
  withinHourlyLimit(amount);
}

function withinHourlyLimit(amount: bigint) {
  const now = Date.now();
  while (withdrawn.length && now - withdrawn[0].at > 3_600_000) withdrawn.shift();
  const total = withdrawn.reduce((sum, entry) => sum + entry.amount, 0n);
  if (total + amount > hourlyLimit) throw new CheckoutError(429, "The demo store has sent its 20 USDC for this hour. Try again later.");
  withdrawn.push({ at: now, amount });
}
function throttle() {
  const now = Date.now();
  while (recent.length && now - recent[0] > 60_000) recent.shift();
  if (recent.length >= 30) throw new CheckoutError(429, "The demo wallet is busy. Try again in a minute.");
  recent.push(now);
}

/** The text of a Sign In With Solana message PayOn will sign: this wallet, a known domain, a nonce. */
export function acceptableSignIn(text: string, address: string, allowedHosts: string[]) {
  const lines = text.split("\n");
  const head = lines[0]?.match(/^(\S+) wants you to sign in with your Solana account:$/);
  if (!head || lines[1] !== address) return false;
  const host = head[1].toLowerCase().replace(/:\d+$/, "");
  if (!allowedHosts.some((allowed) => host === allowed || host.endsWith("." + allowed))) return false;
  return lines.some((line) => /^Nonce: \S{8,}$/.test(line));
}


type Assessment = { ok: true; amount: bigint } | { ok: false; reason: string };

/**
 * Checks a decompiled transaction before the demo wallet signs it. Pure, so it is tested on its own:
 * the wallet must be a required signer, and every instruction must be one of the allowed kinds; the
 * only ones that may move value out of the wallet are USDC transfers from its own USDC account,
 * capped in total.
 */
export function assessDemoTransaction(instructions: TransactionInstruction[], signers: string[], wallet: string, limit: bigint): Assessment {
  if (!signers.includes(wallet)) return { ok: false, reason: "The demo wallet does not sign this transaction." };
  const ownUsdc = usdcAccount(wallet);
  let total = 0n;
  for (const instruction of instructions) {
    const program = instruction.programId.toBase58();
    const data = instruction.data;
    if (program === computeBudgetProgram || memoPrograms.has(program)) continue;
    if (program === associatedTokenProgram) {
      // create (no data or 0) and create-idempotent (1) only; recover-nested (2) moves funds
      if (data.length === 0 || (data.length === 1 && (data[0] === 0 || data[0] === 1))) continue;
      return { ok: false, reason: "Only token-account creation is allowed from the associated token program." };
    }
    if (program === tokenProgram) {
      const keys = instruction.keys.map((key) => key.pubkey.toBase58());
      if (data[0] === 3 && data.length === 9) {                 // Transfer: source, destination, authority
        if (keys[0] !== ownUsdc || keys[2] !== wallet) return { ok: false, reason: "A token transfer does not come from the demo wallet's USDC account." };
        total += data.readBigUInt64LE(1);
        continue;
      }
      if (data[0] === 12 && data.length === 10) {               // TransferChecked: source, mint, destination, authority
        if (keys[0] !== ownUsdc || keys[1] !== devnetUsdcMint || keys[3] !== wallet || data[9] !== 6) {
          return { ok: false, reason: "A token transfer is not devnet USDC from the demo wallet's USDC account." };
        }
        total += data.readBigUInt64LE(1);
        continue;
      }
      return { ok: false, reason: "Only USDC transfers are allowed from the token program." };
    }
    if (instruction.keys.some((key) => key.isSigner && key.pubkey.toBase58() === wallet)) {
      return { ok: false, reason: "The transaction asks the demo wallet to sign an instruction PayOn does not allow." };
    }
  }
  if (total > limit) return { ok: false, reason: `The demo store withdraws at most ${Number(limit) / 1e6} USDC at a time.` };
  return { ok: true, amount: total };
}

async function lookupTables(connection: Connection, transaction: VersionedTransaction) {
  const tables: AddressLookupTableAccount[] = [];
  for (const lookup of transaction.message.addressTableLookups) {
    const table = await connection.getAddressLookupTable(lookup.accountKey);
    if (!table.value) throw new CheckoutError(422, "The transaction uses an address table that could not be read.");
    tables.push(table.value);
  }
  return tables;
}

const signSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("message"), value: z.base64().max(4096) }),
  z.strictObject({ kind: z.literal("transaction"), value: z.base64().max(4096) }),
]);

export async function demoWalletAddress(request: Request) {
  await requireDemoUser(request);
  return { address: demoKeypair().publicKey.toBase58() };
}

export async function demoWalletSign(request: Request, input: unknown) {
  await requireDemoUser(request);
  const parsed = signSchema.safeParse(input);
  if (!parsed.success) throw new CheckoutError(400, "Send a message or a transaction to sign.");
  const keypair = demoKeypair();
  const wallet = keypair.publicKey.toBase58();
  throttle();
  const bytes = Buffer.from(parsed.data.value, "base64");

  if (parsed.data.kind === "message") {
    const hosts = [new URL(env("APP_ORIGIN")).hostname, "pollar.xyz"];
    if (!acceptableSignIn(bytes.toString("utf8"), wallet, hosts)) throw new CheckoutError(403, "The demo wallet signs only a Sign In With Solana message for PayOn.");
    const seed = Buffer.from(keypair.secretKey.slice(0, 32));
    const key = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
    return { signature: sign(null, bytes, key).toString("base64") };
  }

  // @pollar/core hands the wallet the transaction's own bytes (since 0.12.1, also for ramp legs that
  // Pollar's service sends as hex) and re-encodes the signed bytes for whichever service asked.
  let transaction: VersionedTransaction;
  try { transaction = VersionedTransaction.deserialize(bytes); } catch {
    throw new CheckoutError(400, "The transaction could not be read.");
  }
  const connection = new Connection(env("SOLANA_RPC_URL"), "confirmed");
  const message = TransactionMessage.decompile(transaction.message, { addressLookupTableAccounts: await lookupTables(connection, transaction) });
  const signers = transaction.message.staticAccountKeys.slice(0, transaction.message.header.numRequiredSignatures).map((key) => key.toBase58());
  const verdict = assessDemoTransaction(message.instructions, signers, wallet, cap());
  if (!verdict.ok) throw new CheckoutError(403, verdict.reason);
  await reserveWithdrawal(verdict.amount);
  transaction.sign([keypair]);
  console.info("Demo wallet signed a withdrawal of", verdict.amount.toString(), "USDC base units");
  const signed = Buffer.from(transaction.serialize());
  return { transaction: signed.toString("base64") };
}

