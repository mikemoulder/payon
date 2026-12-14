import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Connection, PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { createClient } from "@supabase/supabase-js";
import {
  addressSchema, agentOrderReference, checkoutIdSchema, checkoutTokenSchema, createPaymentSchema, devnetUsdcMint,
  idempotencyKeySchema, parseAgentOrderReference, paymentViewSchema, signatureSchema, type SolanaPayRequest,
} from "@devpack/contracts";
import { z } from "zod";
import { incomingDeposits } from "./deposits";
import { newReference, transferRequestUrl } from "./solana-pay";
import { assessReferenceTransfer, matchesUsdcTransfer, usdcAccount } from "./verify-transfer";
import { validWalletSignature } from "./wallet-signature";

export class CheckoutError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function env(name: string) {
  const value = process.env[name];
  if (!value) throw new CheckoutError(503, "This checkout service has not been configured.");
  return value;
}

export function database() {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const devnetGenesis = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

function rpc() {
  return new Connection(env("SOLANA_RPC_URL"), {
    commitment: "finalized",
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8_000) }),
    disableRetryOnRateLimit: true,
  });
}

/**
 * Fetches finalized transactions one at a time. The public devnet RPC rejects
 * batched lookups above about three transactions with HTTP 429, and the connection
 * disables automatic retries, so a batch would fail outright instead of slowing down.
 */
async function parsedTransactions(connection: Connection, signatures: string[]) {
  const transactions: (ParsedTransactionWithMeta | null)[] = [];
  for (const signature of signatures) {
    transactions.push(await connection.getParsedTransaction(signature, { commitment: "finalized", maxSupportedTransactionVersion: 1 }));
  }
  return transactions;
}

function token(id: string) {
  const secret = env("CHECKOUT_TOKEN_SECRET");
  if (Buffer.byteLength(secret) < 32) throw new CheckoutError(503, "This checkout service has not been configured.");
  return createHmac("sha256", secret).update("checkout:v1:" + id).digest("base64url");
}

function requireCheckoutToken(id: string, supplied: unknown) {
  const parsed = checkoutTokenSchema.safeParse(supplied);
  if (!parsed.success || !timingSafeEqual(Buffer.from(token(id)), Buffer.from(parsed.data))) {
    throw new CheckoutError(404, "Checkout not found.");
  }
}

export function id(value: string) {
  const parsed = checkoutIdSchema.safeParse(value);
  if (!parsed.success) throw new CheckoutError(404, "Checkout not found.");
  return parsed.data;
}

/** The shared demo store is open to anyone, so the changes that would break it for the next visitor are refused. */
function refuseDemo(user: { email: string }, what: string) {
  const demo = process.env.DEMO_MERCHANT_EMAIL?.trim().toLowerCase();
  if (demo && user.email === demo) throw new CheckoutError(403, `The demo store is shared with every visitor, so ${what} is turned off here.`);
}

const isDemo = (user: { email: string }) => {
  const demo = process.env.DEMO_MERCHANT_EMAIL?.trim().toLowerCase();
  return Boolean(demo && user.email === demo);
};

/** The shared demo store's signed-in session, for the demo wallet's signer only. */
export async function requireDemoUser(request: Request) {
  const user = await requireUser(request);
  if (!isDemo(user)) throw new CheckoutError(403, "Only the demo store can use the demo wallet.");
  return user;
}

export async function requireUser(request: Request) {
  const bearer = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!bearer) throw new CheckoutError(401, "Sign in to continue.");
  const { data, error } = await database().auth.getUser(bearer);
  if (error || !data.user?.email_confirmed_at || !data.user.email) {
    throw new CheckoutError(401, "Verify your email to continue.");
  }
  return { id: data.user.id, email: data.user.email.toLowerCase() };
}

const pollarUsersSchema = z.object({
  content: z.object({
    items: z.array(z.object({
      email: z.string().nullable(),
      wallets: z.array(z.object({ network: z.string(), public_key: z.string() })),
    })),
    total: z.number(),
  }),
});

async function pollarWallet(email: string, expectedAddress: string) {
  const key = env("POLLAR_SECRET_KEY");
  if (!key.startsWith("sec_testnet_")) throw new CheckoutError(503, "Use a Pollar test application.");
  const url = new URL("https://server.api.pollar.xyz/v3/users");
  url.searchParams.set("q", email);
  url.searchParams.set("limit", "30");
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8_000), headers: { "x-pollar-api-key": key } });
  if (!response.ok) throw new CheckoutError(503, "Pollar account verification is unavailable.");
  const parsed = pollarUsersSchema.safeParse(await response.json());
  if (!parsed.success) throw new CheckoutError(503, "Pollar account verification is unavailable.");
  const { items, total } = parsed.data.content;
  const matches = items.filter((user) => user.email?.toLowerCase() === email);
  if (matches.length !== 1 || total > items.length) {
    throw new CheckoutError(409, "Use the same verified email in Pollar, then try again after the wallet is ready.");
  }
  const solana = matches[0].wallets.filter((wallet) => ["SOLANA", "SOLANA_DEVNET", "SOLANA:DEVNET", "DEVNET"].includes(wallet.network.toUpperCase()));
  if (solana.length !== 1 || solana[0].public_key !== expectedAddress) {
    throw new CheckoutError(409, "The connected wallet could not be matched to your Pollar Solana account.");
  }
  try {
    if (new PublicKey(expectedAddress).toBase58() === expectedAddress) return expectedAddress;
  } catch { /* Reject non-Solana addresses from the provider. */ }
  throw new CheckoutError(409, "The Pollar Solana wallet address is invalid.");
}

function expectedAddress(value: unknown) {
  const address = addressSchema.safeParse(value);
  if (!address.success) throw new CheckoutError(400, "Enter a valid Solana wallet address.");
  return address.data;
}

