import { NextResponse } from "next/server";

/** Live prices for the homepage's example bill, read from PayOn's pay server, which asks CoinGecko. */
const mints: Record<string, string> = {
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  SOL: "So11111111111111111111111111111111111111112",
  JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  WIF: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
};
const origin = process.env.PAY_API_ORIGIN ?? "https://paywithpayon.vercel.app";

export const revalidate = 120;

export async function GET() {
  const rows = await Promise.all(Object.entries(mints).map(async ([symbol, mint]) => {
    try {
      const response = await fetch(`${origin}/api/token/${mint}`, { next: { revalidate: 120 }, signal: AbortSignal.timeout(6000) });
      const body = (await response.json()) as { priceUsd?: number | null; image?: string | null };
      return { symbol, priceUsd: typeof body.priceUsd === "number" ? body.priceUsd : null, image: typeof body.image === "string" && body.image.startsWith("https://") ? body.image : null };
    } catch {
      return { symbol, priceUsd: null, image: null };
    }
  }));
  return NextResponse.json({ tokens: rows }, { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600" } });
}
