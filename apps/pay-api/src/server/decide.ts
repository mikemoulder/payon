/**
 * Which token should this customer spend on this bill? A pure function over CoinGecko's data and
 * Jupiter's exact cost, so every answer can be explained and tested.
 */
export const rules = {
  /** A token's pools must hold at least this much SOL, USDC and USDT to sell into. */
  minLiquidityUsd: 10_000,
  /** ...and at least this many times the bill, so the payment is under 1% of it. */
  liquidityPerBill: 100,
  /** The most the swap may cost, over the bill, at CoinGecko's price. */
  maxPremium: 0.03,
  /** ...and the most it may appear to save. A bigger "saving" means CoinGecko's price is wrong, not that the token is cheap. */
  maxDiscount: 0.03,
  /** The most a token's price may have swung, high to low, in the last hour of CoinGecko's candles. */
  maxHourSwing: 0.1,
};

export type Candidate = {
  mint: string;
  symbol: string;
  valueUsd: number;
  liquidityUsd: number;
  tradesLastHour: number;
  honeypot: boolean;
  isUsdc: boolean;
  /** High over low of the last hour's 5-minute candles, minus one; null when CoinGecko has none. */
  swingLastHour?: number | null;
};

export type Rejection = "balance" | "liquidity" | "inactive" | "volatile" | "honeypot" | "route" | "price" | "unpriced" | "unchecked";

export const usd = (value: number) => value >= 1000 ? "$" + Math.round(value).toLocaleString("en-US") : "$" + value.toFixed(2);

/** The checks that need no quote. Returns why the token is refused, or null when it may be quoted. */
export function screen(token: Candidate, billUsd: number): { code: Rejection; reason: string } | null {
  if (token.isUsdc) return token.valueUsd < billUsd ? { code: "balance", reason: `You have ${usd(token.valueUsd)} of it, less than this bill.` } : null;
  if (!(token.valueUsd > 0)) return { code: "unpriced", reason: "CoinGecko has no market price for it." };
  if (token.valueUsd < billUsd) return { code: "balance", reason: `You have ${usd(token.valueUsd)} of it, less than this bill.` };
  if (token.honeypot) return { code: "honeypot", reason: "It is flagged as a token that cannot be sold." };
  const needed = Math.max(rules.minLiquidityUsd, rules.liquidityPerBill * billUsd);
  if (token.liquidityUsd < needed) return { code: "liquidity", reason: `Its pools hold only ${usd(token.liquidityUsd)} of real money. This bill needs ${usd(needed)} to swap at a fair price.` };
  if (token.tradesLastHour === 0) return { code: "inactive", reason: "Nobody traded it in the last hour, so its price may be out of date." };
  if (token.swingLastHour != null && token.swingLastHour > rules.maxHourSwing) return { code: "volatile", reason: `Its price swung ${(token.swingLastHour * 100).toFixed(1)}% in the last hour, so the quote could change before the payment lands. PayOn allows ${rules.maxHourSwing * 100}%.` };
  return null;
}

/** The share paid over the bill when the most the payment can take is valued at CoinGecko's price. */
export function premium(maxInputUnits: bigint, decimals: number, priceUsd: number, billUsd: number) {
  return (Number(maxInputUnits) / 10 ** decimals) * priceUsd / billUsd - 1;
}

export function judgePrice(cost: number): { code: Rejection; reason: string } | null {
  if (!Number.isFinite(cost)) return { code: "unpriced", reason: "CoinGecko has no market price for it." };
  if (cost < -rules.maxDiscount) return { code: "price", reason: `CoinGecko and the exchange disagree on its price by ${(-cost * 100).toFixed(1)}%, so PayOn cannot tell what it costs you.` };
  return cost > rules.maxPremium ? { code: "price", reason: `The swap could cost ${(cost * 100).toFixed(1)}% more than CoinGecko's price. PayOn allows ${rules.maxPremium * 100}%.` } : null;
}

/** What a holding can really buy in one payment: never more than 1% of the real money in the token's pools. */
export function spendableUsd(holding: { valueUsd: number; liquidityUsd: number; isUsdc: boolean }) {
  if (holding.isUsdc) return holding.valueUsd;
  if (holding.liquidityUsd < rules.minLiquidityUsd) return 0;
  return Math.min(holding.valueUsd, holding.liquidityUsd / rules.liquidityPerBill);
}

export function rank<T extends { cost: number; mint: string }>(options: T[]): T[] {
  return [...options].sort((a, b) => a.cost - b.cost || a.mint.localeCompare(b.mint));
}
