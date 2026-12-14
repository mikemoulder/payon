import { PayOnError } from "@devpack/checkout-sdk/any-token";
import { z } from "zod";
import { StoreError } from "./payon";
export async function respond(action: () => Promise<unknown>) {
  const headers = { "Cache-Control": "no-store" };
  try { return Response.json(await action(), { headers }); } catch (error) {
    if (error instanceof StoreError) return Response.json({ error: error.message, code: error.code }, { status: error.status, headers });
    // PayOn's own refusals ("the last price could still be paid") are written for the customer. A bad key is the shop's problem.
    if (error instanceof PayOnError && error.status === 409) return Response.json({ error: error.message, code: error.code }, { status: 409, headers });
    if (error instanceof z.ZodError || error instanceof SyntaxError) return Response.json({ error: "That request is not valid.", code: "invalid" }, { status: 400, headers });
    console.error("request failed:", error instanceof Error ? error.message.slice(0, 160) : "unknown");
    return Response.json({ error: "PayOn could not be reached. Try again in a moment.", code: "unavailable" }, { status: 502, headers });
  }
}
