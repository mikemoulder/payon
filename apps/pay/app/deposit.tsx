import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { Copy, Share2, Wallet } from 'lucide-react-native'
import { useState } from 'react'
import { Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { useSettings } from '@/features/settings/settings'
import { Button, Empty, Notice, Pill, Screen, Text } from '@/features/ui/primitives'
import { radius, space, useTheme } from '@/features/ui/theme'
import { TopBar } from '@/features/ui/top-bar'

export default function Deposit() {
  const theme = useTheme()
  const { account } = useSeekerWallet()
  const { network } = useSettings()
  const [copied, setCopied] = useState(false)
  if (!account) return <Screen><TopBar title="Deposit" /><Empty icon={Wallet} title="Connect a wallet first" body="Your wallet’s address is where deposits go." /></Screen>
  const address = account.address
  const practice = network === 'devnet'
  return <Screen>
    <TopBar title="Deposit" />
    <View style={{ alignItems: 'center', gap: space.lg }}>
      <Text variant="body" tone="secondary" style={{ textAlign: 'center', maxWidth: 300 }}>Send SOL or any Solana token to this address. It arrives in the wallet you connected.</Text>
      <View style={{ padding: 18, borderRadius: radius.lg, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.hairline }}>
        <QRCode value={address} size={220} color="#000000" backgroundColor="#FFFFFF" ecl="M" />
      </View>
      {practice && <Pill label="Practice money: Solana devnet only" tone="pending" align="center" />}
      <View style={{ width: '100%', backgroundColor: theme.surface, borderRadius: radius.md, padding: space.lg, gap: 4 }}>
        <Text variant="caption" tone="secondary" style={{ textAlign: 'center' }}>Your Solana address</Text>
        <Text variant="bodyStrong" selectable numeric style={{ textAlign: 'center' }}>{address}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, width: '100%' }}>
        <Button icon={Copy} title={copied ? 'Copied' : 'Copy'} style={{ flex: 1 }} onPress={() => { void Clipboard.setStringAsync(address); void Haptics.selectionAsync().catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 1600) }} />
        <Button kind="secondary" icon={Share2} title="Share" style={{ flex: 1 }} onPress={() => void Share.share({ message: address }).catch(() => undefined)} />
      </View>
    </View>
    <Notice tone="neutral" title="Only send on Solana" body={practice ? 'Get free test USDC at faucet.circle.com and test SOL at faucet.solana.com. Choose Solana devnet there.' : 'Tokens sent from another blockchain, such as Ethereum or BNB Chain, are lost. Keep a little SOL here for network fees.'} />
  </Screen>
}
