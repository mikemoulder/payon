import { z } from "zod";
import { json, respond } from "@/server/http";
import { buildTransfer, networkSchema } from "@/server/wallet-actions";
export const maxDuration = 30;
const schema = z.object({ wallet: z.string(), network: networkSchema, mint: z.string(), to: z.string().max(64), amount: z.string().regex(/^\d{1,20}$/) });
export const POST = (request: Request) => respond(async () => buildTransfer(await json(request, schema)));
