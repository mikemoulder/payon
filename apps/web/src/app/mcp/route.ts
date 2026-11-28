import { NextResponse } from "next/server";
import { agentServices } from "@/server/agent-services";
import { agentCheckoutStatus, CheckoutError, createAgentCheckout, env, merchantForStoreKey } from "@/server/checkout";
import { body } from "@/server/http";
import { mcpMessage, supportedProtocolVersions } from "@/server/mcp";

/**
 * MCP endpoint for agents (Streamable HTTP, stateless, JSON responses). The agent's MCP client
 * sends the store key as `Authorization: Bearer store_...`; it scopes every call to that store.
 */
const headers = { "Cache-Control": "no-store" };

function failure(status: number, message: string) {
  const extra: Record<string, string> = status === 401 ? { "WWW-Authenticate": 'Bearer realm="payon", error="invalid_token"' } : {};
  return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message } }, { status, headers: { ...headers, ...extra } });
}

export async function POST(request: Request) {
  try {
    // Browsers send Origin; MCP clients do not. Refuse other sites to block DNS rebinding.
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(env("APP_ORIGIN")).origin) return failure(403, "This origin may not call the PayOn MCP server.");
    const version = request.headers.get("mcp-protocol-version");
    if (version && !supportedProtocolVersions.includes(version)) return failure(400, "Unsupported MCP protocol version.");
    const key = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!key) return failure(401, "Add your PayOn store key as a Bearer token.");
    const merchant = await merchantForStoreKey(key);
    const message = await body(request);
    const response = await mcpMessage(message, {
      merchantName: merchant.name,
      services: agentServices(merchant.slug),
      create: (service, jobId) => createAgentCheckout(merchant, service, jobId),
      status: (paymentId) => agentCheckoutStatus(merchant, paymentId),
    });
    if (!response) return new Response(null, { status: 202, headers });
    return NextResponse.json(response, { headers });
  } catch (error) {
    if (error instanceof CheckoutError) return failure(error.status, error.message);
    console.error("MCP request failed", error instanceof Error ? error.name : "UnknownError");
    return failure(503, "The PayOn MCP server is temporarily unavailable.");
  }
}

// Stateless server: no server-to-client stream and no sessions to close.
export function GET() {
  return new Response(null, { status: 405, headers: { ...headers, Allow: "POST" } });
}
export const DELETE = GET;
