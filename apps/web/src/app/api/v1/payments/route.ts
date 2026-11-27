import { createPayment } from "@/server/checkout";
import { body, respond } from "@/server/http";
export const POST = (request: Request) => respond(async () => createPayment(request, await body(request)));
