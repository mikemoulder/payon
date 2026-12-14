import { z } from "zod";

export const usdcDecimals = 6;
export const devnetUsdcMint = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
export const maxCheckoutBaseUnits = 1_000_000_000n;
export const addressSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
export const signatureSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/);
export const checkoutTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const checkoutIdSchema = z.uuid();

export const amountSchema = z.string().regex(/^[1-9][0-9]{0,9}$/)
  .refine((value) => Number(value) <= Number(maxCheckoutBaseUnits), "Checkout exceeds 1,000 USDC");

export const createPaymentSchema = z.strictObject({
  amount: amountSchema,
  orderReference: z.string().trim().min(1).max(100).optional(),
});

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_.:-]{10,128}$/);

export const paymentViewSchema = z.strictObject({
  id: checkoutIdSchema,
  merchantName: z.string().min(1),
  channel: z.enum(["counter", "online"]),
  amount: amountSchema,
  expiresAt: z.iso.datetime({ offset: true }),
  status: z.enum(["open", "confirming", "paid", "expired", "review"]),
  signature: signatureSchema.nullable(),
});
export type PaymentView = z.infer<typeof paymentViewSchema>;

export const paymentAttemptSchema = z.strictObject({
  payer: addressSchema,
  recipient: addressSchema,
  mint: z.literal(devnetUsdcMint),
  amount: amountSchema,
});
export type PaymentAttempt = z.infer<typeof paymentAttemptSchema>;

export const createPaymentResultSchema = z.strictObject({
  payment: paymentViewSchema,
  checkoutUrl: z.url(),
});

export const activitySchema = z.array(z.strictObject({
  payment: paymentViewSchema,
  orderReference: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }).optional(),
}));
export type Activity = z.infer<typeof activitySchema>;

