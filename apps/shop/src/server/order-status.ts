import { findOrder, packOnce } from "./orders";
import { payon } from "./payon";

export type OrderStatus = { status: string; packedAt: string | null; signature: string | null };

/**
 * Reads the checkout from PayOn with the SDK. The shop packs an order only when PayOn reports it
 * "paid" (a verified, final Solana transfer), and packs it once however often the page asks.
 */
export async function orderStatus(paymentId: string): Promise<OrderStatus | null> {
  const order = await findOrder(paymentId);
  if (!order) return null;
  if (order.packedAt) return { status: "paid", packedAt: order.packedAt, signature: order.signature };
  const payment = await payon().getPayment(paymentId);
  if (payment.status !== "paid") return { status: payment.status, packedAt: null, signature: null };
  const packed = await packOnce(paymentId, payment.signature);
  return { status: "paid", packedAt: packed?.packedAt ?? null, signature: packed?.signature ?? payment.signature };
}
