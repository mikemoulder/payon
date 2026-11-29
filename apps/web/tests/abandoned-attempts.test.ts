import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const owner = "1a2177d6-5ffd-4665-a321-d08488b70586";
const buyer = "2b2177d6-5ffd-4665-a321-d08488b70586";
const merchant = "3c2177d6-5ffd-4665-a321-d08488b70586";
const payer = "2".repeat(32);
const payee = "3".repeat(32);

test("an unpaid Pollar attempt is released only after its checkout expired, and frees the payer's next checkout", async () => {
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
    for (const file of ["202611270001_verified_checkout.sql", "202611270002_solana_pay_reference.sql", "202611290005_release_abandoned_attempts.sql"]) {
      await db.exec(await readFile(new URL("../../../supabase/migrations/" + file, import.meta.url), "utf8"));
    }
    await db.query("insert into auth.users values ($1), ($2)", [owner, buyer]);
    await db.query("insert into merchants (id, owner_id, name, slug, recipient) values ($1, $2, 'Tollmark', 'tollmark', $3)", [merchant, owner, payee]);
    const create = async (key: string, amount = 7_200_000) =>
      (await db.query<{ id: string }>("select id from create_checkout($1, 'online', $2, null, $3)", [merchant, amount, key])).rows[0].id;
    const reserve = async (id: string) =>
      (await db.query<{ id: string }>("select id from reserve_checkout($1, $2, $3, 100)", [id, buyer, payer])).rows[0].id;
    const abandon = (attempt: string) => db.query<{ status: string }>("select status from abandon_checkout_attempt($1)", [attempt]);
    const expire = (payment: string, ago: string) => db.query(`update payments set expires_at = now() - interval '${ago}' where id = $1`, [payment]);
    const statusOf = async (attempt: string) => (await db.query<{ status: string }>("select status from payment_attempts where id = $1", [attempt])).rows[0].status;

    // The buyer closed Pollar's confirmation: the attempt is reserved and nothing was sent.
    const first = await create("order-first-01");
    const stale = await reserve(first);
    await assert.rejects(reserve(await create("order-second-1")), /attempts_unresolved_tuple/);

    // Not while the checkout is live, nor within two minutes of its expiry.
    await assert.rejects(abandon(stale), /attempt_not_abandonable/);
    await expire(first, "1 minute");
    await assert.rejects(abandon(stale), /attempt_not_abandonable/);

    await expire(first, "3 minutes");
    assert.equal((await abandon(stale)).rows[0].status, "open");
    assert.equal(await statusOf(stale), "abandoned");
    // The expired checkout stays closed, and a transfer arriving now cannot settle it.
    await assert.rejects(reserve(first), /payment_unavailable/);
    const late = await db.query<{ status: string }>("select status from confirm_checkout($1, $2, 101, $3)", [stale, "4".repeat(87), Math.trunc(Date.now() / 1000)]);
    assert.equal(late.rows[0].status, "open");
    assert.equal((await db.query("select signature from verified_transfers")).rows.length, 0);
    // Releasing twice is harmless.
    assert.equal((await abandon(stale)).rows[0].status, "open");

    // The same buyer can now pay the same store the same amount.
    const second = await create("order-second-2");
    const fresh = await reserve(second);
    assert.equal(await statusOf(fresh), "reserved");

    // A wallet that reported a signature is kept for verification, never released.
    const reported = await create("order-report-1", 8_400_000);
    const withSignature = await reserve(reported);
    await db.query("update payment_attempts set observed_signature = $1 where id = $2", ["5".repeat(87), withSignature]);
    await expire(reported, "10 minutes");
    await assert.rejects(abandon(withSignature), /attempt_not_abandonable/);

    // A settled attempt is left as it is.
    const paidCheckout = await create("order-paid-001", 9_800_000);
    const paidAttempt = await reserve(paidCheckout);
    await db.query("select confirm_checkout($1, $2, 101, $3)", [paidAttempt, "6".repeat(87), Math.trunc(Date.now() / 1000)]);
    await expire(paidCheckout, "10 minutes");
    assert.equal((await abandon(paidAttempt)).rows[0].status, "paid");
    assert.equal(await statusOf(paidAttempt), "verified");

    // Solana Pay attempts are found by reference, not payer history, and are never released here.
    const qr = await create("order-qr-00001", 1_000_000);
    const reference = (await db.query<{ id: string }>("select id from reserve_reference_checkout($1, $2, 100)", [qr, "7".repeat(43)])).rows[0].id;
    await expire(qr, "10 minutes");
    await assert.rejects(abandon(reference), /attempt_not_abandonable/);

    // Only the service role may release attempts.
    await db.exec("set role authenticated");
    await assert.rejects(abandon(fresh), /permission denied/);
  } finally { await db.close(); }
});