export function parseUsdc(text: string): string {
  const value = text.trim();
  if (!/^(?:0|[1-9][0-9]{0,3})(?:\.[0-9]{1,6})?$/.test(value)) {
    throw new Error("Enter a USDC amount with up to six decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  const parsed = amountSchema.safeParse((BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, "0"))).toString());
  if (!parsed.success) throw new Error("Enter an amount greater than zero and up to 1,000 USDC.");
  return parsed.data;
}

/** Lamports to SOL with up to nine exact decimals and at least two ("0.05", "1.25"). */
export function formatSol(lamports: string): string {
  const digits = lamports.padStart(10, "0");
  const fraction = digits.slice(-9).replace(/0+$/, "").padEnd(2, "0");
  return digits.slice(0, -9) + "." + fraction;
}

/** Formats a deposit amount in its own asset's units. */
export function formatAsset(asset: "USDC" | "SOL", baseUnits: string): string {
  return asset === "SOL" ? formatSol(baseUnits) : formatUsdc(baseUnits);
}

export function formatUsdc(baseUnits: string): string {
  const digits = baseUnits.padStart(7, "0");
  const fraction = digits.slice(-6).replace(/0+$/, "").padEnd(2, "0");
  return digits.slice(0, -6) + "." + fraction;
}

export const merchantSchema = z.object({
  id: z.uuid(), name: z.string(), slug: z.string(), recipient: addressSchema,
});

/** USDC or SOL sent straight to the merchant wallet, for example from the printed sign. */
export const depositSchema = z.strictObject({
  signature: signatureSchema,
  asset: z.enum(["USDC", "SOL"]),
  amount: z.string().regex(/^[1-9][0-9]*$/),
  source: addressSchema.nullable(),
  receivedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type Deposit = z.infer<typeof depositSchema>;

export const workspaceSchema = z.object({
  merchant: merchantSchema.nullable(),
  linkedWallet: addressSchema.nullable(),
  usdcBalance: z.string().regex(/^[0-9]+$/).nullable(),
  solBalance: z.string().regex(/^[0-9]+$/).nullable().default(null),
  activity: activitySchema,
  deposits: z.array(depositSchema).default([]),
  /** The shared demo store, open to anyone: its key, wallet and withdrawals are locked. */
  demo: z.boolean().default(false),
});

export type Workspace = z.infer<typeof workspaceSchema>;

const baseUnitsSchema = z.string().regex(/^[0-9]+$/);

/** Thirty days of verified receipts for the merchant dashboard. Amounts are integer base units. */
export const analyticsSchema = z.strictObject({
  since: z.iso.datetime({ offset: true }),
  days: z.array(z.strictObject({ date: z.iso.date(), usdc: baseUnitsSchema, sales: z.number().int().nonnegative() })),
  channels: z.strictObject({ counter: baseUnitsSchema, online: baseUnitsSchema, sign: baseUnitsSchema }),
  usdcReceived: baseUnitsSchema,
  solReceived: baseUnitsSchema,
  counts: z.strictObject({
    paid: z.number().int().nonnegative(), review: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(), deposits: z.number().int().nonnegative(),
  }),
});
export type Analytics = z.infer<typeof analyticsSchema>;

export const solanaPayRequestSchema = z.strictObject({
  reference: addressSchema,
  recipient: addressSchema,
  mint: z.literal(devnetUsdcMint),
  amount: amountSchema,
  expiresAt: z.iso.datetime({ offset: true }),
  url: z.string().startsWith("solana:"),
});
export type SolanaPayRequest = z.infer<typeof solanaPayRequestSchema>;

/**
 * A fixed-price service an AI agent sells through the PayOn MCP server. The operator
 * configures the price on the server; the agent only names the service and its job.
 */
export const agentServiceIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/);
export const agentJobIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$/);
export const agentServiceSchema = z.strictObject({
  store: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/),
  id: agentServiceIdSchema,
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(300),
  amount: amountSchema,
});
export type AgentService = z.infer<typeof agentServiceSchema>;

/** Order references of agent checkouts: `agent:<service>:<job>`, at most 95 characters, within the 100-character order reference. */
export function agentOrderReference(serviceId: string, jobId: string) {
  return "agent:" + agentServiceIdSchema.parse(serviceId) + ":" + agentJobIdSchema.parse(jobId);
}

export function parseAgentOrderReference(reference: string | null) {
  const match = reference?.match(/^agent:([a-z0-9][a-z0-9-]{1,39}):([A-Za-z0-9][A-Za-z0-9_.-]{0,47})$/);
  return match ? { serviceId: match[1], jobId: match[2] } : null;
}

/** How a checkout is named in the merchant's ledger, on the web dashboard and in the Android app. */
export function saleLabel(channel: "counter" | "online", orderReference: string | null) {
  const job = parseAgentOrderReference(orderReference);
  if (job) return "Agent job " + job.jobId + " · " + job.serviceId;
  return orderReference ?? (channel === "online" ? "Online order" : "Counter sale");
}

/** A sale priced in the shop's currency and paid with any token, as the merchant dashboard shows it. */
export const anyTokenSaleSchema = z.strictObject({
  id: z.uuid(),
  orderReference: z.string().nullable(),
  network: z.enum(["mainnet", "devnet"]),
  currency: z.string().length(3),
  fiatMinor: baseUnitsSchema,
  usdc: baseUnitsSchema,
  status: z.enum(["open", "confirming", "paid", "expired"]),
  signature: signatureSchema.nullable(),
  paidSymbol: z.string().nullable(),
  paidAmount: z.number().nullable(),
  at: z.iso.datetime({ offset: true }),
});
export type AnyTokenSale = z.infer<typeof anyTokenSaleSchema>;
export const anyTokenSalesSchema = z.strictObject({
  sales: z.array(anyTokenSaleSchema),
  /** Everything received on mainnet. Devnet practice sales are never counted as money. */
  mainnet: z.strictObject({ usdc: baseUnitsSchema, count: z.number().int().nonnegative() }),
});
export type AnyTokenSales = z.infer<typeof anyTokenSalesSchema>;
