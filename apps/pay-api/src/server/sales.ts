import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { billId, type Bill, type Network } from "./bill";
import type { Receipt } from "./chain";
import { markets } from "./coingecko";
import type { Currency } from "./currencies";
import { PayError } from "./errors";
import { SOL, USDC } from "./tokens";

export type Merchant = { id: string; name: string; recipient: string };
export type Sale = {
  id: string; merchant_id: string; idempotency_key: string; order_reference: string | null; network: Network; currency: Currency; fiat_minor: string | number; usdc: string | number;
  bill_token: string; bill_id: string; expires_at: string; status: "open" | "confirming" | "paid"; signature: string | null;
};
export type NewSale = Omit<Sale, "id" | "status" | "signature">;
export type Payment = { status: "confirming" | "paid"; signature: string; payer: string; paid_symbol: string; paid_amount: number; paid_at: string | null };

/** Where merchants and their sales live: PayOn Business's own database. */
export interface SalesBook {
  merchantByKeyHash(hash: string): Promise<Merchant | null>;
  byKey(merchant: string, key: string): Promise<Sale | null>;
  byId(merchant: string, id: string): Promise<Sale | null>;
  insert(sale: NewSale): Promise<Sale | null>;
  /** Gives an unpaid sale a fresh bill, only if it still holds the one that ran out. */
  rebill(id: string, oldBill: string, next: Pick<NewSale, "bill_token" | "bill_id" | "expires_at" | "usdc">): Promise<Sale | null>;
  settle(bill: string, payment: Payment): Promise<void>;
}

const columns = "id, merchant_id, idempotency_key, order_reference, network, currency, fiat_minor, usdc, bill_token, bill_id, expires_at, status, signature";
function supabaseBook(url: string, key: string): SalesBook {
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const read = <T>({ data, error }: { data: unknown; error: { message: string } | null }) => { if (error) throw new Error("sales: " + error.message); return data as T | null; };
  return {
    merchantByKeyHash: async (hash) => read<Merchant>(await db.from("merchants").select("id, name, recipient").eq("store_key_hash", hash).maybeSingle()),
    byKey: async (merchant, idempotency) => read<Sale>(await db.from("sales").select(columns).eq("merchant_id", merchant).eq("idempotency_key", idempotency).maybeSingle()),
    byId: async (merchant, id) => read<Sale>(await db.from("sales").select(columns).eq("merchant_id", merchant).eq("id", id).maybeSingle()),
    insert: async (sale) => { const result = await db.from("sales").insert(sale).select(columns).single(); return result.error?.code === "23505" ? null : read<Sale>(result); },
    rebill: async (id, oldBill, next) => read<Sale>(await db.from("sales").update(next).eq("id", id).eq("bill_id", oldBill).eq("status", "open").select(columns).maybeSingle()),
    settle: async (bill, payment) => { read(await db.from("sales").update(payment).eq("bill_id", bill).neq("status", "paid").select("id").maybeSingle()); },
  };
}

let book: SalesBook | null | undefined;
export function salesBook(): SalesBook | null {
  if (book !== undefined) return book;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return book = url && key ? supabaseBook(url, key) : null;
}
/** Tests bring their own. */
export const useSalesBook = (next: SalesBook | null) => { book = next; };

function required() {
  const found = salesBook();
  if (!found) throw new PayError(503, "Merchant sales are not available on this server.", "no_sales");
  return found;
}

/** A shop's server proves which merchant it is with its PayOn Business store key. Only the key's SHA-256 is stored. */
export async function merchantFor(request: Request) {
  const key = request.headers.get("x-store-key") ?? "";
  const refused = () => new PayError(401, "The store key is not valid.", "bad_store_key");
  if (!/^store_[A-Za-z0-9_-]{43}$/.test(key)) throw refused();
  const merchant = await required().merchantByKeyHash(createHash("sha256").update(key).digest("hex"));
  if (!merchant) throw refused();
  return merchant;
}

