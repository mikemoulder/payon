import { id, reserve } from "@/server/checkout";
import { body, respond } from "@/server/http";
export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  respond(async () => reserve(request, id((await context.params).id), await body(request)));
