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
const saleSchema = z.object({ id: z.uuid(), token: z.string(), orderReference: z.string().nullable(), bill: billSchema, status: z.enum(["open", "confirming", "paid", "expired"]), receipt: receiptSchema.nullable() });
const ratesSchema = z.object({ perUsdc: z.record(z.enum(currencies), z.number().positive()), updatedAt: z.number() });

export type Bill = z.infer<typeof billSchema>;
export type Rates = z.infer<typeof ratesSchema>;
export type Sale = z.infer<typeof saleSchema> & {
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
 * Sales priced in the shop's own currency and paid with any token the customer holds. The store key says which
 * PayOn Business merchant this is: that merchant's wallet receives exact USDC, and the sale appears in its
 * dashboard. Runs on the shop's server, because the key must never reach a browser.
 */
export class PayOn {
  private readonly origin: string;

  constructor(private readonly options: { storeKey: string; origin?: string }) {
    if (typeof window !== "undefined") throw new Error("PayOn is for a shop's server.");
    const origin = new URL(options.origin ?? "https://paywithpayon.vercel.app");
    const local = origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname);
    if (origin.protocol !== "https:" && !local) throw new Error("Use an HTTPS PayOn origin.");
    this.origin = origin.origin;
  }

  private async call(path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(this.origin + path, {
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { "Content-Type": "application/json", "X-Store-Key": this.options.storeKey },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12_000),
    });
    const data = await response.json().catch(() => ({})) as { error?: string; code?: string };
    if (!response.ok) throw new PayOnError(response.status, data.error ?? "PayOn did not answer.", data.code ?? "unavailable");
    return data;
  }
  private sale(data: unknown): Sale {
    const sale = saleSchema.parse(data);
    return { ...sale, ...checkoutLinks(this.origin, sale.token) };
  }

  /**
   * Opens a sale for an exact amount. The exchange rate is fixed for 15 minutes. Use the order's own number as
   * the idempotency key: asking again returns the same sale, with a fresh rate once the last one has run out.
   */
  async createSale(input: { currency: Currency; amountMinor: number; idempotencyKey: string; orderReference?: string; network?: Network }): Promise<Sale> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new Error("The amount must be a whole number of hundredths.");
    const amount = `${Math.floor(input.amountMinor / 100)}.${String(input.amountMinor % 100).padStart(2, "0")}`;
    const sale = this.sale(await this.call("/api/sales", { network: input.network ?? "mainnet", currency: input.currency, amount, orderReference: input.orderReference, idempotencyKey: input.idempotencyKey }));
    if (sale.bill.fiatMinor !== String(input.amountMinor) || sale.bill.currency !== input.currency) throw new Error("PayOn returned a different sale than the one requested.");
    return sale;
  }

  /** Reads a sale. Fulfil the order once the status is "paid": an exact, final payment to the merchant's wallet. */
  async getSale(id: string): Promise<Sale> {
    return this.sale(await this.call("/api/sales/" + z.uuid().parse(id)));
  }

  /** What one USDC is worth in each currency, from CoinGecko. Price a catalogue with it. */
  async getRates(): Promise<Rates> {
    return ratesSchema.parse(await this.call("/api/rates"));
  }
}

export class PayOnError extends Error {
  constructor(readonly status: number, message: string, readonly code: string) { super(message); }
}
