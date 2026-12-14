import { respond } from "@/server/http";
import { anyTokenSales } from "@/server/sales";
export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(async () => anyTokenSales(request));
