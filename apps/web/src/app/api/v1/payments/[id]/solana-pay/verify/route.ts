import { id, verifySolanaPay } from "@/server/checkout";
import { body, respond } from "@/server/http";
export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  respond(async () => verifySolanaPay(id((await context.params).id), await body(request)));
