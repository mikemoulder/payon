import { z } from "zod";

/** Currencies a shop can price in. */
export const currencies = ["NGN", "EUR", "GBP", "CAD", "AUD", "MYR", "PHP", "USD"] as const;
export type Currency = (typeof currencies)[number];
export type Network = "mainnet" | "devnet";

const units = z.string().regex(/^\d+$/);
const billSchema = z.object({
  network: z.enum(["mainnet", "devnet"]), currency: z.enum(currencies), fiatMinor: units, usdc: units,
  recipient: z.string(), label: z.string(), expiresAt: z.number(), reference: z.string(), rate: z.number(),
});
const receiptSchema = z.object({
  signature: z.string(), payer: z.string(), paidWith: z.object({ mint: z.string(), amount: units, decimals: z.number() }), usdc: units, at: z.number().nullable(), final: z.boolean(),
});
const stateSchema = z.object({ bill: billSchema, status: z.enum(["open", "confirming", "paid", "expired"]), receipt: receiptSchema.nullable() });
const ratesSchema = z.object({ perUsdc: z.record(z.enum(currencies), z.number().positive()), updatedAt: z.number() });

export type Bill = z.infer<typeof billSchema>;
export type CheckoutState = z.infer<typeof stateSchema>;
export type Rates = z.infer<typeof ratesSchema>;
export type AnyTokenCheckout = {
  /** Identifies the checkout. Keep it with the order. */
  token: string;
  bill: Bill;
  /** Show this as a QR code: the PayOn app scans it, and any browser opens it. */
  checkoutUrl: string;
  /** For a shopper already on an Android phone: opens the PayOn app, or checkoutUrl when it is not installed. */
  androidUrl: string;
};

/** The links for a checkout token. */
export function checkoutLinks(origin: string, token: string) {
  const checkoutUrl = `${new URL(origin).origin}/b/${token}`;
  return { checkoutUrl, androidUrl: `intent://pay/${token}#Intent;scheme=payon-app;package=com.payon.app;S.browser_fallback_url=${encodeURIComponent(checkoutUrl)};end` };
}

/**
 * Checkouts priced in the shop's own currency. The customer pays with any token they hold; the shop's own
 * wallet receives exact USDC. Runs on the shop's server, because it decides who is paid and how much.
 */
export class PayOn {
  private readonly origin: string;

  constructor(private readonly options: { recipient: string; origin?: string }) {
    if (typeof window !== "undefined") throw new Error("PayOn is for a shop's server.");
    const origin = new URL(options.origin ?? "https://paywithpayon.vercel.app");
    const local = origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname);
    if (origin.protocol !== "https:" && !local) throw new Error("Use an HTTPS PayOn origin.");
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(options.recipient)) throw new Error("Set the shop's Solana wallet address as the recipient.");
    this.origin = origin.origin;
  }

  private async call(path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(this.origin + path, {
      ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000),
    });
    const data = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) throw new Error(data.error ?? "PayOn did not answer.");
    return data;
  }

  /** Opens a checkout for an exact amount in the shop's currency. The rate is fixed for 15 minutes. */
  async createCheckout(input: { currency: Currency; amountMinor: number; label: string; network?: Network }): Promise<AnyTokenCheckout> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new Error("The amount must be a whole number of hundredths.");
    const amount = `${Math.floor(input.amountMinor / 100)}.${String(input.amountMinor % 100).padStart(2, "0")}`;
    const { token, bill } = z.object({ token: z.string(), bill: billSchema }).parse(await this.call("/api/bills", { network: input.network ?? "mainnet", currency: input.currency, amount, recipient: this.options.recipient, label: input.label }));
    if (bill.recipient !== this.options.recipient || bill.fiatMinor !== String(input.amountMinor) || bill.currency !== input.currency) throw new Error("PayOn returned a different checkout than the one requested.");
    return { token, bill, ...checkoutLinks(this.origin, token) };
  }

  /** Reads a checkout from the chain. Fulfil the order once the status is "paid": an exact, final payment to the shop's wallet. */
  async getCheckout(token: string): Promise<CheckoutState> {
    if (!/^[A-Za-z0-9_-]{100,240}$/.test(token)) throw new Error("That is not a PayOn checkout.");
    const state = stateSchema.parse(await this.call("/api/bills/" + token));
    if (state.bill.recipient !== this.options.recipient) throw new Error("This checkout pays another shop.");
    return state;
  }

  /** What one USDC is worth in each currency, from CoinGecko. Price a catalogue with it. */
  async getRates(): Promise<Rates> {
    return ratesSchema.parse(await this.call("/api/rates"));
  }

  links(token: string) {
    return checkoutLinks(this.origin, token);
  }
}
