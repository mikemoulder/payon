import { createPublicPayment } from "@/server/checkout";
import { body, respond } from "@/server/http";
export const POST = (request: Request, context: { params: Promise<{ slug: string }> }) => respond(async () =>
  createPublicPayment(request, (await context.params).slug, await body(request)));
