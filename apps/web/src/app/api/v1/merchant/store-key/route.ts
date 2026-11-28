import { replaceStoreKey } from "@/server/checkout";
import { respond } from "@/server/http";
export const POST = (request: Request) => respond(() => replaceStoreKey(request));
