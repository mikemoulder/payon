import { respond } from "@/server/http";
import { openSale, unseal } from "@/server/orders";
import { payon, StoreError } from "@/server/payon";
type Context = { params: Promise<{ order: string }> };
export const maxDuration = 30;
async function read(context: Context) {
  const order = unseal((await context.params).order);
  if (!order) throw new StoreError(404, "This order link is not valid.", "unknown");
  return order;
}
/** Whether the order is paid, read from the chain by PayOn. */
export const GET = (_: Request, context: Context) => respond(async () => { const { status, receipt } = await payon().getSale((await read(context)).sale); return { status, signature: receipt?.signature ?? null }; });
/** A fresh price for an unpaid order whose last one ran out. It stays the same order and the same sale. */
export const POST = (_: Request, context: Context) => respond(async () => ({ status: (await openSale(await read(context))).status }));
