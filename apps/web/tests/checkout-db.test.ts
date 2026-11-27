import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const owner = "1a2177d6-5ffd-4665-a321-d08488b70586";
const outsider = "2b2177d6-5ffd-4665-a321-d08488b70586";
const merchant = "3c2177d6-5ffd-4665-a321-d08488b70586";
const payer = "2".repeat(32);
const payee = "3".repeat(32);
const signature = "4".repeat(87);

test("migration enforces idempotency, pending reservations, atomic finality, replay and owner isolation", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon, service_role;
    `);
    for (const file of ["202611270001_verified_checkout.sql", "202611270002_solana_pay_reference.sql"]) {
      await db.exec(await readFile(new URL("../../../supabase/migrations/" + file, import.meta.url), "utf8"));
    }
    await db.query("insert into auth.users values ($1), ($2)", [owner, outsider]);
    await db.query("insert into merchants (id, owner_id, name, slug, recipient) values ($1, $2, 'Field Supply', 'field-supply', $3)", [merchant, owner, payee]);
    const create = async (key: string, amount = 1_500_000, channel = "counter") => {
      const result = await db.query<{ id: string }>("select id from create_checkout($1, $2, $3, null, $4)", [merchant, channel, amount, key]);
      return result.rows[0].id;
    };
    const reserve = async (id: string) => {
      const result = await db.query<{ id: string }>("select id from reserve_checkout($1, $2, $3, 100)", [id, outsider, payer]);
      return result.rows[0].id;
    };
    const confirm = (attempt: string, txSignature: string, slot = 101, blockTime = Math.trunc(Date.now() / 1000)) =>
      db.query<{ status: string }>("select status from confirm_checkout($1, $2, $3, $4)", [attempt, txSignature, slot, blockTime]);

    const counter = await create("counter-0001");
    assert.equal(await create("counter-0001"), counter);
    await assert.rejects(create("counter-0001", 1_122_000), /idempotency_conflict/);
    const online = await create("online-00001", 1_500_000, "online");
    const attempt = await reserve(counter);
    await assert.rejects(reserve(counter), /payment_unavailable/);
    await assert.rejects(reserve(online), /attempts_unresolved_tuple/);
    await assert.rejects(confirm(attempt, signature, 100), /transaction_predates_attempt/);
    const results = await Promise.all([confirm(attempt, signature), confirm(attempt, signature)]);
    assert.deepEqual(results.map((result) => result.rows[0].status), ["paid", "paid"]);
    assert.equal((await db.query("select signature from verified_transfers")).rows.length, 1);

    const nextAttempt = await reserve(online);
    await assert.rejects(confirm(nextAttempt, signature), /verified_transfers_pkey/);
    const late = await confirm(nextAttempt, "5".repeat(87), 102, Math.trunc(Date.now() / 1000) + 3600);
    assert.equal(late.rows[0].status, "review");
    assert.equal((await db.query("select signature from verified_transfers")).rows.length, 1);

    const challenge = await db.query<{ id: string }>("insert into wallet_challenges(merchant_id,address,message) values ($1,$2,'test') returning id", [merchant, payer]);
    await db.query("select complete_wallet_link($1,$2)", [merchant, challenge.rows[0].id]);
    await assert.rejects(db.query("select complete_wallet_link($1,$2)", [merchant, challenge.rows[0].id]), /challenge_unavailable/);

    const createPublic = (key: string) => db.query<{ id: string }>(
      "select id from create_public_checkout('field-supply',1000000,$1)", [key],
    );
    const reusable = await createPublic("public:00000000");
    for (let index = 1; index < 20; index++) await createPublic("public:" + String(index).padStart(8, "0"));
    await assert.rejects(createPublic("public:00000020"), /public_rate_limit/);
    assert.equal((await createPublic("public:00000000")).rows[0].id, reusable.rows[0].id);

    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [outsider]);
    assert.equal((await db.query("select id from payments")).rows.length, 0);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner]);
    assert.equal((await db.query("select id from payments")).rows.length, 22);
    await assert.rejects(db.query("select confirm_checkout($1,$2,103,100000)", [nextAttempt, signature]), /permission denied/);
  } finally { await db.close(); }
});
