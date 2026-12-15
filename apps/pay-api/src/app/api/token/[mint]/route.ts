import { respond } from "@/server/http";
import { tokenInfo } from "@/server/wallet-actions";
export const dynamic = "force-dynamic";
export const GET = (request: Request, { params }: { params: Promise<{ mint: string }> }) => respond(async () => {
  const query = new URL(request.url).searchParams;
  return tokenInfo((await params).mint, query.get("network") === "devnet" ? "devnet" : "mainnet", query.get("wallet") ?? undefined);
});
