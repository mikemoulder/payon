import { activity } from "@/server/checkout";
import { respond } from "@/server/http";
export const GET = (request: Request) => respond(async () => activity(request));
