import { rates } from "@/server/coingecko";
import { respond } from "@/server/http";
export const dynamic = "force-dynamic";
export const GET = () => respond(rates);
