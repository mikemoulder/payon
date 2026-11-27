import { analytics } from "@/server/checkout";
import { respond } from "@/server/http";
export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(() => analytics(request));
