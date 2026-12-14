import type { Network } from "./bill";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export const env = {
  coingeckoKey: () => required("COINGECKO_API_KEY"),
  billSecret: () => required("BILL_SECRET"),
  jupiterKey: () => process.env.JUPITER_API_KEY,
  rpc: (network: Network) => network === "devnet"
    ? process.env.SOLANA_RPC_DEVNET || "https://api.devnet.solana.com"
    : process.env.SOLANA_RPC_MAINNET || "https://api.mainnet-beta.solana.com",
};
