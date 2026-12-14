import type { Network } from "./bill";

export const SOL = "So11111111111111111111111111111111111111112";
/** CoinGecko's wallet balances name native SOL by the system program's address. */
export const NATIVE = "11111111111111111111111111111111";
export const USDC: Record<Network, string> = {
  mainnet: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  devnet: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
};
export const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
/** SOL kept back for the network fee, and the rent of a new seller USDC account and a temporary wrapped SOL account. */
export const SOL_RESERVE = 6_000_000n;
