import assert from "node:assert/strict";
import test from "node:test";
import { currencyFor, localPrice, money } from "../src/lib/money";
import { catalog, facets, find, readQuery } from "../src/server/catalog";
import { priceLines, seal, unseal } from "../src/server/orders";

process.env.STORE_SECRET = "test-secret";

test("a visitor's country picks the currency, and everywhere else sees dollars", () => {
  assert.deepEqual(["NG", "GB", "DE", "CA", "AU", "MY", "PH", "US", "BR", null].map(currencyFor), ["NGN", "GBP", "EUR", "CAD", "AUD", "MYR", "PHP", "USD", "USD", "USD"]);
});

test("local prices are rounded the way shops price", () => {
  assert.equal(money(localPrice(48, "NGN", 1380.6), "NGN"), "₦650");
  assert.equal(money(localPrice(48, "GBP", 0.75), "GBP"), "£0.36");
  assert.equal(money(localPrice(1, "NGN", 1380), "NGN"), "₦50", "never free");
  assert.equal(money(1234_56, "USD"), "$1,234.56");
});

test("the range is a clothing store: 50 pieces, every one buyable, in every department", () => {
  assert.equal(catalog.length, 50);
  assert.ok(catalog.every((p) => p.sizes.some((s) => s.stock) && p.images.length && p.usdCents >= 20 && p.usdCents === Math.round(p.listCents / 100)));
  assert.equal(new Set(catalog.map((p) => p.category)).size, 9);
});

test("filters combine, and a size means a size in stock", () => {
  const query = readQuery({ for: "women", cat: "shoes", size: "8" });
  assert.ok(find(query).length > 0);
  assert.ok(find(query).every((p) => p.people.includes("women") && p.category === "shoes" && p.sizes.some((s) => s.size === "8" && s.stock)));
  assert.deepEqual(readQuery({ for: "cats", cat: "x", sort: "y" }), { people: undefined, category: undefined, size: undefined, brand: undefined, sort: undefined, q: undefined });
  assert.deepEqual(facets({ category: "tees" }).sizes.slice(0, 3), ["XS", "S", "M"]);
  assert.deepEqual(facets({}).sizes, ["XS", "S", "M", "L", "XL", "XXL"], "no shoe sizes beside shirt sizes");
  assert.ok(facets({ category: "shoes" }).sizes.includes("10.5"));
});

test("the server prices the cart and refuses what it does not sell", () => {
  const p = catalog[0], size = p.sizes.find((s) => s.stock)!.size;
  assert.equal(priceLines([{ id: p.id, size, qty: 3 }], "USD", 1)[0].total, p.usdCents * 3);
  assert.throws(() => priceLines([{ id: "nope", size, qty: 1 }], "USD", 1));
  const soldOut = catalog.find((x) => x.sizes.some((s) => !s.stock))!;
  assert.throws(() => priceLines([{ id: soldOut.id, size: soldOut.sizes.find((s) => !s.stock)!.size, qty: 1 }], "USD", 1));
});

test("an order link cannot be edited", () => {
  const order = { number: "7de33c66-5861-4581-8669-385a4c7c4a86", lines: [{ id: catalog[0].id, size: "M", qty: 1 }], currency: "NGN" as const, total: 70000, network: "devnet" as const, sale: "0de33c66-5861-4581-8669-385a4c7c4a86" };
  const link = seal(order);
  assert.deepEqual(unseal(link), order);
  const cheaper = Buffer.from(JSON.stringify({ ...order, total: 1 })).toString("base64url") + "." + link.split(".")[1];
  assert.equal(unseal(cheaper), null);
  assert.equal(unseal("nonsense"), null);
});