/** A payment sent in a bill's last seconds can still land this long after it expires. */
const grace = 180_000;
export type SaleRequest = { network: Network; currency: Currency; amount: string; orderReference?: string; idempotencyKey: string };
type MakeBill = (input: { network: Network; currency: Currency; amount: string; recipient: string; label: string }) => Promise<{ token: string; bill: { usdc: string; fiatMinor: string; expiresAt: number } }>;

/**
 * Opens a merchant's sale, or returns the one this order already has: one order is one sale, however often the
 * shop asks. When its bill has run out, and can no longer be paid by a late transaction, it gets a fresh one.
 */
export async function openSale(merchant: Merchant, input: SaleRequest, makeBill: MakeBill, isPaid: (token: string) => Promise<boolean>): Promise<Sale> {
  const sales = required();
  const bill = async () => {
    const made = await makeBill({ network: input.network, currency: input.currency, amount: input.amount, recipient: merchant.recipient, label: shopLabel(merchant.name) });
    return { row: { bill_token: made.token, bill_id: billId(made.token), expires_at: new Date(made.bill.expiresAt).toISOString(), usdc: made.bill.usdc }, fiat: made.bill.fiatMinor };
  };
  let sale = await sales.byKey(merchant.id, input.idempotencyKey);
  if (!sale) {
    const { row, fiat } = await bill();
    sale = await sales.insert({ merchant_id: merchant.id, idempotency_key: input.idempotencyKey, order_reference: input.orderReference ?? null, network: input.network, currency: input.currency, fiat_minor: fiat, ...row })
      ?? await sales.byKey(merchant.id, input.idempotencyKey);
    if (!sale) throw new Error("The sale was not saved.");
  }
  const [whole, fraction = ""] = input.amount.split(".");
  if (sale.currency !== input.currency || sale.network !== input.network || BigInt(sale.fiat_minor) !== BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) throw new PayError(409, "This order key already belongs to a different sale.", "key_reused");
  const ended = new Date(sale.expires_at).getTime();
  if (sale.status !== "open" || Date.now() < ended || await isPaid(sale.bill_token)) return sale;
  if (Date.now() < ended + grace) throw new PayError(409, "The last price could still be paid. Try again in a moment.", "wait");
  const next = await sales.rebill(sale.id, sale.bill_id, (await bill()).row);
  return next ?? (await sales.byKey(merchant.id, input.idempotencyKey))!;
}

export async function readSale(merchant: Merchant, id: string) {
  const sale = /^[0-9a-f-]{36}$/.test(id) ? await required().byId(merchant.id, id) : null;
  if (!sale) throw new PayError(404, "That sale does not exist.", "unknown_sale");
  return sale;
}

/** A bill carries up to 40 bytes of shop name. */
export function shopLabel(name: string) {
  let label = name.trim();
  while (Buffer.byteLength(label) > 40) label = [...label].slice(0, -1).join("");
  return label;
}

/** Writes a payment found on chain into the merchant's sale, if this bill belongs to one. The chain stays the authority, so a failure here only delays the dashboard. */
export async function recordPayment(token: string, bill: Bill, receipt: Receipt) {
  const sales = salesBook();
  if (!sales) return;
  try {
    const { mint, amount, decimals } = receipt.paidWith;
    const symbol = mint === SOL ? "SOL" : mint === USDC[bill.network] ? "USDC" : (await markets([mint]).catch(() => null))?.get(mint)?.symbol ?? mint.slice(0, 4);
    await sales.settle(billId(token), { status: receipt.final ? "paid" : "confirming", signature: receipt.signature, payer: receipt.payer, paid_symbol: symbol.slice(0, 20), paid_amount: Number(amount) / 10 ** decimals, paid_at: receipt.at ? new Date(receipt.at).toISOString() : null });
  } catch (error) { console.error("sale not recorded yet:", error instanceof Error ? error.message.slice(0, 120) : "unknown"); }
}
