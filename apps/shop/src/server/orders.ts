import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { ItemId, Size } from "./catalog";

/**
 * The shop's own order book: which garment and size each PayOn checkout is for, and whether it was
 * packed. Locally it is one JSON file; hosted, a Postgres table. The checkout link
 * (it carries the buyer's checkout token) stays on the server and is shown only to the order's page.
 */
export type Order = {
  paymentId: string; item: ItemId; size: Size; amount: string; checkoutUrl: string;
  createdAt: string; packedAt: string | null; signature: string | null;
};

const file = join(process.cwd(), ".data", "orders.json");
let queue: Promise<unknown> = Promise.resolve();

async function load(): Promise<Record<string, Order>> {
  try { return JSON.parse(await readFile(file, "utf8")); } catch { return {}; }
}

/** Runs one read-modify-write at a time, written through a temporary file so a crash never leaves half a file. */
function change<T>(edit: (orders: Record<string, Order>) => T): Promise<T> {
  const run = queue.then(async () => {
    const orders = await load();
    const result = edit(orders);
    await mkdir(join(process.cwd(), ".data"), { recursive: true });
    await writeFile(file + ".tmp", JSON.stringify(orders, null, 2));
    await rename(file + ".tmp", file);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Hosted, the order book is a Postgres table (tollmark_orders), because serverless instances keep no
 * files between requests. Locally, without those settings, it stays in the JSON file above.
 */
function table() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).from("tollmark_orders");
}

type Row = { payment_id: string; item: string; size: string; amount: number | string; checkout_url: string; created_at: string; packed_at: string | null; signature: string | null };
const fromRow = (row: Row): Order => ({
  paymentId: row.payment_id, item: row.item as ItemId, size: row.size as Size, amount: String(row.amount),
  checkoutUrl: row.checkout_url, createdAt: row.created_at, packedAt: row.packed_at, signature: row.signature,
});
const failed = (what: string, error: { message: string }): never => { throw new Error("Tollmark could not " + what + ": " + error.message); };

/** Keeps the first record for a checkout; a retried order for the same checkout reuses it. */
export async function saveOrder(order: Order) {
  const orders = table();
  if (!orders) return change((book) => { book[order.paymentId] ??= order; return book[order.paymentId]; });
  const { error } = await orders.upsert({
    payment_id: order.paymentId, item: order.item, size: order.size, amount: order.amount,
    checkout_url: order.checkoutUrl, created_at: order.createdAt,
  }, { onConflict: "payment_id", ignoreDuplicates: true });
  if (error) failed("save the order", error);
  return (await findOrder(order.paymentId)) ?? order;
}

export async function findOrder(paymentId: string) {
  const orders = table();
  if (!orders) return (await load())[paymentId] ?? null;
  const { data, error } = await orders.select("*").eq("payment_id", paymentId).maybeSingle();
  if (error) failed("read the order", error);
  return data ? fromRow(data as Row) : null;
}

/** Marks the order packed the first time PayOn reports it paid; later calls return the first packing. */
export async function packOnce(paymentId: string, signature: string | null) {
  const orders = table();
  if (!orders) return change((book) => {
    const order = book[paymentId];
    if (order && !order.packedAt) { order.packedAt = new Date().toISOString(); order.signature = signature; }
    return order ?? null;
  });
  // One conditional update: only the call that finds packed_at empty packs it.
  const { error } = await orders.update({ packed_at: new Date().toISOString(), signature }).eq("payment_id", paymentId).is("packed_at", null);
  if (error) failed("pack the order", error);
  return findOrder(paymentId);
}
