import { NextResponse } from "next/server";
import { CheckoutError } from "./checkout";

export async function respond(action: () => Promise<unknown>) {
  const headers = { "Cache-Control": "no-store" };
  try {
    return NextResponse.json(await action(), { headers });
  } catch (error) {
    if (error instanceof CheckoutError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
    console.error("Checkout request failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "The checkout service is temporarily unavailable." }, { status: 503, headers });
  }
}

export async function body(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new CheckoutError(415, "Use a JSON request.");
  }
  const content = await request.text();
  if (Buffer.byteLength(content) > 4096) throw new CheckoutError(413, "The request is too large.");
  try { return JSON.parse(content) as unknown; }
  catch { throw new CheckoutError(400, "The request is not valid JSON."); }
}
