import { respond } from "@/server/http";
import { demoSession } from "@/server/pollar-session";
export const POST = () => respond(() => demoSession());
