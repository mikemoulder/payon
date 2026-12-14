import { NextResponse } from "next/server";
import { z } from "zod";
import { PayError } from "./errors";

const headers = { "Cache-Control": "no-store" };

export async function respond(action: () => Promise<unknown>) {
  try {
    return NextResponse.json(await action(), { headers });
  } catch (error) {
    if (error instanceof PayError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status, headers });
    if (error instanceof z.ZodError) return NextResponse.json({ error: "The request is not valid.", code: "invalid" }, { status: 400, headers });
    // Upstream errors can carry a URL with a key in it, so only the message's first words are logged.
    console.error("request failed", error instanceof Error ? error.name + ": " + error.message.slice(0, 120).replace(/https?:\S+/g, "[url]") : "unknown");
    return NextResponse.json({ error: "PayOn could not reach a service it needs. Try again in a moment.", code: "unavailable" }, { status: 503, headers });
  }
}

export async function json<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await request.text();
  if (text.length > 8192) throw new PayError(413, "The request is too large.");
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new PayError(400, "The request is not valid JSON."); }
  return schema.parse(value);
}
