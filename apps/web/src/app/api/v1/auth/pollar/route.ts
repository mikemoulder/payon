import { body, respond } from "@/server/http";
import { pollarSession } from "@/server/pollar-session";
export const POST = (request: Request) => respond(async () => pollarSession(await body(request)));
