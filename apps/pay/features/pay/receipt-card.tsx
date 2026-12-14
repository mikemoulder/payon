import { Linking, View } from 'react-native'
import { Paper } from '@/features/ui/paper'
import { Button, Text } from '@/features/ui/primitives'
import { space, useTheme } from '@/features/ui/theme'
import type { Paid } from './history'
import { fiat, short, tokenAmount } from './money'

export function ReceiptCard({ paid }: { paid: Paid }) {
  const theme = useTheme()
  const practice = paid.network === 'devnet'
  const line = (label: string, value: string) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.lg }}><Text variant="body" tone="paperMuted">{label}</Text><Text variant="bodyStrong" tone="paperInk" numeric style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text></View>
  const tear = <View style={{ borderTopWidth: 2, borderStyle: 'dashed', borderColor: theme.paperLine }} />
  return <View style={{ gap: space.xl }}>
    <Paper>
      <View style={{ gap: space.xl }}>
        <View>
          <Text variant="title" tone="paperInk" numberOfLines={1} style={{ paddingRight: 92 }}>{paid.label}</Text>
          <Text variant="body" tone="paperMuted">{new Date(paid.at).toLocaleString('en', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}</Text>
          <View style={{ position: 'absolute', right: -4, top: 0, borderWidth: 3, borderColor: '#1F8A4C', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 3, transform: [{ rotate: '9deg' }] }}><Text variant="note" style={{ color: '#1F8A4C', fontSize: 20 }}>Paid</Text></View>
        </View>
        <Text variant="display" tone="paperInk" numeric adjustsFontSizeToFit numberOfLines={1}>{fiat(Number(paid.fiatMinor) / 100, paid.currency, true)}</Text>
        {tear}
        <View style={{ gap: space.md }}>
          {line('You paid', `${tokenAmount(paid.amount, paid.decimals)} ${paid.symbol}`)}
          {line('Seller received', `${tokenAmount(paid.usdc, 6)} USDC`)}
          {line('Rate', `1 USDC = ${fiat(paid.rate, paid.currency, true)}`)}
          {line('Transaction', short(paid.signature))}
        </View>
        {tear}
        <Text variant="caption" tone="paperMuted" style={{ textAlign: 'center' }}>{practice ? 'Practice money on Solana devnet. ' : ''}Rate data by CoinGecko API</Text>
      </View>
    </Paper>
    <Button kind="secondary" title="View on Solana Explorer" onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${paid.signature}${practice ? '?cluster=devnet' : ''}`)} />
  </View>
}
