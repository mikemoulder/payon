import { z } from "zod";
import { json, respond } from "@/server/http";
import { submitPayment } from "@/server/pay";
export const maxDuration = 60;
const schema = z.object({ token: z.string(), wallet: z.string(), transaction: z.string().max(2000) });
export const POST = (request: Request) => respond(async () => { const { token, wallet, transaction } = await json(request, schema); return submitPayment(token, wallet, transaction); });
