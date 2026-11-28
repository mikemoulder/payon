import assert from "node:assert/strict";
import { test } from "node:test";
import { agentOrderReference, parseAgentOrderReference, saleLabel, type AgentService } from "@devpack/contracts";
import { agentServices } from "../src/server/agent-services";
import { CheckoutError } from "../src/server/checkout";
import { mcpMessage, type McpContext } from "../src/server/mcp";

const service: AgentService = { store: "field", id: "logo-review", name: "Logo review", description: "A written review of one logo.", amount: "500000" };
const paymentId = "7de33c66-5861-4581-8669-385a4c7c4a86";

/** In-memory stand-in for the checkout service: one checkout per job, like the database's creation key. */
function fixture() {
  const jobs = new Map<string, { id: string; status: "open" | "paid" }>();
  const view = (status: "open" | "paid") => ({
    payment: { id: paymentId, merchantName: "Field Supply", channel: "online" as const, amount: "500000", expiresAt: "2026-11-29T00:00:00.000Z", status, signature: status === "paid" ? "2".repeat(87) : null },
    checkoutUrl: "https://payon.example/pay/" + paymentId + "?t=x",
  });
  const context: McpContext = {
    merchantName: "Field Supply",
    services: [service],
    create: async (_service, jobId) => {
      const created = !jobs.has(jobId);
      if (created) jobs.set(jobId, { id: paymentId, status: "open" });
      return { ...view("open"), created };
    },
    status: async (id) => {
      const job = [...jobs.entries()].find(([, value]) => value.id === id);
      if (!job) throw new CheckoutError(404, "Checkout not found.");
      return { ...view(job[1].status), serviceId: service.id, jobId: job[0],
        receipt: job[1].status === "paid" ? { signature: "2".repeat(87), payer: "9".repeat(44), slot: 1, recordedAt: "2026-11-28T00:00:00.000Z", explorerUrl: "https://explorer.solana.com/tx/x?cluster=devnet" } : null };
    },
  };
  return { context, jobs };
}

const call = (context: McpContext, name: string, args: unknown, id = 3) =>
  mcpMessage({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }, context) as Promise<{ result: { isError: boolean; structuredContent?: Record<string, unknown>; content: { text: string }[] } }>;

test("initialize negotiates a supported protocol version and offers only tools", async () => {
  const { context } = fixture();
  const known = await mcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }, context) as { result: { protocolVersion: string; capabilities: object } };
  assert.equal(known.result.protocolVersion, "2025-06-18");
  assert.deepEqual(known.result.capabilities, { tools: { listChanged: false } });
  const unknown = await mcpMessage({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } }, context) as { result: { protocolVersion: string } };
  assert.equal(unknown.result.protocolVersion, "2025-11-25");
  assert.equal(await mcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, context), null);
  assert.deepEqual(await mcpMessage([{ jsonrpc: "2.0", id: 1, method: "ping" }], context), { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Send one JSON-RPC message per request." } });
  assert.deepEqual(await mcpMessage({ jsonrpc: "2.0", id: 9, method: "resources/list" }, context), { jsonrpc: "2.0", id: 9, error: { code: -32601, message: "Method not found." } });
});

test("tools/list exposes exactly the two checkout tools with the store's services", async () => {
  const { context } = fixture();
  const listed = await mcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, context) as { result: { tools: { name: string; inputSchema: { properties: { service_id?: { enum?: string[] } } } }[] } };
  assert.deepEqual(listed.result.tools.map((tool) => tool.name), ["create_checkout", "get_checkout_status"]);
  assert.deepEqual(listed.result.tools[0].inputSchema.properties.service_id?.enum, ["logo-review"]);
});

test("a retried job returns the same checkout and delivery waits for a verified payment", async () => {
  const { context, jobs } = fixture();
  const first = await call(context, "create_checkout", { service_id: "logo-review", job_id: "job-42" });
  const again = await call(context, "create_checkout", { service_id: "logo-review", job_id: "job-42" });
  assert.equal(first.result.isError, false);
  assert.equal(first.result.structuredContent?.created, true);
  assert.equal(again.result.structuredContent?.created, false);
  assert.equal(again.result.structuredContent?.payment_id, first.result.structuredContent?.payment_id);
  assert.equal(first.result.structuredContent?.amount_usdc, "0.50");

  const open = await call(context, "get_checkout_status", { payment_id: paymentId });
  assert.equal(open.result.structuredContent?.deliver, false);
  assert.equal(open.result.structuredContent?.receipt, null);
  jobs.get("job-42")!.status = "paid";
  const paid = await call(context, "get_checkout_status", { payment_id: paymentId });
  assert.equal(paid.result.structuredContent?.deliver, true);
  assert.equal((paid.result.structuredContent?.receipt as { signature: string }).signature, "2".repeat(87));
});

test("bad arguments, unknown services and foreign checkouts are tool errors, not prices the agent picks", async () => {
  const { context } = fixture();
  assert.equal((await call(context, "create_checkout", { service_id: "logo-review", job_id: "job 42" })).result.isError, true);
  assert.equal((await call(context, "create_checkout", { service_id: "logo-review", job_id: "j", amount: "1" })).result.isError, true);
  const unknown = await call(context, "create_checkout", { service_id: "free-stuff", job_id: "job-1" });
  assert.match(unknown.result.content[0].text, /Unknown service. Available: logo-review/);
  const foreign = await call(context, "get_checkout_status", { payment_id: "11111111-1111-4111-8111-111111111111" });
  assert.equal(foreign.result.isError, true);
  assert.equal(foreign.result.content[0].text, "Checkout not found.");
  const missing = await mcpMessage({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "transfer_funds", arguments: {} } }, context);
  assert.deepEqual(missing, { jsonrpc: "2.0", id: 5, error: { code: -32602, message: "Unknown tool." } });
});

test("service catalog is read per store and rejects malformed configuration", () => {
  const raw = JSON.stringify([service, { ...service, store: "other", id: "other-job" }]);
  assert.deepEqual(agentServices("field", raw).map((item) => item.id), ["logo-review"]);
  assert.deepEqual(agentServices("field", undefined), []);
  assert.throws(() => agentServices("field", "{"), /not configured correctly/);
  assert.throws(() => agentServices("field", JSON.stringify([{ ...service, amount: "0" }])), /not configured correctly/);
});

test("agent order references round-trip and fit the 100-character column", () => {
  const reference = agentOrderReference("a".repeat(40), "J".repeat(48));
  assert.ok(reference.length <= 100);
  assert.deepEqual(parseAgentOrderReference(reference), { serviceId: "a".repeat(40), jobId: "J".repeat(48) });
  assert.equal(parseAgentOrderReference("shop-order-104"), null);
  assert.throws(() => agentOrderReference("logo-review", "J".repeat(49)));
});

test("the merchant ledger names agent jobs apart from store orders", () => {
  assert.equal(saleLabel("online", "agent:logo-review:job-42"), "Agent job job-42 · logo-review");
  assert.equal(saleLabel("online", "shop-order-104"), "shop-order-104");
  assert.equal(saleLabel("counter", null), "Counter sale");
});
