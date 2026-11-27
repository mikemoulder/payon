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

export function formatUsdc(baseUnits: string): string {
  const digits = baseUnits.padStart(7, "0");
  const fraction = digits.slice(-6).replace(/0+$/, "").padEnd(2, "0");
  return digits.slice(0, -6) + "." + fraction;
}

export const merchantSchema = z.object({
  id: z.uuid(), name: z.string(), slug: z.string(), recipient: addressSchema,
});

export const workspaceSchema = z.object({
  merchant: merchantSchema.nullable(),
  linkedWallet: addressSchema.nullable(),
  usdcBalance: z.string().regex(/^[0-9]+$/).nullable(),
  activity: activitySchema,
});

export type Workspace = z.infer<typeof workspaceSchema>;

export const solanaPayRequestSchema = z.strictObject({
  reference: addressSchema,
  recipient: addressSchema,
  mint: z.literal(devnetUsdcMint),
  amount: amountSchema,
  expiresAt: z.iso.datetime({ offset: true }),
  url: z.string().startsWith("solana:"),
});
export type SolanaPayRequest = z.infer<typeof solanaPayRequestSchema>;
