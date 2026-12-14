import { z } from "zod";
import { byId } from "@/server/catalog";
import { respond } from "@/server/http";
import { visitor } from "@/server/locale";
import { lineSchema } from "@/server/orders";
export const POST = (request: Request) => respond(async () => {
  const { lines } = z.object({ lines: lineSchema }).parse(await request.json());
  const { currency, price } = await visitor();
  const priced = lines.map((l) => {
    const p = byId.get(l.id), gone = !p?.sizes.some((s) => s.size === l.size && s.stock);
    return { ...l, title: p?.title ?? "Unknown item", brand: p?.brand ?? "", image: p?.images[0] ?? "", gone, total: gone ? 0 : price(p!.usdCents) * l.qty };
  });
  return { currency, lines: priced, total: priced.reduce((sum, l) => sum + l.total, 0) };
});
