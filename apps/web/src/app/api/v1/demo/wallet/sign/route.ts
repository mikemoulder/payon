import { body, respond } from "@/server/http";
import { demoWalletSign } from "@/server/demo-wallet";
export const POST = (request: Request) => respond(async () => demoWalletSign(request, await body(request)));
