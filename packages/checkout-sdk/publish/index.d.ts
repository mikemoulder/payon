/** A PayOn checkout as the store's server sees it. Amounts are USDC base units (6 decimals) as strings. */
export interface PaymentView {
  id: string;
  merchantName: string;
  channel: "counter" | "online";
  amount: string;
  /** ISO 8601. */
  expiresAt: string;
  /** Fulfil the order only when this is "paid": a finalized, exact USDC transfer was verified on Solana. */
  status: "open" | "confirming" | "paid" | "expired" | "review";
  /** The Solana transaction signature once a transfer is matched. */
  signature: string | null;
}

export interface CreatePaymentInput {
  /** USDC base units as a string, for example "12500000" for 12.50 USDC (up to 1,000 USDC). */
  amount: string;
  /** Your order reference, shown on the merchant's receipt (up to 100 characters). */
  orderReference?: string;
  /** A stable key per order (10-128 characters of A-Z a-z 0-9 _ . : -). A retry with the same key returns the same checkout. */
  idempotencyKey: string;
}

export interface CreatePaymentResult {
  payment: PaymentView;
  /** The hosted checkout page to send the buyer to. It carries the buyer's checkout token: do not log it. */
  checkoutUrl: string;
}

/** Server-side client for PayOn checkouts. It refuses to run in a browser, so the store key never reaches a buyer. */
export declare class MerchantCheckout {
  /**
   * @param origin Your PayOn origin, for example "https://getpayon.vercel.app". HTTPS only (http://localhost allowed).
   * @param storeKey The store key from the PayOn dashboard (Developers). Keep it on your server.
   */
  constructor(origin: string, storeKey: string);
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  getPayment(id: string): Promise<PaymentView>;
}
