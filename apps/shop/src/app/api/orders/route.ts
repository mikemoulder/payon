import { randomUUID } from "node:crypto";
import { catalog, isItem, isSize } from "@/server/catalog";
import { saveOrder } from "@/server/orders";
import { payon } from "@/server/payon";

/**
 * "Buy" on a product card posts here. The shop's server creates the PayOn checkout with the SDK, keeps
 * which garment and size it is for, and sends the buyer to the order page that holds the checkout link.
 * The price comes from the catalogue, never from the form.
 */
export async function POST(request: Request) {
  const form = await request.formData();
  const item = form.get("item");
  const size = form.get("size");
  if (!isItem(item) || !isSize(size)) return page(400, "Pick a size, then buy again.");
  // The page gives each card one order key, so a double click opens one checkout, not two.
  const supplied = String(form.get("key") ?? "");
  const key = /^[A-Za-z0-9-]{16,64}$/.test(supplied) ? supplied : randomUUID();
  const product = catalog[item];
  try {
    const { payment, checkoutUrl } = await payon().createPayment({
      amount: product.amount,
      orderReference: `${product.name}, size ${size}`,
      idempotencyKey: `tollmark:${key}`,
    });
    await saveOrder({ paymentId: payment.id, item, size, amount: payment.amount, checkoutUrl, createdAt: new Date().toISOString(), packedAt: null, signature: null });
    return new Response(null, { status: 303, headers: { Location: `/orders/${payment.id}` } });
  } catch (error) {
    console.error("Checkout not created:", error instanceof Error ? error.message : "unknown error");
    return page(502, "The checkout could not be opened. Try again in a minute.");
  }
}

function page(status: number, message: string) {
  return new Response(`<!doctype html><meta charset="utf-8"><title>Tollmark</title><p>${message}</p><p><a href="/#range">Back to the range</a></p>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
