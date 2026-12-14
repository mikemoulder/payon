export const currencies = [
  { code: "NGN", symbol: "₦", name: "Nigerian naira" },
  { code: "USD", symbol: "$", name: "US dollar" },
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "GBP", symbol: "£", name: "British pound" },
  { code: "CAD", symbol: "CA$", name: "Canadian dollar" },
  { code: "AUD", symbol: "A$", name: "Australian dollar" },
  { code: "MYR", symbol: "RM", name: "Malaysian ringgit" },
  { code: "PHP", symbol: "₱", name: "Philippine peso" },
] as const;
export type Currency = (typeof currencies)[number]["code"];
export const isCurrency = (value: unknown): value is Currency => currencies.some((c) => c.code === value);

/** Minor units to a price: ₦700, £0.48. */
export function money(minor: number, code: Currency) {
  const whole = minor % 100 === 0 && (code === "NGN" || code === "PHP");
  return currencies.find((c) => c.code === code)!.symbol + (minor / 100).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

const euro = "AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK AD".split(" ");
const countries: Record<string, Currency> = { NG: "NGN", GB: "GBP", IM: "GBP", JE: "GBP", GG: "GBP", CA: "CAD", AU: "AUD", MY: "MYR", PH: "PHP", ...Object.fromEntries(euro.map((c) => [c, "EUR" as const])) };
/** The currency a visitor from this country most likely thinks in. Everywhere else sees dollars. */
export const currencyFor = (country: string | null | undefined): Currency => countries[country?.toUpperCase() ?? ""] ?? "USD";

const steps: Record<Currency, number> = { NGN: 50_00, PHP: 1_00, USD: 1, EUR: 1, GBP: 1, CAD: 1, AUD: 1, MYR: 10 };
/** A dollar price in another currency, rounded the way shops there price: to ₦50, ₱1, RM0.10 or a cent. */
export function localPrice(usdCents: number, code: Currency, perUsd: number) {
  if (code === "USD") return usdCents;
  const step = steps[code];
  return Math.max(step, Math.round((usdCents * perUsd) / step) * step);
}
