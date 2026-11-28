import { orderStatus } from "@/server/order-status";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const status = await orderStatus((await context.params).id);
  if (!status) return Response.json({ error: "Order not found." }, { status: 404 });
  return Response.json(status, { headers: { "Cache-Control": "no-store" } });
}
