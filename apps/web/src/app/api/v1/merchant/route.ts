import { createMerchant } from "@/server/checkout";
import { body, respond } from "@/server/http";
export const POST = (request: Request) => respond(async () => createMerchant(request, await body(request)));
