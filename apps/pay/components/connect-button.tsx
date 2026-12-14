import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'

export function ConnectButton({ busy, onPress }: { busy?: boolean; onPress: () => void }) {
  return <SeekerConnectButton enabled={!busy} onPress={onPress} style={{ height: 56 }} testID="connect" />
}
