import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ItemId, Size } from "./catalog";

/**
 * The shop's own order book: which garment and size each PayOn checkout is for, and whether it was
 * packed. A demo keeps it in one JSON file; a real store keeps it in its database. The checkout link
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

export const saveOrder = (order: Order) => change((orders) => { orders[order.paymentId] ??= order; return orders[order.paymentId]; });
export const findOrder = async (paymentId: string) => (await load())[paymentId] ?? null;

/** Marks the order packed the first time PayOn reports it paid; later calls return the first packing. */
export const packOnce = (paymentId: string, signature: string | null) => change((orders) => {
  const order = orders[paymentId];
  if (order && !order.packedAt) { order.packedAt = new Date().toISOString(); order.signature = signature; }
  return order ?? null;
});
