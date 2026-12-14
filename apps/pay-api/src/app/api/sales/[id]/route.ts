import { respond } from "@/server/http";
import { getSale } from "@/server/pay";
import { merchantFor } from "@/server/sales";
export const dynamic = "force-dynamic";
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) => respond(async () => getSale(await merchantFor(request), (await params).id));
