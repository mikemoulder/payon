import { z } from "zod";
import { currencyCodes, type Currency } from "./currencies";
import { env } from "./env";
import { NATIVE, SOL, USDC, USDT } from "./tokens";

const base = "https://pro-api.coingecko.com/api/v3";

type CacheEntry = { at: number; value: Promise<unknown> };
const cache = new Map<string, CacheEntry>();

async function get(path: string, ttlMs: number, timeoutMs = 8000): Promise<unknown> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = (async () => {
    const response = await fetch(base + path, { headers: { "x-cg-pro-api-key": env.coingeckoKey(), accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    if (!response.ok) throw new Error(`CoinGecko answered ${response.status}`);
    return response.json() as Promise<unknown>;
  })();
  if (cache.size > 500) cache.clear();
  cache.set(path, { at: Date.now(), value });
  value.catch(() => cache.delete(path));
  return value;
}

export type Rates = { perUsdc: Record<Currency, number>; updatedAt: number };

/** How much of each currency one USDC is worth. GET /simple/price */
export async function rates(): Promise<Rates> {
  const raw = await get(`/simple/price?ids=usd-coin&vs_currencies=${currencyCodes.join(",").toLowerCase()}&include_last_updated_at=true&precision=full`, 20_000);
  const row = z.object({ "usd-coin": z.record(z.string(), z.number()) }).parse(raw)["usd-coin"];
  const perUsdc = Object.fromEntries(currencyCodes.map((code) => {
    const rate = row[code.toLowerCase()];
    if (!rate) throw new Error(`CoinGecko returned no ${code} rate`);
    return [code, rate];
  })) as Record<Currency, number>;
  return { perUsdc, updatedAt: row.last_updated_at * 1000 };
}

const numeric = z.union([z.string(), z.number()]).nullish().transform((v) => (v === null || v === undefined ? null : Number(v)));

export type Holding = { mint: string; symbol: string; name: string; decimals: number; raw: bigint; priceUsd: number; valueUsd: number; };

/**
 * What the wallet holds, most valuable first. GET /onchain/wallets/{address}/balances
 * It takes 6 to 13 seconds for a wallet CoinGecko has not seen lately, so it is used only for wallets with
 * too many tokens to price one by one; every other wallet is read from the chain and priced by markets().
 */
export async function holdings(wallet: string): Promise<Holding[]> {
  const raw = await get(`/onchain/wallets/${wallet}/balances?networks=solana&per_page=100&sort=value_usd_desc`, 60_000, 20_000);
  const rows = z.object({ data: z.object({ attributes: z.object({ balances: z.array(z.object({
    address: z.string(), symbol: z.string().nullish(), name: z.string().nullish(), decimals: z.number().nullish(), balance_raw: z.string(),
    price_usd: numeric, value_usd: numeric,
  })) }) }) }).parse(raw).data.attributes.balances;
  return rows.flatMap((row) => {
    if (row.decimals === null || row.decimals === undefined || !/^\d+$/.test(row.balance_raw)) return [];
    return [{
      mint: row.address === NATIVE ? SOL : row.address, symbol: row.symbol?.trim() || "Unknown", name: row.name?.trim() || "Unknown token",
      decimals: row.decimals, raw: BigInt(row.balance_raw), priceUsd: row.price_usd ?? 0, valueUsd: row.value_usd ?? 0,
    }];
  });
}

export type Market = { priceUsd: number; image: string | null; symbol: string; name: string };

/** Live price, name and image of each token. GET /onchain/networks/solana/tokens/multi/{addresses}, 30 at a time */
export async function markets(mints: string[]): Promise<Map<string, Market>> {
  const sorted = [...mints].sort(), chunks: string[][] = [];
  for (let i = 0; i < sorted.length; i += 30) chunks.push(sorted.slice(i, i + 30));
  const pages = await Promise.all(chunks.map(async (chunk) => z.object({ data: z.array(z.object({
    attributes: z.object({ address: z.string(), symbol: z.string().nullish(), name: z.string().nullish(), image_url: z.string().nullish(), price_usd: numeric }),
  })) }).parse(await get(`/onchain/networks/solana/tokens/multi/${chunk.join(",")}`, 10_000)).data));
  return new Map(pages.flat().map(({ attributes: a }) => [a.address, {
    priceUsd: a.price_usd ?? 0, image: a.image_url?.startsWith("https://") ? a.image_url : null, symbol: a.symbol?.trim() || "Unknown", name: a.name?.trim() || "Unknown token",
  }]));
}

export type Depth = { cashUsd: number; tradesLastHour: number; topPool?: string };
export type PoolSides = { base: string; quote: string; baseUsd: number; quoteUsd: number; trades: number };

/**
 * The real money a token can be sold into: the SOL, USDC and USDT sitting in its pools.
 * A pool's headline reserve also counts the token itself at its own price, which anyone can inflate: a fake
 * "MONERO / SOL" pool reports $1.7 billion and holds $128,000 of SOL. SOL counts only the dollars beside it.
 */
export function poolDepth(mint: string, pools: PoolSides[]): Depth {
  const dollars = [USDC.mainnet, USDT], cash = mint === SOL ? dollars : [SOL, ...dollars];
  let cashUsd = 0, tradesLastHour = 0;
  for (const pool of pools) {
    const other = pool.base === mint ? { mint: pool.quote, usd: pool.quoteUsd } : pool.quote === mint ? { mint: pool.base, usd: pool.baseUsd } : null;
    if (!other || !cash.includes(other.mint) || !(other.usd > 0)) continue;
    cashUsd += other.usd;
    tradesLastHour += pool.trades;
  }
  return { cashUsd, tradesLastHour };
}

/** GET /onchain/networks/solana/tokens/{address}/pools, then /pools/multi/{addresses}?include_composition=true for each side of them */
export async function depth(mint: string): Promise<Depth> {
  const found = z.object({ data: z.array(z.object({ attributes: z.object({ address: z.string() }) })) })
    .parse(await get(`/onchain/networks/solana/tokens/${mint}/pools?sort=h24_volume_usd_liquidity_desc`, 60_000)).data.map((pool) => pool.attributes.address);
  if (!found.length) return { cashUsd: 0, tradesLastHour: 0 };
  const topPool = found[0];
  const token = z.object({ data: z.object({ id: z.string() }) });
  const pools = z.object({ data: z.array(z.object({
    attributes: z.object({ base_token_liquidity_usd: numeric, quote_token_liquidity_usd: numeric, transactions: z.object({ h1: z.object({ buys: z.number(), sells: z.number() }) }).partial().nullish() }),
    relationships: z.object({ base_token: token, quote_token: token }),
  })) }).parse(await get(`/onchain/networks/solana/pools/multi/${found.join(",")}?include_composition=true`, 60_000)).data;
  const address = (id: string) => id.replace(/^solana_/, "");
  return { ...poolDepth(mint, pools.map(({ attributes: a, relationships: r }) => ({
    base: address(r.base_token.data.id), quote: address(r.quote_token.data.id), baseUsd: a.base_token_liquidity_usd ?? 0, quoteUsd: a.quote_token_liquidity_usd ?? 0,
    trades: a.transactions?.h1 ? a.transactions.h1.buys + a.transactions.h1.sells : 0,
  }))), topPool };
}

/** How far a price ranged in a run of candles: the highest high over the lowest low, minus one. Candles are [time, open, high, low, close, volume]. */
export function hourSwing(candles: number[][]): number | null {
  const highs = candles.map((c) => c[2]).filter((v) => v > 0), lows = candles.map((c) => c[3]).filter((v) => v > 0);
  if (!highs.length || !lows.length) return null;
  return Math.max(...highs) / Math.min(...lows) - 1;
}

/** The token's price swing over the last hour in its busiest pool. GET /onchain/networks/solana/pools/{address}/ohlcv/minute?aggregate=5&limit=12 */
export async function swing(pool: string, mint: string): Promise<number | null> {
  const raw = await get(`/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=5&limit=12&currency=usd&token=${mint}`, 60_000);
  return hourSwing(z.object({ data: z.object({ attributes: z.object({ ohlcv_list: z.array(z.array(z.number())) }) }) }).parse(raw).data.attributes.ohlcv_list);
}

/** Each token's 24-hour price change, in percent. GET /simple/token_price/solana?include_24hr_change=true, 30 at a time */
export async function change24h(mints: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let i = 0; i < mints.length; i += 30) {
    const chunk = mints.slice(i, i + 30);
    const raw = await get(`/simple/token_price/solana?contract_addresses=${chunk.join(",")}&vs_currencies=usd&include_24hr_change=true`, 60_000);
    for (const [mint, row] of Object.entries(z.record(z.string(), z.object({ usd_24h_change: z.number().nullish() })).parse(raw))) {
      if (row.usd_24h_change != null) out.set(mint, row.usd_24h_change);
    }
  }
  return out;
}

export type Safety = { score: number | null; honeypot: boolean };

/** GeckoTerminal trust score and honeypot flag. GET /onchain/networks/solana/tokens/{address}/info */
export async function safety(mint: string): Promise<Safety> {
  const raw = await get(`/onchain/networks/solana/tokens/${mint}/info`, 300_000);
  const a = z.object({ data: z.object({ attributes: z.object({ gt_score: numeric, is_honeypot: z.union([z.boolean(), z.string()]).nullish() }) }) }).parse(raw).data.attributes;
  return { score: a.gt_score, honeypot: a.is_honeypot === true || a.is_honeypot === "yes" || a.is_honeypot === "true" };
}
