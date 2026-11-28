import { Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { Globe, Printer, Share2, Wallet } from 'lucide-react-native'
import { shortAddress } from '@/features/merchant/ledger'
import { openPage, storeUrl } from '@/features/merchant/links'
import { useWorkspace } from '@/features/merchant/session'
import { CopyButton } from '@/features/ui/copy-button'
import { Button, Group, Row, Screen, Text } from '@/features/ui/primitives'
import { radius, space, useTheme } from '@/features/ui/theme'

/** The store's permanent payment page: customers scan, enter the amount and pay the same checkout. */
export default function StoreTab() {
  const theme = useTheme()
  const { workspace } = useWorkspace()
  const merchant = workspace?.merchant
  if (!merchant) return null
  const url = storeUrl(merchant.slug)

  return <Screen>
    <View style={{ gap: 4 }}>
      <Text variant="largeTitle">Store</Text>
      <Text variant="body" tone="secondary">Customers scan, enter the amount and pay.</Text>
    </View>

    <View style={{ backgroundColor: theme.hero, borderRadius: radius.xl, padding: space.xl, alignItems: 'center', gap: space.lg }}>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <Text variant="title" tone="heroInk">{merchant.name}</Text>
        <Text variant="callout" tone="heroMuted">Scan to pay in USDC</Text>
      </View>
      <View style={{ backgroundColor: '#FFFFFF', padding: 16, borderRadius: radius.lg }}>
        <QRCode value={url} size={196} color="#0B0B0C" backgroundColor="#FFFFFF" />
      </View>
      <Text variant="caption" tone="heroMuted" numberOfLines={1}>{url.replace(/^https?:\/\//, '')}</Text>
    </View>

    <View style={{ flexDirection: 'row', gap: space.md }}>
      <Button kind="secondary" icon={Share2} title="Share link" style={{ flex: 1 }} onPress={() => void Share.share({ message: url }).catch(() => undefined)} />
      <Button kind="secondary" icon={Printer} title="Print sign" style={{ flex: 1 }} onPress={() => openPage('/print/' + merchant.slug)} />
    </View>

    <Group title="Payment page" footer="The printed sign carries your wallet address, so any Solana wallet can pay it in USDC or SOL. Those payments appear as Store sign in Activity.">
      <Row icon={Globe} label="Open payment page" onPress={() => openPage('/s/' + merchant.slug)} />
      <Row icon={Wallet} label="Settlement wallet" value={shortAddress(merchant.recipient, 4)} last trailing={<CopyButton value={merchant.recipient} label="wallet address" />} />
    </Group>
  </Screen>
}
