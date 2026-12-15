import { NextResponse, type NextRequest } from "next/server";

/**
 * The Android app calls this API directly and needs no CORS. The app's browser preview runs on localhost
 * during development and demo recording, so only a localhost origin is allowed to call it from a page.
 */
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || !local.test(origin)) return NextResponse.next();
  const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", Vary: "Origin" };
  if (request.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: cors });
  const response = NextResponse.next();
  for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
  return response;
}

export const config = { matcher: "/api/:path*" };
