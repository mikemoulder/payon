import { reconcile } from "@/server/checkout";
import { respond } from "@/server/http";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const GET = (request: Request) => respond(() => reconcile(request));
export const POST = GET;
