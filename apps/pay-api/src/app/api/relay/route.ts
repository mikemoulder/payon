import { z } from "zod";
import { json, respond } from "@/server/http";
import { networkSchema, relay } from "@/server/wallet-actions";
export const maxDuration = 60;
const schema = z.object({ wallet: z.string(), network: networkSchema, transaction: z.string().max(2000) });
export const POST = (request: Request) => respond(async () => relay(await json(request, schema)));
