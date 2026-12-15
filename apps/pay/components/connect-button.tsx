import { Wallet } from 'lucide-react-native'
import { Button } from '@/features/ui/primitives'

/** Opens the phone's Solana wallet (Seeker Wallet, Phantom, Solflare, Backpack) over Mobile Wallet Adapter. */
export function ConnectButton({ busy, onPress }: { busy?: boolean; onPress: () => void }) {
  return <Button title="Connect wallet" icon={Wallet} busy={busy} onPress={onPress} testID="connect" />
}
