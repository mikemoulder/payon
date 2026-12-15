import type { AppIdentity } from '@solana-mobile/mobile-wallet-adapter-protocol'
import { createSolanaDevnet, type SolanaCluster } from '@wallet-ui/react-native-kit'

export class AppConfig {
  static identity: AppIdentity = {
    name: 'PayOn',
    uri: process.env.EXPO_PUBLIC_APP_ORIGIN ?? 'https://merchant.example.com',
  }
  static networks: SolanaCluster[] = [createSolanaDevnet({ url: 'https://api.devnet.solana.com' })]
}
