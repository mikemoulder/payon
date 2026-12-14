import { respond } from "@/server/http";
import { walletView } from "@/server/pay";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const GET = (request: Request, { params }: { params: Promise<{ address: string }> }) =>
  respond(async () => walletView((await params).address, new URL(request.url).searchParams.get("network") === "devnet" ? "devnet" : "mainnet"));
