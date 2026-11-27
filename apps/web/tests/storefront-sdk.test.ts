import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { MerchantCheckout } from "../../../packages/checkout-sdk/src/index";

test("store server creates a checkout with its key and reads the verified status", async () => {
  const payment = {
    id: "7de33c66-5861-4581-8669-385a4c7c4a86", merchantName: "Field Supply", channel: "online",
    amount: "10500000", expiresAt: "2026-11-29T00:00:00Z", status: "open", signature: null,
  };
  const seen: { method?: string; path?: string; key?: string; idempotency?: string; body?: unknown }[] = [];
  const server = createServer(async (req, res) => {
    const chunks: Uint8Array[] = [];
    for await (const part of req) chunks.push(Buffer.from(part));
    seen.push({
      method: req.method, path: req.url, key: req.headers["x-store-key"] as string,
      idempotency: req.headers["idempotency-key"] as string, body: chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined,
    });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(req.method === "POST" ? { payment, checkoutUrl: "https://example.com/pay/" + payment.id } :
      { ...payment, status: "paid", signature: "2".repeat(87) }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert(address && typeof address !== "string");
    const client = new MerchantCheckout("http://127.0.0.1:" + address.port, "test-fixture-key");
    const { checkoutUrl } = await client.createPayment({ amount: "10500000", orderReference: "field-104", idempotencyKey: "field-104-create" });
    assert.equal(checkoutUrl, "https://example.com/pay/" + payment.id);
    assert.equal((await client.getPayment(payment.id)).status, "paid");
    assert.deepEqual(seen, [
      { method: "POST", path: "/api/v1/payments", key: "test-fixture-key", idempotency: "field-104-create",
        body: { amount: "10500000", orderReference: "field-104" } },
      { method: "GET", path: "/api/v1/payments/" + payment.id, key: "test-fixture-key", idempotency: undefined, body: undefined },
    ]);
    assert.throws(() => new MerchantCheckout("http://example.com", "test-fixture-key"), /HTTPS/);
  } finally { server.close(); }
});
