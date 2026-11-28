import { agentJobIdSchema, checkoutIdSchema, formatUsdc, type AgentService, type PaymentView } from "@devpack/contracts";
import { z } from "zod";
import { CheckoutError } from "./checkout";

/**
 * PayOn's MCP server for AI agents that sell a service. It speaks JSON-RPC over the
 * Streamable HTTP transport in stateless mode: every POST carries one message and gets one
 * JSON response, so it runs in a serverless route with no session store. Two tools only:
 * create a checkout for a job, and read its verified status.
 */
export const supportedProtocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26"];
export const serverInfo = { name: "payon", title: "PayOn checkout", version: "0.1.0" };

type Checkout = { payment: PaymentView; checkoutUrl: string };
export type McpContext = {
  merchantName: string;
  services: AgentService[];
  create: (service: AgentService, jobId: string) => Promise<Checkout & { created: boolean }>;
  status: (paymentId: string) => Promise<Checkout & {
    serviceId: string | null; jobId: string | null;
    receipt: { signature: string; payer: string | null; slot: number; recordedAt: string; explorerUrl: string } | null;
  }>;
};

const requestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number().int()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const instructions = [
  "PayOn lets you charge a buyer in devnet USDC for a job before you deliver it.",
  "Call create_checkout with the service and a stable job ID, then give the buyer checkout_url.",
  "The buyer pays on that page with Pollar or any Solana wallet.",
  "Poll get_checkout_status with backoff (for example every 5 to 15 seconds) and deliver the job only when deliver is true.",
  "Calling create_checkout again with the same job ID returns the same checkout, so retries never charge twice.",
].join(" ");

function tools(services: AgentService[]) {
  return [
    {
      name: "create_checkout",
      title: "Create a checkout for a job",
      description: "Creates the hosted PayOn checkout for one paid job, or returns the existing one for the same job ID. "
        + "The price is fixed by the store for each service. Services: "
        + (services.length ? services.map((service) => `${service.id} (${service.name}, ${formatUsdc(service.amount)} USDC): ${service.description}`).join("; ")
          : "none are configured for this store yet") + ".",
      inputSchema: {
        type: "object",
        properties: {
          service_id: { type: "string", description: "The service being sold.", ...(services.length ? { enum: services.map((service) => service.id) } : {}) },
          job_id: {
            type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$",
            description: "Your stable ID for this job, up to 48 letters, digits, dots, dashes or underscores. Reuse it on retries.",
          },
        },
        required: ["service_id", "job_id"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "get_checkout_status",
      title: "Read a checkout's verified status",
      description: "Returns the checkout's status as verified on Solana. deliver is true only after a finalized, exact USDC transfer "
        + "to the store has been recorded, and then receipt holds the transaction signature and explorer link.",
      inputSchema: {
        type: "object",
        properties: { payment_id: { type: "string", format: "uuid", description: "payment_id from create_checkout." } },
        required: ["payment_id"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
  ];
}

function describe(checkout: Checkout) {
  return {
    payment_id: checkout.payment.id,
    status: checkout.payment.status,
    deliver: checkout.payment.status === "paid",
    amount_usdc: formatUsdc(checkout.payment.amount),
    amount_base_units: checkout.payment.amount,
    asset: "USDC",
    cluster: "devnet",
    merchant: checkout.payment.merchantName,
    checkout_url: checkout.checkoutUrl,
    expires_at: checkout.payment.expiresAt,
  };
}

function toolResult(structured: Record<string, unknown>, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(structured, null, 2) }], structuredContent: structured, isError };
}

function toolError(message: string) {
  return { content: [{ type: "text", text: message }], isError: true };
}

async function callTool(name: unknown, args: unknown, context: McpContext) {
  if (name === "create_checkout") {
    const input = z.strictObject({ service_id: z.string(), job_id: agentJobIdSchema }).safeParse(args);
    if (!input.success) return toolError("Give a service_id and a job_id of up to 48 letters, digits, dots, dashes or underscores.");
    const service = context.services.find((item) => item.id === input.data.service_id);
    if (!service) {
      return toolError(`Unknown service. Available: ${context.services.map((item) => item.id).join(", ") || "none"}.`);
    }
    const checkout = await context.create(service, input.data.job_id);
    return toolResult({
      ...describe(checkout), service_id: service.id, job_id: input.data.job_id, created: checkout.created,
      next_step: "Send checkout_url to the buyer, then poll get_checkout_status. Deliver the job once, only when deliver is true.",
    });
  }
  if (name === "get_checkout_status") {
    const input = z.strictObject({ payment_id: checkoutIdSchema }).safeParse(args);
    if (!input.success) return toolError("Give the payment_id returned by create_checkout.");
    const checkout = await context.status(input.data.payment_id);
    return toolResult({ ...describe(checkout), service_id: checkout.serviceId, job_id: checkout.jobId, receipt: checkout.receipt });
  }
  return null;
}

const rpcError = (id: string | number | null, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

/** Handles one JSON-RPC message. Returns the response, or null for a notification or a response sent by the client. */
export async function mcpMessage(message: unknown, context: McpContext): Promise<object | null> {
  if (Array.isArray(message)) return rpcError(null, -32600, "Send one JSON-RPC message per request.");
  const parsed = requestSchema.safeParse(message);
  if (!parsed.success) {
    // A client's response to a server request has no method; this server never sends requests.
    if (message && typeof message === "object" && !("method" in message) && "id" in message) return null;
    return rpcError(null, -32600, "Invalid JSON-RPC request.");
  }
  const { id, method, params } = parsed.data;
  if (id === undefined) return null;
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id, result });

  switch (method) {
    case "initialize": {
      const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
      return reply({
        protocolVersion: supportedProtocolVersions.includes(requested) ? requested : supportedProtocolVersions[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo,
        instructions: `${instructions} You are selling for the store "${context.merchantName}".`,
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: tools(context.services) });
    case "tools/call": {
      try {
        const result = await callTool(params?.name, params?.arguments ?? {}, context);
        return result ? reply(result) : rpcError(id, -32602, "Unknown tool.");
      } catch (error) {
        if (error instanceof CheckoutError && error.status < 500) return reply(toolError(error.message));
        if (error instanceof CheckoutError) return reply(toolError(error.message + " Try again shortly."));
        throw error;
      }
    }
    default:
      return rpcError(id, -32601, "Method not found.");
  }
}
