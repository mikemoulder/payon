import { buyerUsdcBalance } from "@/server/checkout";
import { respond } from "@/server/http";
export const GET = (request: Request) => respond(() => buyerUsdcBalance(request, new URL(request.url).searchParams.get("address")));
