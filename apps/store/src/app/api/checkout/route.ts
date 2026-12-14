import { z } from "zod";
import { currencies } from "@/lib/money";
import { respond } from "@/server/http";
import { lineSchema, placeOrder } from "@/server/orders";
const schema = z.object({ lines: lineSchema, currency: z.enum(currencies.map((c) => c.code)), expected: z.number().int().positive(), network: z.enum(["mainnet", "devnet"]) });
export const maxDuration = 30;
export const POST = (request: Request) => respond(async () => ({ order: await placeOrder(schema.parse(await request.json())) }));
