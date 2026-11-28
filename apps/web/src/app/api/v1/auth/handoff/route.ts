import { respond } from "@/server/http";
import { handoffToken } from "@/server/pollar-session";
export const POST = (request: Request) => respond(() => handoffToken(request));
