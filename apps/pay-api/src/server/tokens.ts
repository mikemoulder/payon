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
/** CoinGecko's logos for the two tokens PayOn names itself: devnet's test tokens have no market of their own. */
export const LOGO = {
  USDC: "https://coin-images.coingecko.com/coins/images/6319/large/USDC.png?1769615602",
  SOL: "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989",
} as const;

export const SOL_RESERVE = 6_000_000n;
