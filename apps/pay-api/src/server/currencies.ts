/** Currencies a seller can price in. All seven come from CoinGecko's simple price. Order is part of the bill format: only append. */
export const currencies = [
  { code: "NGN", symbol: "₦", name: "Nigerian naira" },
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "GBP", symbol: "£", name: "British pound" },
  { code: "CAD", symbol: "CA$", name: "Canadian dollar" },
  { code: "AUD", symbol: "A$", name: "Australian dollar" },
  { code: "MYR", symbol: "RM", name: "Malaysian ringgit" },
  { code: "PHP", symbol: "₱", name: "Philippine peso" },
  { code: "USD", symbol: "$", name: "US dollar" },
] as const;
export type Currency = (typeof currencies)[number]["code"];
export const currencyCodes = currencies.map((c) => c.code) as [Currency, ...Currency[]];
