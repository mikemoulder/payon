import type { AnyTokenSales } from "@devpack/contracts";
import { CheckoutError, database, requireUser } from "./checkout";

type Row = {
  id: string; order_reference: string | null; network: "mainnet" | "devnet"; currency: string; fiat_minor: string | number; usdc: string | number; bill_token: string;
  expires_at: string; status: "open" | "confirming" | "paid"; signature: string | null; paid_symbol: string | null; paid_amount: string | number | null; created_at: string;
};

/** What the dashboard shows for these rows. A devnet sale is practice and is never added to real money. */
export function salesView(rows: Row[], now = Date.now()): AnyTokenSales["sales"] {
  return rows.map((row) => ({
    id: row.id, orderReference: row.order_reference, network: row.network, currency: row.currency, fiatMinor: String(row.fiat_minor), usdc: String(row.usdc),
    status: row.status === "open" && new Date(row.expires_at).getTime() <= now ? "expired" as const : row.status, signature: row.signature,
    paidSymbol: row.paid_symbol, paidAmount: row.paid_amount === null ? null : Number(row.paid_amount), at: new Date(row.created_at).toISOString(),
  }));
}

/** A bill can still be paid until shortly after it expires; after that an unpaid sale needs no more checking. */
export const needsCheck = (row: Pick<Row, "status" | "expires_at">, now = Date.now()) => row.status === "confirming" || row.status === "open" && new Date(row.expires_at).getTime() + 300_000 > now;

/**
 * The merchant's sales paid with any token through the PayOn app. The payment server writes a sale as paid when it
 * reads the payment on chain, so unsettled sales are read there first. Nothing is marked paid from here.
 */
export async function anyTokenSales(request: Request): Promise<AnyTokenSales> {
  const user = await requireUser(request), db = database();
  const { data: merchant, error } = await db.from("merchants").select("id").eq("owner_id", user.id).maybeSingle();
  if (error) throw new CheckoutError(503, "Sales are temporarily unavailable.");
  if (!merchant) return { sales: [], mainnet: { usdc: "0", count: 0 } };
  const recent = async () => {
    const { data, error: readError } = await db.from("sales").select("*").eq("merchant_id", merchant.id).order("created_at", { ascending: false }).limit(30);
    if (readError) throw new CheckoutError(503, "Sales are temporarily unavailable.");
    return data as Row[];
  };
  let rows = await recent();
  const waiting = rows.filter((row) => needsCheck(row)).slice(0, 6);
  if (waiting.length) {
    const origin = process.env.PAYON_PAY_ORIGIN || "https://paywithpayon.vercel.app";
    const seen = await Promise.all(waiting.map(async (row) => {
      try { const response = await fetch(`${origin}/api/bills/${row.bill_token}`, { cache: "no-store", signal: AbortSignal.timeout(6000) }); return response.ok && (await response.json() as { status?: string }).status !== row.status; } catch { return false; }
    }));
    if (seen.some(Boolean)) rows = await recent();
  }
  const { data: paid, error: paidError } = await db.from("sales").select("usdc").eq("merchant_id", merchant.id).eq("network", "mainnet").eq("status", "paid");
  if (paidError) throw new CheckoutError(503, "Sales are temporarily unavailable.");
  return { sales: salesView(rows), mainnet: { usdc: paid.reduce((sum, row) => sum + BigInt(row.usdc), 0n).toString(), count: paid.length } };
}
