import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { anyTokenSaleSchema } from "@devpack/contracts";
import { needsCheck, salesView } from "../src/server/sales";

const owner = "1a2177d6-5ffd-4665-a321-d08488b70586", merchant = "3c2177d6-5ffd-4665-a321-d08488b70586";

test("the sales table keeps one sale per order, one use per transaction, and is closed to browsers", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
    for (const file of ["202611270001_verified_checkout.sql", "202612140002_sales.sql"]) await db.exec(await readFile(new URL("../../../supabase/migrations/" + file, import.meta.url), "utf8"));
    await db.query("insert into auth.users values ($1)", [owner]);
    await db.query("insert into merchants (id, owner_id, name, slug, recipient) values ($1, $2, 'Tollmark', 'tollmark', $3)", [merchant, owner, "3".repeat(32)]);
    await db.exec("set role service_role");
    const add = (key: string, bill: string) => db.query<{ id: string }>(`insert into sales (merchant_id, idempotency_key, network, currency, fiat_minor, usdc, bill_token, bill_id, expires_at)
      values ($1, $2, 'mainnet', 'NGN', 330000, 2390000, 'token', $3, now() + interval '15 minutes') returning id`, [merchant, key, bill]);
    const pay = (id: string, signature: string) => db.query("update sales set status = 'paid', signature = $2, payer = $3, paid_symbol = 'BONK', paid_amount = 127000.5, paid_at = now() where id = $1", [id, signature, "2".repeat(32)]);
    const a = (await add("tollmark:order-1", "a".repeat(64))).rows[0].id, b = (await add("tollmark:order-2", "b".repeat(64))).rows[0].id;
    await assert.rejects(add("tollmark:order-1", "c".repeat(64)), /unique/);
    await assert.rejects(db.query("update sales set status = 'paid' where id = $1", [a]), /check/, "paid needs a transaction");
    await pay(a, "4".repeat(87));
    await assert.rejects(pay(b, "4".repeat(87)), /unique/, "one transaction pays one sale");
    const { rows } = await db.query("select * from sales order by created_at, idempotency_key");
    const view = salesView(rows as never);
    assert.deepEqual(view.map((sale) => anyTokenSaleSchema.parse(sale).status), ["paid", "open"]);
    assert.equal(view[0].paidAmount, 127000.5);
    for (const role of ["anon", "authenticated"]) { await db.exec("reset role; set role " + role); await assert.rejects(db.query("select * from sales"), /permission denied/); }
  } finally { await db.close(); }
});

test("an unpaid sale is checked until a late payment is impossible", () => {
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  assert.deepEqual([needsCheck({ status: "open", expires_at: at(1000) }), needsCheck({ status: "open", expires_at: at(-60_000) }), needsCheck({ status: "open", expires_at: at(-600_000) }), needsCheck({ status: "paid", expires_at: at(1000) }), needsCheck({ status: "confirming", expires_at: at(-9e6) })], [true, true, false, false, true]);
});