function dbError(error: { code: string; message: string } | null): never {
  if (error?.code === "23505") throw new CheckoutError(409, "This payment or transfer already has an active record.");
  if (error?.message === "idempotency_conflict") throw new CheckoutError(409, "The order key is already tied to a different checkout.");
  if (error?.message === "payment_unavailable") throw new CheckoutError(409, "This checkout cannot start a new payment.");
  if (error?.message === "self_payment") throw new CheckoutError(409, "Use a buyer wallet that differs from the store wallet.");
  if (error?.message === "payment_already_paid") throw new CheckoutError(409, "A different transfer already paid this checkout.");
  if (error?.message === "public_rate_limit") throw new CheckoutError(429, "This store has several open checkouts. Try again shortly.");
  if (error?.message === "merchant_missing") throw new CheckoutError(404, "Store not found.");
  throw new CheckoutError(503, "The checkout store is temporarily unavailable.");
}

type PaymentRow = {
  id: string; merchant_name: string; base_units: number; channel: string; expires_at: string;
  status: string; signature: string | null; order_reference: string | null; created_at?: string;
};
function view(row: PaymentRow) {
  const status = row.status === "open" && new Date(row.expires_at).getTime() <= Date.now() ? "expired" : row.status;
  return paymentViewSchema.parse({
    id: row.id, merchantName: row.merchant_name, channel: row.channel, amount: String(row.base_units),
    expiresAt: new Date(row.expires_at).toISOString(), signature: row.signature, status,
  });
}

function creationResult(row: PaymentRow, origin: string) {
  const payment = view(row);
  const url = new URL("/pay/" + payment.id, origin);
  url.searchParams.set("t", token(payment.id));
  return { payment, checkoutUrl: url.toString() };
}

/** Resolves a store key to its merchant. Only the SHA-256 digest of the key is stored. */
export async function merchantForStoreKey(key: string) {
  if (!/^store_[A-Za-z0-9_-]{43}$/.test(key)) throw new CheckoutError(401, "Store key is invalid.");
  const digest = createHash("sha256").update(key).digest("hex");
  const { data, error } = await database().from("merchants").select("id, slug, name").eq("store_key_hash", digest).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new CheckoutError(401, "Store key is invalid.");
  return data as { id: string; slug: string; name: string };
}

async function merchantForRequest(request: Request) {
  const key = request.headers.get("x-store-key");
  if (key !== null) return { id: (await merchantForStoreKey(key)).id, channel: "online" };
  const user = await requireUser(request);
  const { data, error } = await database().from("merchants").select("id").eq("owner_id", user.id).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new CheckoutError(404, "Set up your merchant account first.");
  return { id: data.id as string, channel: "counter" };
}

export async function createPayment(request: Request, input: unknown) {
  const parsed = createPaymentSchema.safeParse(input);
  const key = idempotencyKeySchema.safeParse(request.headers.get("idempotency-key"));
  if (!parsed.success || !key.success) throw new CheckoutError(400, "Enter a valid amount and checkout key.");
  const merchant = await merchantForRequest(request);
  const origin = env("APP_ORIGIN");
  const { data, error } = await database().rpc("create_checkout", {
    p_merchant: merchant.id, p_channel: merchant.channel, p_base_units: Number(parsed.data.amount),
    p_order_reference: parsed.data.orderReference ?? null, p_idempotency_key: key.data,
  });
  if (error || !data) dbError(error);
  return creationResult(data as PaymentRow, origin);
}

const storeSlugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/);

export async function publicStore(slug: string) {
  if (!storeSlugSchema.safeParse(slug).success) throw new CheckoutError(404, "Store not found.");
  const { data, error } = await database().from("merchants").select("name, slug, recipient").eq("slug", slug).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new CheckoutError(404, "Store not found.");
  return data as { name: string; slug: string; recipient: string };
}

export async function createPublicPayment(request: Request, slug: string, input: unknown) {
  const parsed = createPaymentSchema.pick({ amount: true }).safeParse(input);
  const key = z.uuid().safeParse(request.headers.get("idempotency-key"));
  if (!parsed.success || !key.success || !storeSlugSchema.safeParse(slug).success) {
    throw new CheckoutError(400, "Enter a valid amount and checkout key.");
  }
  const origin = env("APP_ORIGIN");
  if (request.headers.get("origin") !== new URL(origin).origin) throw new CheckoutError(403, "Open the store payment page to continue.");
  const { data, error } = await database().rpc("create_public_checkout", {
    p_slug: slug, p_base_units: Number(parsed.data.amount), p_idempotency_key: "public:" + key.data,
  });
  if (error || !data) dbError(error);
  return creationResult(data as PaymentRow, origin);
}

export async function readCheckout(paymentId: string, supplied: unknown) {
  requireCheckoutToken(paymentId, supplied);
  const { data, error } = await database().from("payments").select("*").eq("id", paymentId).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new CheckoutError(404, "Checkout not found.");
  return view(data as PaymentRow);
}

export async function storePayment(request: Request, paymentId: string) {
  const merchant = await merchantForRequest(request);
  const { data, error } = await database().from("payments").select("*")
    .eq("id", paymentId).eq("merchant_id", merchant.id).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new CheckoutError(404, "Checkout not found.");
  return view(data as PaymentRow);
}

/**
 * Creates, or returns, the checkout for one agent job. The job's order reference is also its
 * creation key, so a retry returns the original checkout with the price it was created at,
 * even if the operator has changed the service price since.
 */
export async function createAgentCheckout(merchant: { id: string }, service: { id: string; amount: string }, jobId: string) {
  const reference = agentOrderReference(service.id, jobId);
  const origin = env("APP_ORIGIN");
  const db = database();
  const { data: existing, error: existingError } = await db.from("payments").select("*")
    .eq("merchant_id", merchant.id).eq("idempotency_key", reference).maybeSingle();
  if (existingError) dbError(existingError);
  if (existing) return { ...creationResult(existing as PaymentRow, origin), created: false };
  const { data, error } = await db.rpc("create_checkout", {
    p_merchant: merchant.id, p_channel: "online", p_base_units: Number(service.amount),
    p_order_reference: reference, p_idempotency_key: reference,
  });
  if (error || !data) dbError(error);
  return { ...creationResult(data as PaymentRow, origin), created: true };
}

/**
 * Verified status of an agent checkout. Only checkouts this store created for agent jobs are
 * visible. While a payment attempt is unresolved, each read runs one bounded on-chain check
 * (at most every three seconds per attempt), so an agent polling the status sees the payment
 * finalize even when the buyer closed the checkout page and no scheduler is running.
 */
