import type { AppIdentity } from '@solana-mobile/mobile-wallet-adapter-protocol'
import { createSolanaDevnet, createSolanaMainnet, type SolanaCluster } from '@wallet-ui/react-native-kit'

export type Network = 'mainnet' | 'devnet'

/** PayOn's backend. It holds the CoinGecko and RPC keys, so none of them ship in the app. */
export const apiOrigin = (process.env.EXPO_PUBLIC_API_ORIGIN ?? 'https://paywithpayon.vercel.app').replace(/\/$/, '')

/** How wallets name PayOn when asking you to approve it: PayOn's public home, where the app is downloaded. */
export const identity: AppIdentity = { name: 'PayOn', uri: 'https://getpayon.vercel.app', icon: 'icon.png' }

export const clusters: Record<Network, SolanaCluster> = {
  mainnet: createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com' }),
  devnet: createSolanaDevnet({ url: 'https://api.devnet.solana.com' }),
}
