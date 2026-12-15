import assert from "node:assert/strict";
import test from "node:test";
import { hourSwing, poolDepth } from "../src/server/coingecko";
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
  assert.equal(judgePrice(-0.029), null);
  assert.equal(judgePrice(-0.4)?.code, "price", "a token that looks 40% cheaper has a wrong price");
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

const SOL = "So11111111111111111111111111111111111111112", USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
test("liquidity counts the real money in a pool, not what a token claims it is worth", () => {
  const fake = { base: "fakeMonero", quote: SOL, baseUsd: 1_697_425_761, quoteUsd: 128_081, trades: 8 };
  assert.deepEqual(poolDepth("fakeMonero", [fake]), { cashUsd: 128_081, tradesLastHour: 8 });
  assert.deepEqual(poolDepth(SOL, [fake, { base: SOL, quote: USDC, baseUsd: 11_571_673, quoteUsd: 2_797_191, trades: 3894 }]), { cashUsd: 2_797_191, tradesLastHour: 3894 });
  assert.deepEqual(poolDepth("a", [{ base: "a", quote: "b", baseUsd: 9e9, quoteUsd: 9e9, trades: 500 }]), { cashUsd: 0, tradesLastHour: 0 }, "two unknown tokens prove nothing");
  assert.equal(poolDepth("a", [{ base: USDC, quote: "a", baseUsd: 500, quoteUsd: 4, trades: 1 }]).cashUsd, 500, "either side can be the money");
});

test("a token whose price swung too far in the last hour is refused, with the swing in the reason", () => {
  assert.equal(screen({ ...good, swingLastHour: 0.04 }, 10), null);
  assert.equal(screen({ ...good, swingLastHour: null }, 10), null);
  const refused = screen({ ...good, swingLastHour: 0.183 }, 10);
  assert.equal(refused?.code, "volatile");
  assert.match(refused!.reason, /18\.3%/);
});

test("the hour's swing is the highest high over the lowest low of the candles", () => {
  // [time, open, high, low, close, volume]
  const candles = [[1, 1.0, 1.02, 0.99, 1.01, 5], [2, 1.01, 1.1, 1.0, 1.08, 9], [3, 1.08, 1.09, 1.05, 1.06, 3]];
  assert.ok(Math.abs(hourSwing(candles)! - (1.1 / 0.99 - 1)) < 1e-12);
  assert.equal(hourSwing([]), null);
});