export async function agentCheckoutStatus(merchant: { id: string }, paymentId: string) {
  const db = database();
  const load = async () => {
    const { data, error } = await db.from("payments").select("*")
      .eq("id", paymentId).eq("merchant_id", merchant.id).like("order_reference", "agent:%").maybeSingle();
    if (error) dbError(error);
    if (!data) throw new CheckoutError(404, "Checkout not found.");
    return data as PaymentRow;
  };
  let row = await load();
  if (row.status === "open" || row.status === "confirming") {
    const { data: attempt, error } = await db.from("payment_attempts").select("*")
      .eq("payment_id", paymentId).eq("status", "reserved").maybeSingle();
    if (error) dbError(error);
    if (attempt) {
      const cutoff = new Date(Date.now() - 3_000).toISOString();
      const { data: claimed, error: claimError } = await db.from("payment_attempts")
        .update({ checked_at: new Date().toISOString() }).eq("id", attempt.id).eq("status", "reserved")
        .or(`checked_at.is.null,checked_at.lt.${cutoff}`).select("id");
      if (claimError) dbError(claimError);
      if (claimed?.length) {
        try { await verifyReserved(db, rpc(), attempt as AttemptRow); }
        catch (cause) { console.error("Agent status check failed", cause instanceof Error ? cause.name : "UnknownError"); }
        row = await load();
      }
    }
  }
  const job = parseAgentOrderReference(row.order_reference);
  const result = { ...creationResult(row, env("APP_ORIGIN")), serviceId: job?.serviceId ?? null, jobId: job?.jobId ?? null, receipt: null as null | {
    signature: string; payer: string | null; slot: number; recordedAt: string; explorerUrl: string;
  } };
  if (result.payment.status !== "paid") return result;
  const { data: transfer, error } = await db.from("verified_transfers").select("signature, slot, recorded_at, attempt_id")
    .eq("payment_id", paymentId).maybeSingle();
  if (error) dbError(error);
  if (!transfer) return result;
  const { data: attempt, error: attemptError } = await db.from("payment_attempts").select("payer").eq("id", transfer.attempt_id).maybeSingle();
  if (attemptError) dbError(attemptError);
  result.receipt = {
    signature: transfer.signature, payer: attempt?.payer ?? null, slot: Number(transfer.slot),
    recordedAt: new Date(transfer.recorded_at).toISOString(),
    explorerUrl: "https://explorer.solana.com/tx/" + transfer.signature + "?cluster=devnet",
  };
  return result;
}

export async function reserve(request: Request, paymentId: string, input: unknown) {
  const parsed = z.strictObject({ token: checkoutTokenSchema, wallet: addressSchema }).safeParse(input);
  if (!parsed.success) throw new CheckoutError(400, "Checkout or payer details are invalid.");
  requireCheckoutToken(paymentId, parsed.data.token);
  const user = await requireUser(request);
  const payer = await pollarWallet(user.email, parsed.data.wallet);
  const connection = rpc();
  const [slot, genesis] = await Promise.all([connection.getSlot("finalized"), connection.getGenesisHash()]);
  if (genesis !== devnetGenesis) throw new CheckoutError(503, "The Solana RPC must target devnet.");
  const db = database();
  const attemptReservation = () => db.rpc("reserve_checkout", { p_payment: paymentId, p_user: user.id, p_payer: payer, p_issued_slot: slot });
  let { data, error } = await attemptReservation();
  // The same wallet still holds an unresolved attempt for this store and amount. If that
  // attempt's checkout is past its expiry with nothing sent, settle or release it, then retry once.
  if (error?.code === "23505" && await releaseBlockingAttempt(db, connection, paymentId, payer)) ({ data, error } = await attemptReservation());
  if (error?.code === "23505") {
    throw new CheckoutError(409, "This wallet has an unfinished payment of the same amount to this store. Finish it, or pay again a few minutes after that checkout expires.");
  }
  if (error || !data) dbError(error);
  return { payer, recipient: data.recipient, amount: String(data.base_units), mint: devnetUsdcMint };
}

/** Re-checks the reserved Pollar attempt that blocks this payer, store and amount; true if it no longer blocks. */
async function releaseBlockingAttempt(db: ReturnType<typeof database>, connection: Connection, paymentId: string, payer: string) {
  const { data: payment, error } = await db.from("payments").select("recipient, base_units").eq("id", paymentId).maybeSingle();
  if (error || !payment) return false;
  const { data: blocking, error: blockingError } = await db.from("payment_attempts").select("*")
    .eq("method", "pollar").eq("status", "reserved").eq("payer", payer)
    .eq("recipient", payment.recipient).eq("base_units", payment.base_units).maybeSingle();
  if (blockingError || !blocking || blocking.payment_id === paymentId) return false;
  try {
    const after = await verifyReserved(db, connection, blocking as AttemptRow);
    return after !== null && after.status !== "confirming";
  } catch (cause) {
    console.error("Blocking attempt check failed", cause instanceof Error ? cause.name : "UnknownError");
    return false;
  }
}

export async function verify(request: Request, paymentId: string, input: unknown) {
  const parsed = z.strictObject({ token: checkoutTokenSchema, signature: signatureSchema.optional() }).safeParse(input);
  if (!parsed.success) throw new CheckoutError(400, "Checkout or transaction details are invalid.");
  requireCheckoutToken(paymentId, parsed.data.token);
  const user = await requireUser(request);
  const db = database();
  const { data: attempt, error } = await db.from("payment_attempts").select("*")
    .eq("payment_id", paymentId).eq("payer_user_id", user.id).maybeSingle();
  if (error) dbError(error);
  if (!attempt) throw new CheckoutError(404, "Payment attempt not found.");
  const payment = await readCheckout(paymentId, parsed.data.token);
  if (payment.status === "paid" || payment.status === "review") return payment;

  if (parsed.data.signature) {
    const { error: signatureError } = await db.from("payment_attempts")
      .update({ observed_signature: parsed.data.signature }).eq("id", attempt.id).eq("status", "reserved");
    if (signatureError) dbError(signatureError);
  }
  return (await verifyReserved(db, rpc(), attempt as AttemptRow, parsed.data.signature)) ?? payment;
}

