import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { currencies, localPrice, type Currency } from "@/lib/money";
import { byId, type Product } from "./catalog";
import { perUsd, payon, StoreError } from "./payon";

export const lineSchema = z.array(z.object({ id: z.string().max(60), size: z.string().max(12), qty: z.number().int().min(1).max(10) })).min(1).max(20);
export type Line = z.infer<typeof lineSchema>[number];
const codes = currencies.map((c) => c.code) as [Currency, ...Currency[]];

/**
 * An order is its own link: what was bought, the total and PayOn's checkout, signed by the shop. Nobody can edit
 * it, there is no database to keep, and whether it is paid is always read from the chain.
 */
const orderSchema = z.object({ lines: lineSchema, currency: z.enum(codes), total: z.number().int().positive(), network: z.enum(["mainnet", "devnet"]), checkout: z.string(), at: z.number() });
export type Order = z.infer<typeof orderSchema>;

function mac(body: string) {
  const secret = process.env.STORE_SECRET;
  if (!secret) throw new StoreError(503, "Tollmark's checkout is not open yet.", "closed");
  return createHmac("sha256", secret).update("tollmark-order").update(body).digest().subarray(0, 18);
}
export function seal(order: Order) {
  const body = Buffer.from(JSON.stringify(order)).toString("base64url");
  return body + "." + mac(body).toString("base64url");
}
export function unseal(text: string): Order | null {
  const [body, sign, extra] = text.split(".");
  if (!body || !sign || extra !== undefined || text.length > 6000) return null;
  const given = Buffer.from(sign, "base64url"), real = mac(body);
  if (given.length !== real.length || !timingSafeEqual(given, real)) return null;
  return orderSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
}

export type PricedLine = Line & { product: Product; each: number; total: number };
/** Prices a cart from the catalogue. Anything unknown or sold out is refused, never skipped. */
export function priceLines(lines: Line[], currency: Currency, rate: number): PricedLine[] {
  return lines.map((line) => {
    const product = byId.get(line.id);
    if (!product?.sizes.some((s) => s.size === line.size && s.stock)) throw new StoreError(409, "Something in your cart is no longer for sale. Remove it and try again.", "gone");
    const each = localPrice(product.usdCents, currency, rate);
    return { ...line, product, each, total: each * line.qty };
  });
}

export async function placeOrder(input: { lines: Line[]; currency: Currency; expected: number; network: Order["network"] }) {
  const rate = input.currency === "USD" ? 1 : (await perUsd())[input.currency];
  const total = priceLines(input.lines, input.currency, rate).reduce((sum, l) => sum + l.total, 0);
  // The customer pays the total they were shown, or is told it moved. Never a different one in silence.
  if (total !== input.expected) throw new StoreError(409, "The exchange rate moved, so your total changed. Check it and pay again.", "moved");
  return open({ lines: input.lines, currency: input.currency, total, network: input.network });
}

async function open(order: Omit<Order, "checkout" | "at">) {
  const { token } = await payon().createCheckout({ currency: order.currency, amountMinor: order.total, label: "Tollmark", network: order.network });
  return seal({ ...order, checkout: token, at: Date.now() });
}

/** A payment sent in a bill's last seconds can still land this long after it expires. */
export const graceMs = 180_000;

/** A fresh 15 minutes for an unpaid order. The old checkout must be certain never to be paid first, or the customer could pay twice. */
export async function renewOrder(order: Order) {
  const { status, bill } = await payon().getCheckout(order.checkout);
  if (status === "paid" || status === "confirming") throw new StoreError(409, "This order is already paid.", "paid");
  if (Date.now() < bill.expiresAt + graceMs) throw new StoreError(409, "The last checkout could still be paid. Try again in a moment.", "wait");
  return open({ lines: order.lines, currency: order.currency, total: order.total, network: order.network });
}
