import { id, readCheckout, storePayment } from "@/server/checkout";
import { respond } from "@/server/http";
export const GET = (request: Request, context: { params: Promise<{ id: string }> }) => respond(async () => {
  const paymentId = id((await context.params).id);
  const token = new URL(request.url).searchParams.get("t");
  return token ? readCheckout(paymentId, token) : storePayment(request, paymentId);
});
