import { PayOn, type Rates } from "@devpack/checkout-sdk/any-token";

export class StoreError extends Error {
  constructor(readonly status: number, message: string, readonly code = "invalid") { super(message); }
}

let client: PayOn | undefined;
/** The PayOn SDK, on the shop's server only: it decides which wallet is paid. */
export function payon() {
  const recipient = process.env.STORE_WALLET;
  if (!recipient) throw new StoreError(503, "Tollmark's checkout is not open yet.", "closed");
  return client ??= new PayOn({ recipient, origin: process.env.PAYON_ORIGIN || undefined });
}

const ratesOrigin = () => new URL(process.env.PAYON_ORIGIN || "https://paywithpayon.vercel.app").origin;
let held: { at: number; perUsd: Record<string, number> } | undefined;
/** CoinGecko's exchange rates, through PayOn. Prices move with them at most once every ten minutes. */
export async function perUsd(): Promise<Record<string, number>> {
  if (held && Date.now() - held.at < 600_000) return held.perUsd;
  try {
    // Prices must show before the shop has a wallet, so this reads the public rates without the checkout client.
    const response = await fetch(ratesOrigin() + "/api/rates", { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error("PayOn answered " + response.status);
    const { perUsdc } = await response.json() as Rates;
    if (!(perUsdc?.USD > 0)) throw new Error("No dollar rate");
    held = { at: Date.now(), perUsd: Object.fromEntries(Object.entries(perUsdc).map(([code, rate]) => [code, rate / perUsdc.USD])) };
  } catch (error) {
    if (!held) throw error;
    console.error("rates not refreshed:", error instanceof Error ? error.message : "unknown");
  }
  return held!.perUsd;
}
