import { respond } from "@/server/http";
import { renewOrder, unseal } from "@/server/orders";
import { payon, StoreError } from "@/server/payon";
type Context = { params: Promise<{ order: string }> };
export const maxDuration = 30;
async function read(context: Context) {
  const order = unseal((await context.params).order);
  if (!order) throw new StoreError(404, "This order link is not valid.", "unknown");
  return order;
}
/** Whether the order is paid, read from the chain by PayOn. */
export const GET = (_: Request, context: Context) => respond(async () => { const { status, receipt } = await payon().getCheckout((await read(context)).checkout); return { status, signature: receipt?.signature ?? null }; });
/** A fresh checkout for an unpaid order whose last one ran out. */
export const POST = (_: Request, context: Context) => respond(async () => ({ order: await renewOrder(await read(context)) }));
