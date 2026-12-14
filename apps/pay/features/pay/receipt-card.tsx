import { Linking, View } from 'react-native'
import { Button, Card, Text } from '@/features/ui/primitives'
import { space } from '@/features/ui/theme'
import type { Paid } from './history'
import { fiat, short, tokenAmount } from './money'

export function ReceiptCard({ paid }: { paid: Paid }) {
  const line = (label: string, value: string) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.lg }}><Text variant="callout" tone="secondary">{label}</Text><Text variant="callout" numeric style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text></View>
  return <View style={{ gap: space.lg }}>
    <Card style={{ gap: space.lg }}>
      {line('You paid', `${tokenAmount(paid.amount, paid.decimals)} ${paid.symbol}`)}
      {line('Seller received', `${tokenAmount(paid.usdc, 6)} USDC`)}
      {line('Rate', `1 USDC = ${fiat(paid.rate, paid.currency, true)}`)}
      {line('When', new Date(paid.at).toLocaleString())}
      {line('Transaction', short(paid.signature))}
    </Card>
    <Button kind="secondary" title="View on Solana Explorer" onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${paid.signature}${paid.network === 'devnet' ? '?cluster=devnet' : ''}`)} />
    <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Rate data by CoinGecko API</Text>
  </View>
}
