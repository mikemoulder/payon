import { walletLink } from "@/server/checkout";
import { body, respond } from "@/server/http";
export const POST = (request: Request) => respond(async () => walletLink(request, await body(request)));