type AttemptRow = {
  id: string; payment_id: string; method: "pollar" | "solana_pay"; payer: string | null; reference: string | null;
  recipient: string; base_units: string | number; issued_slot: string | number; observed_signature: string | null;
};

/** How long after a checkout expires before its unpaid Pollar attempt may be abandoned. Mirrors the SQL. */
const abandonGraceMs = 2 * 60_000;
const abandonSearchLimit = 100;
const abandonParseLimit = 24;

async function pastAbandonGrace(db: ReturnType<typeof database>, attempt: AttemptRow) {
  if (attempt.method !== "pollar") return false;
  const { data, error } = await db.from("payments").select("status, expires_at").eq("id", attempt.payment_id).maybeSingle();
  if (error) dbError(error);
  return data?.status === "confirming" && Date.parse(data.expires_at) <= Date.now() - abandonGraceMs;
}

async function abandon(db: ReturnType<typeof database>, attempt: AttemptRow) {
  const { data, error } = await db.rpc("abandon_checkout_attempt", { p_attempt: attempt.id });
  // Before migration 0005 is applied the function does not exist: keep the attempt reserved.
  if (error?.code === "PGRST202") return null;
  if (error || !data) dbError(error);
  return view(data as PaymentRow);
}

async function verifyReserved(db: ReturnType<typeof database>, connection: Connection, attempt: AttemptRow, givenSignature?: string) {
  if (attempt.method === "solana_pay") return verifyReference(db, connection, attempt);
  if (!attempt.payer) throw new CheckoutError(503, "The payment attempt is incomplete.");
  if (await connection.getGenesisHash() !== devnetGenesis) throw new CheckoutError(503, "The Solana RPC must target devnet.");
  const candidates = new Set<string>();
  const observed = givenSignature ?? attempt.observed_signature;
  if (observed) candidates.add(observed);
  // An attempt whose checkout expired with nothing sent may be abandoned, but only after a
  // search that provably covers every finalized transaction the payer made since it.
  const mayAbandon = !givenSignature && !attempt.observed_signature && await pastAbandonGrace(db, attempt);
  let searchedAll = false;
  if (!givenSignature) {
    const limit = mayAbandon ? abandonSearchLimit : 16;
    const history = await connection.getSignaturesForAddress(new PublicKey(attempt.payer), { limit }, "finalized");
    const since = history.filter((entry) => entry.slot > Number(attempt.issued_slot));
    for (const entry of since) if (!entry.err) candidates.add(entry.signature);
    searchedAll = mayAbandon && (history.length < limit || since.length < history.length) && candidates.size <= abandonParseLimit;
    if (!searchedAll && candidates.size > 16) for (const signature of [...candidates].slice(16)) candidates.delete(signature);
  }
  if (!candidates.size) return searchedAll ? abandon(db, attempt) : null;

  const signatures = [...candidates];
  const transactions = await parsedTransactions(connection, signatures);
  const payer = attempt.payer;
  const exact = transactions.flatMap((tx, index) => tx && matchesUsdcTransfer(tx, {
    payer, recipient: attempt.recipient, amount: String(attempt.base_units),
    issuedSlot: Number(attempt.issued_slot), signature: signatures[index],
  }) ? [{ tx, signature: signatures[index] }] : []);
  const matches = await withoutReferencedTransfers(db, exact);

  if (matches.length > 1) {
    const { data, error } = await db.rpc("review_checkout", { p_attempt: attempt.id });
    if (error || !data) dbError(error);
    return view(data as PaymentRow);
  }
  if (!matches.length) {
    if (givenSignature && transactions[0]) throw new CheckoutError(422, "This transfer does not match the checkout.");
    // Every candidate was fetched (a missing one would leave a null and stop the release).
    return searchedAll && transactions.every(Boolean) ? abandon(db, attempt) : null;
  }
  const { tx, signature } = matches[0];
  const { data, error: updateError } = await db.rpc("confirm_checkout", {
    p_attempt: attempt.id, p_signature: signature, p_slot: tx.slot, p_block_time: tx.blockTime ?? null,
  });
  if (updateError || !data) dbError(updateError);
  return view(data as PaymentRow);
}

/**
 * A Pollar attempt recovers lost signatures by scanning the payer's history for the
 * exact amount and recipient. A transfer that carries another checkout's Solana Pay
 * reference belongs to that checkout, so it is never claimed by payer history.
 */
async function withoutReferencedTransfers<T extends { tx: ParsedTransactionWithMeta }>(db: ReturnType<typeof database>, candidates: T[]) {
  const keys = [...new Set(candidates.flatMap(({ tx }) => tx.transaction.message.accountKeys.map((key) => key.pubkey.toBase58())))];
  if (!keys.length) return candidates;
  const { data, error } = await db.from("payment_attempts").select("reference").in("reference", keys);
  if (error) dbError(error);
  const claimed = new Set((data as { reference: string }[]).map((row) => row.reference));
  return candidates.filter(({ tx }) => !tx.transaction.message.accountKeys.some((key) => claimed.has(key.pubkey.toBase58())));
}

async function verifyReference(db: ReturnType<typeof database>, connection: Connection, attempt: AttemptRow) {
  if (!attempt.reference) throw new CheckoutError(503, "The payment attempt is incomplete.");
  if (await connection.getGenesisHash() !== devnetGenesis) throw new CheckoutError(503, "The Solana RPC must target devnet.");
  const reference = attempt.reference;
  const history = await connection.getSignaturesForAddress(new PublicKey(reference), { limit: 20 }, "finalized");
  const signatures = history.filter((entry) => !entry.err).map((entry) => entry.signature);
  if (!signatures.length) return null;

  const transactions = await parsedTransactions(connection, signatures);
  const assessed = transactions.map((tx, index) => ({
    tx, signature: signatures[index],
    result: tx ? assessReferenceTransfer(tx, {
      recipient: attempt.recipient, amount: String(attempt.base_units), reference,
      issuedSlot: Number(attempt.issued_slot), signature: signatures[index],
    }) : { kind: "unrelated" as const },
  }));
  const matches = assessed.filter((item) => item.result.kind === "match");
  // Funds that carry this reference but do not satisfy the checkout exactly, or more
  // than one exact payment, need a person to decide on a refund or a manual match.
  if (matches.length > 1 || assessed.some((item) => item.result.kind === "mismatch")) {
    const { data, error } = await db.rpc("review_checkout", { p_attempt: attempt.id });
    if (error || !data) dbError(error);
    return view(data as PaymentRow);
  }
  if (!matches.length) return null;
  const [{ tx, signature, result }] = matches;
  if (result.kind !== "match" || !tx) return null;
  const { data, error } = await db.rpc("confirm_reference_checkout", {
    p_attempt: attempt.id, p_signature: signature, p_payer: result.payer, p_slot: tx.slot, p_block_time: tx.blockTime ?? null,
  });
  if (error || !data) dbError(error);
  return view(data as PaymentRow);
}

