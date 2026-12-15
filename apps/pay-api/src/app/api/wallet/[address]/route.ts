import { respond } from "@/server/http";
import { walletView } from "@/server/pay";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const GET = (request: Request, { params }: { params: Promise<{ address: string }> }) => respond(async () => {
  const query = new URL(request.url).searchParams;
  // Tokens the owner imported by address, which the wallet scan would not list on its own.
  const extra = (query.get("extra") ?? "").split(",").filter((mint) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)).slice(0, 20);
  return walletView((await params).address, query.get("network") === "devnet" ? "devnet" : "mainnet", extra);
});
