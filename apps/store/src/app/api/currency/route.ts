import { cookies } from "next/headers";
import { z } from "zod";
import { currencies } from "@/lib/money";
import { respond } from "@/server/http";
import { currencyCookie } from "@/server/locale";
const schema = z.object({ currency: z.enum(currencies.map((c) => c.code)) });
export const POST = (request: Request) => respond(async () => {
  const { currency } = schema.parse(await request.json());
  (await cookies()).set(currencyCookie, currency, { path: "/", maxAge: 31_536_000, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  return { currency };
});
