import { MerchantCheckout } from "@devpack/checkout-sdk";

let client: MerchantCheckout | undefined;

/** The PayOn checkout SDK, on the shop's server only: the store key never reaches the browser. */
export function payon() {
  const origin = process.env.PAYON_ORIGIN;
  const key = process.env.PAYON_STORE_KEY;
  if (!origin || !key) throw new Error("Set PAYON_ORIGIN and PAYON_STORE_KEY in apps/shop/.env.local.");
  client ??= new MerchantCheckout(origin, key);
  return client;
}
