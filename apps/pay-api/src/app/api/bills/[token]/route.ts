import { respond } from "@/server/http";
import { billState } from "@/server/pay";
export const dynamic = "force-dynamic";
export const GET = (_: Request, { params }: { params: Promise<{ token: string }> }) => respond(async () => billState((await params).token));
