import { respond } from "@/server/http";
import { demoWalletAddress } from "@/server/demo-wallet";
export const GET = (request: Request) => respond(() => demoWalletAddress(request));
