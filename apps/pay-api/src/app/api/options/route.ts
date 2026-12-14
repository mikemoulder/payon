import { z } from "zod";
import { json, respond } from "@/server/http";
import { payOptions } from "@/server/pay";
export const maxDuration = 30;
const schema = z.object({ token: z.string(), wallet: z.string() });
export const POST = (request: Request) => respond(async () => { const { token, wallet } = await json(request, schema); return payOptions(token, wallet); });
