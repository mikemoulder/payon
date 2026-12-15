import { z } from "zod";
import { json, respond } from "@/server/http";
import { buildSwap } from "@/server/wallet-actions";
export const maxDuration = 30;
const schema = z.object({ wallet: z.string(), inputMint: z.string().max(64), outputMint: z.string().max(64), amount: z.string().regex(/^\d{1,20}$/) });
export const POST = (request: Request) => respond(async () => buildSwap(await json(request, schema)));