/** Reserves, or returns the existing, Solana Pay request for a checkout. No buyer sign-in is needed. */
export async function openSolanaPay(paymentId: string, input: unknown): Promise<SolanaPayRequest> {
  const parsed = z.strictObject({ token: checkoutTokenSchema }).safeParse(input);
  if (!parsed.success) throw new CheckoutError(400, "Checkout details are invalid.");
  requireCheckoutToken(paymentId, parsed.data.token);
  const db = database();
  const { data: payment, error: paymentError } = await db.from("payments").select("*").eq("id", paymentId).maybeSingle();
  if (paymentError) dbError(paymentError);
  if (!payment) throw new CheckoutError(404, "Checkout not found.");
  const connection = rpc();
  const [slot, genesis] = await Promise.all([connection.getSlot("finalized"), connection.getGenesisHash()]);
  if (genesis !== devnetGenesis) throw new CheckoutError(503, "The Solana RPC must target devnet.");
  const { data: attempt, error } = await db.rpc("reserve_reference_checkout", {
    p_payment: paymentId, p_reference: newReference(), p_issued_slot: slot,
  });
  if (error?.message === "payment_unavailable") {
    throw new CheckoutError(409, "This checkout already has a payment in progress. Check its status instead.");
  }
  if (error || !attempt) dbError(error);
  const row = payment as PaymentRow;
  const amount = String(attempt.base_units);
  return {
    reference: attempt.reference, recipient: attempt.recipient, amount, mint: devnetUsdcMint,
    expiresAt: new Date(row.expires_at).toISOString(),
    url: transferRequestUrl({
      recipient: attempt.recipient, amount, reference: attempt.reference, label: row.merchant_name,
      message: row.order_reference ? "Order " + row.order_reference : "PayOn checkout",
    }),
  };
}

/** Anonymous status check for a Solana Pay checkout, throttled per attempt to protect the RPC quota. */
export async function verifySolanaPay(paymentId: string, input: unknown) {
  const parsed = z.strictObject({ token: checkoutTokenSchema }).safeParse(input);
  if (!parsed.success) throw new CheckoutError(400, "Checkout details are invalid.");
  const payment = await readCheckout(paymentId, parsed.data.token);
  if (payment.status === "paid" || payment.status === "review") return payment;
  const db = database();
  const { data: attempt, error } = await db.from("payment_attempts").select("*")
    .eq("payment_id", paymentId).eq("method", "solana_pay").eq("status", "reserved").maybeSingle();
  if (error) dbError(error);
  if (!attempt) throw new CheckoutError(404, "Payment attempt not found.");
  const cutoff = new Date(Date.now() - 3_000).toISOString();
  const { data: claimed, error: claimError } = await db.from("payment_attempts")
    .update({ checked_at: new Date().toISOString() }).eq("id", attempt.id).eq("status", "reserved")
    .or(`checked_at.is.null,checked_at.lt.${cutoff}`).select("id");
  if (claimError) dbError(claimError);
  if (!claimed?.length) return payment;
  return (await verifyReference(db, rpc(), attempt as AttemptRow)) ?? payment;
}

export async function reconcile(request: Request) {
  const secret = env("CRON_SECRET");
  const equal = (left: string, right: string) => timingSafeEqual(
    createHash("sha256").update(left).digest(), createHash("sha256").update(right).digest(),
  );
  if (secret.length < 32 || !equal(request.headers.get("authorization") ?? "", "Bearer " + secret)) {
    throw new CheckoutError(401, "Unauthorized.");
  }
  const db = database();
  const { data, error } = await db.from("payment_attempts").select("*").eq("status", "reserved")
    .order("checked_at", { ascending: true, nullsFirst: true }).order("created_at").limit(3);
  if (error || !data) dbError(error);
  const connection = rpc();
  const outcomes = await Promise.allSettled((data as AttemptRow[]).map(async (attempt) => {
    const { error: checkedError } = await db.from("payment_attempts").update({ checked_at: new Date().toISOString() })
      .eq("id", attempt.id).eq("status", "reserved");
    if (checkedError) dbError(checkedError);
    return verifyReserved(db, connection, attempt);
  }));
  const { data: due, error: dueError } = await db.from("merchants").select("id, recipient, wallet_scans(scanned_at)").limit(50);
  if (dueError || !due) dbError(dueError);
  const oldest = (due as { id: string; recipient: string; wallet_scans: { scanned_at: string } | { scanned_at: string }[] | null }[])
    .map((row) => ({ ...row, at: [row.wallet_scans].flat()[0]?.scanned_at ?? "1970-01-01T00:00:00Z" }))
    .sort((left, right) => left.at.localeCompare(right.at)).slice(0, 3);
  const scans = await Promise.allSettled(oldest.map((merchant) => scanDeposits(db, connection, merchant)));
  return {
    checked: data.length,
    paid: outcomes.filter((item) => item.status === "fulfilled" && item.value?.status === "paid").length,
    errors: outcomes.filter((item) => item.status === "rejected").length,
    wallets: {
      scanned: scans.filter((item) => item.status === "fulfilled" && item.value !== null).length,
      recorded: scans.reduce((sum, item) => sum + (item.status === "fulfilled" ? item.value ?? 0 : 0), 0),
      errors: scans.filter((item) => item.status === "rejected").length,
    },
  };
}

