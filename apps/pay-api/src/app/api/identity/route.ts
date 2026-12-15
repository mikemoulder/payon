import { NextResponse } from "next/server";

/**
 * How the PayOn app introduces itself to wallets. It lives here, not in the APK, so the address a
 * wallet sees can change without a new build. PAYON_WALLET_IDENTITY_URI="none" sends no address.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const configured = process.env.PAYON_WALLET_IDENTITY_URI?.trim();
  const uri = configured === "none" ? undefined : configured || "https://getpayon.vercel.app";
  return NextResponse.json({ name: "PayOn", uri, icon: uri ? "icon.png" : undefined }, { headers: { "Cache-Control": "no-store" } });
}
