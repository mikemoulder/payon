import { Button } from '@/features/ui/primitives'

/** Browser preview only. The Android app draws Solana Mobile's own button. */
export function ConnectButton({ busy, onPress }: { busy?: boolean; onPress: () => void }) {
  return <Button title="Connect wallet" busy={busy} onPress={onPress} />
}
