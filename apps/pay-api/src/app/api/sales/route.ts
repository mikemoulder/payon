import { z } from "zod";
import { currencyCodes } from "@/server/currencies";
import { json, respond } from "@/server/http";
import { createSale } from "@/server/pay";
import { merchantFor } from "@/server/sales";
export const maxDuration = 30;
const schema = z.object({
  network: z.enum(["mainnet", "devnet"]), currency: z.enum(currencyCodes), amount: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),
  orderReference: z.string().trim().min(1).max(100).optional(), idempotencyKey: z.string().regex(/^[A-Za-z0-9_.:-]{10,128}$/),
});
/** A shop's server opens a sale for the merchant its store key belongs to. The merchant's own wallet is paid. */
export const POST = (request: Request) => respond(async () => createSale(await merchantFor(request), await json(request, schema)));