const scanPage = 25;
const scanPages = 4;
const scanFetchLimit = 12;
const scanInterval = 15_000;

/**
 * Records finalized USDC and SOL that customers sent straight to the merchant wallet,
 * for example from the printed sign. Each address keeps a cursor at the newest
 * signature already processed, and one scan reads at most 100 newer signatures per
 * address. Scans for a merchant run at most once every 15 seconds and fetch at most 12 transactions per address, oldest first, so a
 * backlog drains over several scans. Opening the app
 * often does not spend RPC quota. Returns the number of new deposits recorded, or
 * null when a recent scan made this one unnecessary.
 */
async function scanDeposits(db: ReturnType<typeof database>, connection: Connection, merchant: { id: string; recipient: string }) {
  const { error: seedError } = await db.from("wallet_scans").upsert({ merchant_id: merchant.id }, { onConflict: "merchant_id", ignoreDuplicates: true });
  if (seedError) dbError(seedError);
  const { data: claimed, error: claimError } = await db.from("wallet_scans").update({ scanned_at: new Date().toISOString() })
    .eq("merchant_id", merchant.id).lt("scanned_at", new Date(Date.now() - scanInterval).toISOString())
    .select("wallet_cursor, token_cursor");
  if (claimError) dbError(claimError);
  if (!claimed?.length) return null;
  if (await connection.getGenesisHash() !== devnetGenesis) throw new CheckoutError(503, "The Solana RPC must target devnet.");

  let recorded = 0;
  const cursors = claimed[0] as { wallet_cursor: string | null; token_cursor: string | null };
  for (const [address, field] of [[merchant.recipient, "wallet_cursor"], [usdcAccount(merchant.recipient), "token_cursor"]] as const) {
    const until = cursors[field] ?? undefined;
    const found: { signature: string; err: unknown }[] = [];
    let before: string | undefined;
    for (let page = 0; page < (until ? scanPages : 1); page++) {
      const batch = await connection.getSignaturesForAddress(new PublicKey(address), { limit: scanPage, until, before }, "finalized");
      found.push(...batch);
      if (batch.length < scanPage) break;
      before = batch[batch.length - 1].signature;
    }
    if (!found.length) continue;
    // Oldest first, so the cursor can stop partway through a backlog and resume there.
    // A first scan only backfills the most recent transactions.
    const batch = (until ? found : found.slice(0, scanFetchLimit)).reverse().slice(0, scanFetchLimit);
    const signatures = batch.filter((entry) => !entry.err).map((entry) => entry.signature);
    const rows: {
      merchant_id: string; signature: string; asset: "USDC" | "SOL"; base_units: string;
      source: string | null; slot: number; block_time: string | null;
    }[] = [];
    const transactions = await parsedTransactions(connection, signatures);
    transactions.forEach((tx, index) => {
      if (!tx) return;
      for (const deposit of incomingDeposits(tx, merchant.recipient)) {
        rows.push({
          merchant_id: merchant.id, signature: signatures[index], asset: deposit.asset, base_units: deposit.amount.toString(),
          source: deposit.source, slot: tx.slot, block_time: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
        });
      }
    });
    if (rows.length) {
      const { data: inserted, error } = await db.from("wallet_deposits")
        .upsert(rows, { onConflict: "merchant_id,signature,asset", ignoreDuplicates: true }).select("signature");
      if (error) dbError(error);
      recorded += inserted?.length ?? 0;
    }
    // Advance only after the deposits are stored, so an interrupted scan repeats rather than skips.
    const { error: cursorError } = await db.from("wallet_scans").update({ [field]: batch[batch.length - 1].signature }).eq("merchant_id", merchant.id);
    if (cursorError) dbError(cursorError);
  }
  return recorded;
}

type DepositRow = { signature: string; asset: "USDC" | "SOL"; base_units: string | number; source: string | null; block_time: string | null };

async function directDeposits(db: ReturnType<typeof database>, merchant: { id: string; recipient: string }) {
  try { await scanDeposits(db, rpc(), merchant); }
  catch (error) { console.error("Wallet scan failed", error instanceof Error ? error.name : "UnknownError"); }
  const { data, error } = await db.from("wallet_deposits").select("signature, asset, base_units, source, block_time")
    .eq("merchant_id", merchant.id).order("slot", { ascending: false }).limit(30);
  if (error) dbError(error);
  const rows = data as DepositRow[];
  if (!rows.length) return [];
  // A transfer a checkout verified is already shown as that checkout's sale.
  const { data: verified, error: verifiedError } = await db.from("verified_transfers").select("signature")
    .in("signature", [...new Set(rows.map((row) => row.signature))]);
  if (verifiedError) dbError(verifiedError);
  const claimed = new Set((verified as { signature: string }[]).map((row) => row.signature));
  return rows.filter((row) => !claimed.has(row.signature)).map((row) => ({
    signature: row.signature, asset: row.asset, amount: String(row.base_units), source: row.source,
    receivedAt: row.block_time ? new Date(row.block_time).toISOString() : null,
  }));
}

export async function createMerchant(request: Request, input: unknown) {
  const parsed = z.strictObject({
    name: z.string().trim().min(1).max(100),
    slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/),
    wallet: z.unknown(),
  }).safeParse(input);
  if (!parsed.success) throw new CheckoutError(400, "Enter a merchant name and a valid store slug.");
  const user = await requireUser(request);
  refuseDemo(user, "creating a store");
  const wallet = await pollarWallet(user.email, expectedAddress(parsed.data.wallet));
  const storeKey = "store_" + randomBytes(32).toString("base64url");
  const { data, error } = await database().from("merchants").insert({
    owner_id: user.id, name: parsed.data.name, slug: parsed.data.slug, recipient: wallet,
    store_key_hash: createHash("sha256").update(storeKey).digest("hex"),
  }).select("id, name, slug, recipient").single();
  if (error || !data) dbError(error);
  return { ...data, storeKey };
}

/**
 * Issues a new store key and retires the old one at once: checkout SDK calls and MCP agents
 * using the old key get 401 from then on. The new key is returned once and only its digest is kept.
 */
