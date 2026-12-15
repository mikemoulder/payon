import { Wallet } from 'lucide-react-native'
import { Button } from '@/features/ui/primitives'
import { isSeeker } from '@/features/wallet/device'

/**
 * Opens the phone's Solana wallet over Mobile Wallet Adapter. On a Seeker that is the built-in Seeker
 * Wallet, so the button names it; elsewhere it is whichever wallet the owner installed.
 */
export function ConnectButton({ busy, onPress }: { busy?: boolean; onPress: () => void }) {
  return <Button title={isSeeker ? 'Connect Seeker Wallet' : 'Connect wallet'} icon={Wallet} busy={busy} onPress={onPress} testID="connect" />
}
