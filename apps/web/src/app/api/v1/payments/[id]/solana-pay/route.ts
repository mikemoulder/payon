import { id, openSolanaPay } from "@/server/checkout";
import { body, respond } from "@/server/http";
export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  respond(async () => openSolanaPay(id((await context.params).id), await body(request)));
