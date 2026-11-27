import { id, verify } from "@/server/checkout";
import { body, respond } from "@/server/http";
export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  respond(async () => verify(request, id((await context.params).id), await body(request)));