export async function replaceStoreKey(request: Request) {
  const user = await requireUser(request);
  // The demo store's key is the one the Tollmark demo shop runs on.
  refuseDemo(user, "replacing the store key");
  const storeKey = "store_" + randomBytes(32).toString("base64url");
  const { data, error } = await database().from("merchants")
    .update({ store_key_hash: createHash("sha256").update(storeKey).digest("hex") })
    .eq("owner_id", user.id).select("id");
  if (error) dbError(error);
  if (!data?.length) throw new CheckoutError(404, "Set up your merchant account first.");
  return { storeKey };
}

/**
 * The merchant's "Check again" for a checkout in review. It reopens the review attempt and runs
 * the same on-chain verification as a buyer's status check, so only chain evidence clears a
 * review: one exact, final, attributable transfer marks it paid, and anything else (a wrong
 * amount, a second payment, a late transfer, nothing found) returns it to review. Nothing here
 * takes the merchant's word for a payment.
 */
export async function recheckReview(request: Request, paymentId: string) {
  const user = await requireUser(request);
  const db = database();
  const { data: merchant, error: merchantError } = await db.from("merchants").select("id").eq("owner_id", user.id).maybeSingle();
  if (merchantError) dbError(merchantError);
  if (!merchant) throw new CheckoutError(404, "Set up your merchant account first.");
  const { data: payment, error } = await db.from("payments").select("*").eq("id", paymentId).eq("merchant_id", merchant.id).maybeSingle();
  if (error) dbError(error);
  if (!payment) throw new CheckoutError(404, "Checkout not found.");
  if (payment.status !== "review") return view(payment as PaymentRow);
  const { data: attempt, error: attemptError } = await db.from("payment_attempts").select("*")
    .eq("payment_id", paymentId).eq("status", "review").maybeSingle();
  if (attemptError) dbError(attemptError);
  if (!attempt) throw new CheckoutError(409, "This checkout has no payment attempt to check.");

  // Reopen the attempt first: if the second write fails, a pending attempt is left for the
  // reconciler to check, never a checkout that looks pending with nothing behind it.
  const cutoff = new Date(Date.now() - 10_000).toISOString();
  const { data: reopened, error: reopenError } = await db.from("payment_attempts")
    .update({ status: "reserved", checked_at: new Date().toISOString() }).eq("id", attempt.id).eq("status", "review")
    .or(`checked_at.is.null,checked_at.lt.${cutoff}`).select("id");
  if (reopenError) dbError(reopenError);
  if (!reopened?.length) throw new CheckoutError(429, "This payment was checked moments ago. Try again in a few seconds.");
  const { data: confirming, error: confirmingError } = await db.from("payments")
    .update({ status: "confirming" }).eq("id", paymentId).eq("status", "review").select("id");
  if (confirmingError || !confirming?.length) {
    await db.from("payment_attempts").update({ status: "review" }).eq("id", attempt.id).eq("status", "reserved");
    if (confirmingError) dbError(confirmingError);
    return readPaymentView(db, paymentId);
  }

  const backToReview = async () => {
    const { data, error: reviewError } = await db.rpc("review_checkout", { p_attempt: attempt.id });
    if (reviewError || !data) dbError(reviewError);
    return view(data as PaymentRow);
  };
  try {
    return (await verifyReserved(db, rpc(), attempt as AttemptRow)) ?? await backToReview();
  } catch (cause) {
    await backToReview();
    throw cause;
  }
}

async function readPaymentView(db: ReturnType<typeof database>, paymentId: string) {
  const { data, error } = await db.from("payments").select("*").eq("id", paymentId).single();
  if (error) dbError(error);
  return view(data as PaymentRow);
}

export async function activity(request: Request) {
  const user = await requireUser(request);
  const db = database();
  const { data: merchant, error: merchantError } = await db.from("merchants").select("id, name, slug, recipient")
    .eq("owner_id", user.id).maybeSingle();
  if (merchantError) dbError(merchantError);
  if (!merchant) return { merchant: null, linkedWallet: null, usdcBalance: null, solBalance: null, activity: [], deposits: [], demo: false };
  const [{ data: rows, error }, { data: link, error: linkError }, usdcBalance, solBalance, deposits] = await Promise.all([
    db.from("payments").select("*").eq("merchant_id", merchant.id)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(30),
    db.from("merchant_wallet_links").select("address").eq("merchant_id", merchant.id).maybeSingle(),
    walletBalance(merchant.recipient),
    nativeBalance(merchant.recipient),
    // Direct payments are additive: if they cannot be read, checkouts and balances still load.
    directDeposits(db, merchant).catch((cause) => {
      console.error("Direct deposits unavailable", cause instanceof Error ? cause.name : "UnknownError");
      return [];
    }),
  ]);
  if (error) dbError(error);
  if (linkError) dbError(linkError);
  return { merchant, linkedWallet: link?.address ?? null, usdcBalance, solBalance, deposits, demo: isDemo(user),
    activity: (rows as PaymentRow[]).map((row) => ({
      payment: view(row), orderReference: row.order_reference, note: null,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
    })) };
}

const analyticsDays = 30;

/**
 * Thirty days of what the merchant actually received, for the dashboard charts. Paid checkouts
 * count on the day they were created; wallet deposits on their block time. A deposit whose
 * signature already paid a checkout counts once, as that checkout. SOL is reported apart from
 * USDC: the two never share an axis.
 */
