import { createPaymentResultSchema, createPaymentSchema, checkoutIdSchema, idempotencyKeySchema, paymentViewSchema } from "@devpack/contracts";

export class MerchantCheckout {
  private origin: URL;

  constructor(origin: string, private readonly storeKey: string) {
    if (typeof window !== "undefined") throw new Error("MerchantCheckout is for a store server.");
    this.origin = new URL(origin);
    const local = this.origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(this.origin.hostname);
    if (this.origin.username || this.origin.password || (this.origin.protocol !== "https:" && !local)) {
      throw new Error("Use an HTTPS checkout origin.");
    }
  }

  private async request(path: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    headers.set("X-Store-Key", this.storeKey);
    const response = await fetch(new URL(path, this.origin), {
      ...options, headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000),
    });
    const data = await response.json() as { error?: string };
    if (!response.ok) throw new Error(data.error ?? "Checkout request failed.");
    return data;
  }

  async createPayment(input: { amount: string; orderReference?: string; idempotencyKey: string }) {
    const body = createPaymentSchema.parse({ amount: input.amount, orderReference: input.orderReference });
    return createPaymentResultSchema.parse(await this.request("/api/v1/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKeySchema.parse(input.idempotencyKey) },
      body: JSON.stringify(body),
    }));
  }

  async getPayment(id: string) {
    return paymentViewSchema.parse(await this.request("/api/v1/payments/" + checkoutIdSchema.parse(id)));
  }
}
