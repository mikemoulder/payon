import { currencies, type Currency } from "@/server/currencies";
export function money(minor: string | number, code: Currency) {
  const value = Number(minor) / 100;
  return currencies.find((c) => c.code === code)!.symbol + value.toLocaleString("en-US", { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });
}
export const usdc = (units: string) => (Number(units) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 }) + " USDC";
export const short = (address: string) => address.slice(0, 4) + "…" + address.slice(-4);