export async function analytics(request: Request) {
  const user = await requireUser(request);
  const db = database();
  const { data: merchant, error: merchantError } = await db.from("merchants").select("id").eq("owner_id", user.id).maybeSingle();
  if (merchantError) dbError(merchantError);
  if (!merchant) throw new CheckoutError(404, "Set up your merchant account first.");
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (analyticsDays - 1));
  const since = start.toISOString();

  const [{ data: payments, error }, { data: deposits, error: depositError }] = await Promise.all([
    db.from("payments").select("channel, base_units, status, signature, created_at").eq("merchant_id", merchant.id).gte("created_at", since),
    db.from("wallet_deposits").select("signature, asset, base_units, block_time, recorded_at").eq("merchant_id", merchant.id).gte("recorded_at", since),
  ]);
  if (error) dbError(error);
  // The deposits table may be missing on a database without migration 0003: the charts then show checkouts only.
  const depositRows = depositError ? [] : (deposits as { signature: string; asset: "USDC" | "SOL"; base_units: string | number; block_time: string | null; recorded_at: string }[]);

  // Practice sales paid with the PayOn app are devnet checkouts too. Mainnet sales are real money and are totalled apart, by anyTokenSales().
  const { data: practice } = await db.from("sales").select("usdc, signature, created_at").eq("merchant_id", merchant.id).eq("network", "devnet").eq("status", "paid").gte("created_at", since);
  for (const row of practice ?? []) payments.push({ channel: "online", base_units: row.usdc, status: "paid", signature: row.signature, created_at: row.created_at });

  const days = new Map<string, { usdc: bigint; sales: number }>();
  for (let i = 0; i < analyticsDays; i++) {
    const day = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    days.set(day, { usdc: 0n, sales: 0 });
  }
  const channels = { counter: 0n, online: 0n, sign: 0n };
  const counts = { paid: 0, review: 0, pending: 0, deposits: 0 };
  let solReceived = 0n;
  const checkoutSignatures = new Set<string>();

  for (const row of payments as { channel: "counter" | "online"; base_units: number | string; status: string; signature: string | null; created_at: string }[]) {
    if (row.status === "review") counts.review++;
    if (row.status === "open" || row.status === "confirming") counts.pending++;
    if (row.status !== "paid") continue;
    counts.paid++;
    if (row.signature) checkoutSignatures.add(row.signature);
    const amount = BigInt(row.base_units);
    channels[row.channel] += amount;
    const day = days.get(row.created_at.slice(0, 10));
    if (day) { day.usdc += amount; day.sales++; }
  }
  for (const row of depositRows) {
    if (checkoutSignatures.has(row.signature)) continue;
    counts.deposits++;
    const amount = BigInt(row.base_units);
    if (row.asset === "SOL") { solReceived += amount; continue; }
    channels.sign += amount;
    const day = days.get(new Date(row.block_time ?? row.recorded_at).toISOString().slice(0, 10));
    if (day) { day.usdc += amount; day.sales++; }
  }

  return {
    since,
    days: [...days].map(([date, value]) => ({ date, usdc: value.usdc.toString(), sales: value.sales })),
    channels: { counter: channels.counter.toString(), online: channels.online.toString(), sign: channels.sign.toString() },
    usdcReceived: (channels.counter + channels.online + channels.sign).toString(),
    solReceived: solReceived.toString(),
    counts,
  };
}

async function nativeBalance(address: string): Promise<string | null> {
  try {
    const connection = rpc();
    if (await connection.getGenesisHash() !== devnetGenesis) return null;
    return String(await connection.getBalance(new PublicKey(address), "finalized"));
  } catch { return null; }
}

/** A signed-in buyer's own USDC balance, so the Pollar checkout can say whether it covers the order. */
export async function buyerUsdcBalance(request: Request, input: unknown) {
  await requireUser(request);
  const address = addressSchema.safeParse(input);
  if (!address.success) throw new CheckoutError(400, "Wallet address is invalid.");
  return { usdc: await walletBalance(address.data) };
}

async function walletBalance(address: string): Promise<string | null> {
  try {
    const connection = rpc();
    if (await connection.getGenesisHash() !== devnetGenesis) return null;
    const accounts = await connection.getParsedTokenAccountsByOwner(new PublicKey(address), { mint: new PublicKey(devnetUsdcMint) });
    const canonical = accounts.value.find((entry) => entry.pubkey.toBase58() === usdcAccount(address));
    if (!canonical) return "0";
    return z.string().regex(/^[0-9]+$/).parse(canonical.account.data.parsed.info.tokenAmount.amount);
  } catch { return null; }
}

export async function walletLink(request: Request, input: unknown) {
  const parsed = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("challenge"), address: addressSchema }),
    z.strictObject({ action: z.literal("verify"), challenge: checkoutIdSchema, signature: z.string().regex(/^[a-zA-Z0-9+/]{86}==$/) }),
  ]).safeParse(input);
  if (!parsed.success || request.headers.has("x-store-key")) throw new CheckoutError(400, "Wallet proof is invalid.");
  // The shared demo store proves a wallet the same way (single-use challenge, signature check) but
  // never saves it: every visitor would otherwise replace the last one's linked wallet.
  const demo = isDemo(await requireUser(request));
  const merchant = await merchantForRequest(request);
  const db = database();
  const details = parsed.data;
  if (details.action === "challenge") {
    const message = [
      "Link wallet to PayOn (Solana devnet)", env("APP_ORIGIN"), "Merchant " + merchant.id,
      "Wallet " + details.address, "Nonce " + randomBytes(24).toString("base64url"),
    ].join("\n");
    const { data, error } = await db.from("wallet_challenges").insert({
      merchant_id: merchant.id, address: details.address, message,
    }).select("id, message").single();
    if (error || !data) dbError(error);
    return data;
  }
  const { data: challenge, error } = await db.from("wallet_challenges").select("*")
    .eq("id", details.challenge).eq("merchant_id", merchant.id).is("consumed_at", null).maybeSingle();
  if (error) dbError(error);
  if (!challenge || new Date(challenge.expires_at).getTime() <= Date.now()) {
    throw new CheckoutError(409, "This wallet link expired. Start again.");
  }
  if (!validWalletSignature(challenge.address, challenge.message, details.signature)) {
    throw new CheckoutError(422, "The signature does not match this wallet challenge.");
  }
  if (demo) {
    const { data: consumed, error: consumeError } = await db.from("wallet_challenges").update({ consumed_at: new Date().toISOString() })
      .eq("id", details.challenge).is("consumed_at", null).select("address").maybeSingle();
    if (consumeError) dbError(consumeError);
    if (!consumed) throw new CheckoutError(409, "This wallet link expired. Start again.");
    return { address: consumed.address, saved: false };
  }
  const { data: linked, error: linkError } = await db.rpc("complete_wallet_link", {
    p_challenge: details.challenge, p_merchant: merchant.id,
  });
  if (linkError || !linked) dbError(linkError);
  return { address: linked.address, saved: true };
}
