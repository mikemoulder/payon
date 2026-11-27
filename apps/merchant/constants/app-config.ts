import type { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import { createSolanaDevnet, type SolanaCluster } from '@wallet-ui/react-native-kit'

export class AppConfig {
  static identity: DappIdentity = {
    name: 'Merchant',
    uri: process.env.EXPO_PUBLIC_APP_ORIGIN ?? 'https://merchant.example.com',
  }
  static networks: SolanaCluster[] = [createSolanaDevnet({ url: 'https://api.devnet.solana.com' })]
}
