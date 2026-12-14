import { PayOn } from "@devpack/checkout-sdk/any-token";

export class StoreError extends Error {
  constructor(readonly status: number, message: string, readonly code = "invalid") { super(message); }
}

let client: PayOn | undefined;
/** The PayOn SDK with Tollmark's PayOn Business store key, on the shop's server only. */
export function payon() {
  const storeKey = process.env.PAYON_STORE_KEY;
  if (!storeKey) throw new StoreError(503, "Tollmark's checkout is not open yet.", "closed");
  return client ??= new PayOn({ storeKey, origin: process.env.PAYON_ORIGIN || undefined });
}

let held: { at: number; perUsd: Record<string, number> } | undefined;
/** CoinGecko's exchange rates, through PayOn. Prices move with them at most once every ten minutes. */
export async function perUsd(): Promise<Record<string, number>> {
  if (held && Date.now() - held.at < 600_000) return held.perUsd;
  try {
    const { perUsdc } = await payon().getRates();
    held = { at: Date.now(), perUsd: Object.fromEntries(Object.entries(perUsdc).map(([code, rate]) => [code, rate / perUsdc.USD])) };
  } catch (error) {
    if (!held) throw error;
    console.error("rates not refreshed:", error instanceof Error ? error.message : "unknown");
  }
  return held!.perUsd;
}
