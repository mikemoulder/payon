import { z } from "zod";
import { currencyCodes } from "@/server/currencies";
import { json, respond } from "@/server/http";
import { createBill } from "@/server/pay";
const schema = z.object({ network: z.enum(["mainnet", "devnet"]), currency: z.enum(currencyCodes), amount: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/), recipient: z.string().min(32).max(44), label: z.string().trim().max(40) });
export const POST = (request: Request) => respond(async () => createBill(await json(request, schema)));
