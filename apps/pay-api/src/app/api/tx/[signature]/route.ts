import { respond } from "@/server/http";
import { transactionStatus } from "@/server/wallet-actions";
export const dynamic = "force-dynamic";
export const GET = (request: Request, { params }: { params: Promise<{ signature: string }> }) =>
  respond(async () => transactionStatus((await params).signature, new URL(request.url).searchParams.get("network") === "devnet" ? "devnet" : "mainnet"));
