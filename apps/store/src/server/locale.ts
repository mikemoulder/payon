import { cookies, headers } from "next/headers";
import { currencyFor, isCurrency, localPrice, type Currency } from "@/lib/money";
import { perUsd } from "./payon";

export const currencyCookie = "tollmark-currency";

/**
 * Which currency this visitor sees. Their own choice wins; otherwise it follows the country of their IP address,
 * which Vercel works out and passes along. The address itself is never read or stored.
 */
export async function visitor() {
  const chosen = (await cookies()).get(currencyCookie)?.value;
  const country = (await headers()).get("x-vercel-ip-country");
  const currency: Currency = isCurrency(chosen) ? chosen : currencyFor(country);
  const place = !chosen && country ? new Intl.DisplayNames("en", { type: "region" }).of(country) ?? null : null;
  let rate = 1, shown = currency;
  if (currency !== "USD") {
    const found = await perUsd().then((rates) => rates[currency]).catch(() => undefined);
    // Without a rate the shop stays open in dollars rather than guessing a price.
    if (found) rate = found; else shown = "USD";
  }
  return { currency: shown, place, price: (usdCents: number) => localPrice(usdCents, shown, rate) };
}
