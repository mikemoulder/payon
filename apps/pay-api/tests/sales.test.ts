import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { Keypair } from "@solana/web3.js";
import { billId, decodeBill, encodeBill, newBill } from "../src/server/bill";
import { merchantFor, openSale, readSale, recordPayment, shopLabel, useSalesBook, type Merchant, type Payment, type Sale, type SalesBook } from "../src/server/sales";
import { SOL } from "../src/server/tokens";

const secret = "sales-test-secret", wallet = Keypair.generate().publicKey.toBase58(), key = "store_" + "a".repeat(43);
const tollmark: Merchant = { id: "m1", name: "Tollmark", recipient: wallet };
function memory() {
  const rows: (Sale & Partial<Omit<Payment, "status" | "signature">>)[] = [];
  const book: SalesBook = {
    merchantByKeyHash: async (hash) => (hash === createHash("sha256").update(key).digest("hex") ? tollmark : null),
    byKey: async (m, k) => rows.find((r) => r.merchant_id === m && r.idempotency_key === k) ?? null,
    byId: async (m, id) => rows.find((r) => r.merchant_id === m && r.id === id) ?? null,
    insert: async (sale) => { if (rows.some((r) => r.merchant_id === sale.merchant_id && r.idempotency_key === sale.idempotency_key)) return null; const row: Sale = { ...sale, id: "00000000-0000-4000-8000-00000000000" + rows.length, status: "open", signature: null }; rows.push(row); return row; },
    rebill: async (id, old, next) => { const row = rows.find((r) => r.id === id && r.bill_id === old && r.status === "open"); return row ? Object.assign(row, next) : null; },
    settle: async (bill, payment) => { const row = rows.find((r) => r.bill_id === bill && r.status !== "paid"); if (row) Object.assign(row, payment); },
  };
  useSalesBook(book);
  return rows;
}
let made: { recipient: string; label: string }[] = [];
const makeBill = (lifetime: number) => async (input: { network: "mainnet" | "devnet"; currency: "NGN" | "GBP" | "USD" | "EUR" | "CAD" | "AUD" | "MYR" | "PHP"; amount: string; recipient: string; label: string }) => {
  made.push(input);
  const fiatMinor = BigInt(Math.round(Number(input.amount) * 100)), expiresAt = Math.floor((Date.now() + lifetime) / 1000) * 1000;
  const token = encodeBill(newBill({ network: input.network, currency: input.currency, fiatMinor, usdc: 2_390_000n, recipient: input.recipient, expiresAt, label: input.label }), secret);
  return { token, bill: { usdc: "2390000", fiatMinor: fiatMinor.toString(), expiresAt } };
};
const order = { network: "mainnet" as const, currency: "NGN" as const, amount: "3300.00", orderReference: "Field jacket", idempotencyKey: "tollmark:order-1" };
const unpaid = async () => false;

test("a store key opens sales only for its own merchant, and pays that merchant's wallet", async () => {
  memory(); made = [];
  const ask = (value?: string) => merchantFor(new Request("https://x.test", { headers: value ? { "x-store-key": value } : {} }));
  assert.equal((await ask(key)).id, "m1");
  await assert.rejects(ask("store_" + "b".repeat(43)), /store key/);
  await assert.rejects(ask(), /store key/);
  const sale = await openSale(tollmark, order, makeBill(900_000), unpaid);
  assert.deepEqual([made[0].recipient, made[0].label], [wallet, "Tollmark"]);
  assert.equal((await readSale(tollmark, sale.id)).id, sale.id);
  await assert.rejects(readSale({ ...tollmark, id: "m2" }, sale.id), /does not exist/);
});

test("one order is one sale and one bill, however often it is asked for", async () => {
  const rows = memory();
  const [a, b] = await Promise.all([openSale(tollmark, order, makeBill(900_000), unpaid), openSale(tollmark, order, makeBill(900_000), unpaid)]);
  assert.equal(rows.length, 1);
  assert.equal(a.bill_token, b.bill_token);
  await assert.rejects(openSale(tollmark, { ...order, amount: "1.00" }, makeBill(900_000), unpaid), /different sale/);
});

test("a fresh bill is issued only when the old one can no longer be paid", async () => {
  const rows = memory();
  const first = { ...(await openSale(tollmark, order, makeBill(-1000), unpaid).catch((e: Error) => e)) };
  assert.match(String((first as { code?: string }).code), /wait/, "just expired: a late payment may still land");
  rows[0].expires_at = new Date(Date.now() - 200_000).toISOString();
  const old = rows[0].bill_token;
  assert.equal((await openSale(tollmark, order, makeBill(900_000), async () => true)).bill_token, old, "already paid: never billed again");
  const next = await openSale(tollmark, order, makeBill(900_000), unpaid);
  assert.notEqual(next.bill_token, old);
  assert.equal(rows.length, 1);
});

test("a payment on chain settles the sale it belongs to, once", async () => {
  const rows = memory();
  const sale = await openSale(tollmark, order, makeBill(900_000), unpaid), bill = decodeBill(sale.bill_token, secret);
  const receipt = { signature: "5".repeat(87), payer: wallet, paidWith: { mint: SOL, amount: "29000000", decimals: 9 }, usdc: "2390000", feeLamports: 5000, at: 1_797_260_000_000, slot: 1, final: false };
  await recordPayment(sale.bill_token, bill, receipt);
  assert.equal(rows[0].status, "confirming");
  await recordPayment(sale.bill_token, bill, { ...receipt, final: true });
  assert.deepEqual([rows[0].status, rows[0].paid_symbol, rows[0].paid_amount, rows[0].bill_id], ["paid", "SOL", 0.029, billId(sale.bill_token)]);
  await recordPayment(sale.bill_token, bill, { ...receipt, signature: "6".repeat(87) });
  assert.equal(rows[0].signature, "5".repeat(87));
  useSalesBook(null);
  await recordPayment(sale.bill_token, bill, receipt);
});

test("a long shop name still fits on a bill", () => {
  assert.equal(shopLabel("Tollmark"), "Tollmark");
  assert.ok(Buffer.byteLength(shopLabel("Àṣẹ Ìtàjà Aṣọ Títóbi Jùlọ ní Ìlú Èkó Nàìjíríà")) <= 40);
});
