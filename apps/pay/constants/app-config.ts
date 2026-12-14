import type { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import { createSolanaDevnet, createSolanaMainnet, type SolanaCluster } from '@wallet-ui/react-native-kit'

export type Network = 'mainnet' | 'devnet'

/** PayOn's backend. It holds the CoinGecko and RPC keys, so none of them ship in the app. */
export const apiOrigin = (process.env.EXPO_PUBLIC_API_ORIGIN ?? 'https://paywithpayon.vercel.app').replace(/\/$/, '')

export const identity: DappIdentity = { name: 'PayOn', uri: apiOrigin }

export const clusters: Record<Network, SolanaCluster> = {
  mainnet: createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com' }),
  devnet: createSolanaDevnet({ url: 'https://api.devnet.solana.com' }),
}
