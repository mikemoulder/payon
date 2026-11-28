import { id, recheckReview } from "@/server/checkout";
import { respond } from "@/server/http";
export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  respond(async () => recheckReview(request, id((await context.params).id)));
