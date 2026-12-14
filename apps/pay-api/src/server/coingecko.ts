import { z } from "zod";
import { currencyCodes, type Currency } from "./currencies";
import { env } from "./env";
import { NATIVE, SOL } from "./tokens";

const base = "https://pro-api.coingecko.com/api/v3";

type CacheEntry = { at: number; value: Promise<unknown> };
const cache = new Map<string, CacheEntry>();

async function get(path: string, ttlMs: number): Promise<unknown> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = (async () => {
    const response = await fetch(base + path, { headers: { "x-cg-pro-api-key": env.coingeckoKey(), accept: "application/json" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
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

export type Holding = { mint: string; symbol: string; name: string; decimals: number; raw: bigint; priceUsd: number; valueUsd: number; liquidityUsd: number; change24h: number | null };

/** What the wallet holds, with value and liquidity per token. GET /onchain/wallets/{address}/balances */
export async function holdings(wallet: string): Promise<Holding[]> {
  const raw = await get(`/onchain/wallets/${wallet}/balances?networks=solana&per_page=100&sort=value_usd_desc`, 8_000);
  const rows = z.object({ data: z.object({ attributes: z.object({ balances: z.array(z.object({
    address: z.string(), symbol: z.string().nullish(), name: z.string().nullish(), decimals: z.number().nullish(), balance_raw: z.string(),
    price_usd: numeric, value_usd: numeric, total_reserve_in_usd: numeric, h24_price_change_percentage: numeric,
  })) }) }) }).parse(raw).data.attributes.balances;
  return rows.flatMap((row) => {
    if (row.decimals === null || row.decimals === undefined || !/^\d+$/.test(row.balance_raw)) return [];
    return [{
      mint: row.address === NATIVE ? SOL : row.address, symbol: row.symbol?.trim() || "Unknown", name: row.name?.trim() || "Unknown token",
      decimals: row.decimals, raw: BigInt(row.balance_raw), priceUsd: row.price_usd ?? 0, valueUsd: row.value_usd ?? 0,
      liquidityUsd: row.total_reserve_in_usd ?? 0, change24h: row.h24_price_change_percentage,
    }];
  });
}

export type Market = { priceUsd: number; liquidityUsd: number; tradesLastHour: number; image: string | null; symbol: string; name: string; decimals: number };

/** Live price, liquidity and last hour's trades in each token's top pool. GET /onchain/networks/solana/tokens/multi/{addresses} */
export async function markets(mints: string[]): Promise<Map<string, Market>> {
  if (!mints.length) return new Map();
  const raw = await get(`/onchain/networks/solana/tokens/multi/${[...mints].sort().join(",")}?include=top_pools`, 10_000);
  const parsed = z.object({
    data: z.array(z.object({
      attributes: z.object({ address: z.string(), symbol: z.string().nullish(), name: z.string().nullish(), decimals: z.number().nullish(), image_url: z.string().nullish(), price_usd: numeric, total_reserve_in_usd: numeric }),
      relationships: z.object({ top_pools: z.object({ data: z.array(z.object({ id: z.string() })) }) }).partial().optional(),
    })),
    included: z.array(z.object({ id: z.string(), attributes: z.object({ transactions: z.object({ h1: z.object({ buys: z.number(), sells: z.number() }) }).partial().optional() }) })).optional(),
  }).parse(raw);
  const pools = new Map((parsed.included ?? []).map((pool) => [pool.id, pool.attributes.transactions?.h1]));
  return new Map(parsed.data.map(({ attributes: a, relationships }) => {
    const trades = (relationships?.top_pools?.data ?? []).reduce((sum, { id }) => { const h1 = pools.get(id); return sum + (h1 ? h1.buys + h1.sells : 0); }, 0);
    return [a.address, { priceUsd: a.price_usd ?? 0, liquidityUsd: a.total_reserve_in_usd ?? 0, tradesLastHour: trades,
      image: a.image_url && a.image_url.startsWith("https://") ? a.image_url : null, symbol: a.symbol?.trim() || "Unknown", name: a.name?.trim() || "Unknown token", decimals: a.decimals ?? 0 }];
  }));
}

export type Safety = { score: number | null; honeypot: boolean };

/** GeckoTerminal trust score and honeypot flag. GET /onchain/networks/solana/tokens/{address}/info */
export async function safety(mint: string): Promise<Safety> {
  const raw = await get(`/onchain/networks/solana/tokens/${mint}/info`, 300_000);
  const a = z.object({ data: z.object({ attributes: z.object({ gt_score: numeric, is_honeypot: z.union([z.boolean(), z.string()]).nullish() }) }) }).parse(raw).data.attributes;
  return { score: a.gt_score, honeypot: a.is_honeypot === true || a.is_honeypot === "yes" || a.is_honeypot === "true" };
}
