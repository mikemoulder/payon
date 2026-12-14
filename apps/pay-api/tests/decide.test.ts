import assert from "node:assert/strict";
import test from "node:test";
import { judgePrice, premium, rank, screen, spendableUsd, type Candidate } from "../src/server/decide";

const good: Candidate = { mint: "a", symbol: "BONK", valueUsd: 50, liquidityUsd: 1_250_000, tradesLastHour: 212, honeypot: false, isUsdc: false };

test("a liquid, active token that covers the bill passes", () => assert.equal(screen(good, 10), null));

test("each rule refuses with its own reason", () => {
  assert.equal(screen({ ...good, valueUsd: 9.99 }, 10)?.code, "balance");
  assert.equal(screen({ ...good, valueUsd: 0 }, 10)?.code, "unpriced");
  assert.equal(screen({ ...good, honeypot: true }, 10)?.code, "honeypot");
  assert.equal(screen({ ...good, liquidityUsd: 9_999 }, 10)?.code, "liquidity");
  assert.equal(screen({ ...good, tradesLastHour: 0 }, 10)?.code, "inactive");
});

test("a bigger bill needs a deeper market", () => {
  const thin = { ...good, valueUsd: 5_000, liquidityUsd: 50_000 };
  assert.equal(screen(thin, 400), null);
  assert.equal(screen(thin, 600)?.code, "liquidity");
});

test("USDC needs only a balance", () => {
  const usdc = { ...good, isUsdc: true, liquidityUsd: 0, tradesLastHour: 0 };
  assert.equal(screen(usdc, 10), null);
  assert.equal(screen({ ...usdc, valueUsd: 5 }, 10)?.code, "balance");
});

test("the premium is measured on the most the payment can take", () => {
  assert.ok(Math.abs(premium(5_200_000n, 5, 0.2, 10) - 0.04) < 1e-9);
  assert.equal(judgePrice(0.029), null);
  assert.equal(judgePrice(0.031)?.code, "price");
  assert.equal(judgePrice(Number.POSITIVE_INFINITY)?.code, "unpriced");
  assert.equal(judgePrice(premium(1n, 0, 0, 0))?.code, "unpriced");
});

test("spendable counts only what the market can absorb", () => {
  assert.equal(spendableUsd({ valueUsd: 50, liquidityUsd: 1_000_000, isUsdc: false }), 50);
  assert.equal(spendableUsd({ valueUsd: 5_000, liquidityUsd: 100_000, isUsdc: false }), 1_000);
  assert.equal(spendableUsd({ valueUsd: 5_000, liquidityUsd: 900, isUsdc: false }), 0);
});

test("the cheapest option comes first, with a stable order on ties", () => {
  assert.deepEqual(rank([{ mint: "c", cost: 0.01 }, { mint: "b", cost: 0 }, { mint: "a", cost: 0.01 }]).map((o) => o.mint), ["b", "a", "c"]);
});
