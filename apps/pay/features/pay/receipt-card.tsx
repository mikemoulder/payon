import * as Clipboard from 'expo-clipboard'
import { Check, ExternalLink } from 'lucide-react-native'
import { useState } from 'react'
import { Linking, Pressable, StyleSheet, View } from 'react-native'
import { Button, Text } from '@/features/ui/primitives'
import { radius, space, useTheme } from '@/features/ui/theme'
import type { Paid } from './history'
import { fiat, short, tokenAmount } from './money'

/** A paper-style receipt, centred: the tick, what was paid, then the details under a perforated line. */
export function ReceiptCard({ paid }: { paid: Paid }) {
  const theme = useTheme()
  const [copied, setCopied] = useState(false)
  const practice = paid.network === 'devnet'
  const explorer = `https://explorer.solana.com/tx/${paid.signature}${practice ? '?cluster=devnet' : ''}`
  const line = (label: string, value: string, onPress?: () => void) => <Pressable key={label} disabled={!onPress} onPress={onPress} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.lg, paddingVertical: 7 }}>
    <Text variant="body" tone="secondary">{label}</Text><Text variant="bodyStrong" numeric style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text>
  </Pressable>
  const notch = (side: 'left' | 'right') => <View style={{ position: 'absolute', [side]: -14, top: -14, width: 28, height: 28, borderRadius: 14, backgroundColor: theme.background }} />
  return <View style={{ gap: space.lg }}>
    <View style={{ backgroundColor: theme.surface, borderRadius: radius.lg, overflow: 'hidden' }}>
      <View style={{ alignItems: 'center', paddingHorizontal: space.xl, paddingTop: 32, paddingBottom: space.xxl, gap: space.sm }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm }}><Check size={32} color={theme.inverse} strokeWidth={3} /></View>
        <Text variant="bodyStrong" tone="secondary">{practice ? 'Practice payment sent' : 'Payment sent'}</Text>
        <Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1} style={{ textAlign: 'center' }}>{fiat(Number(paid.fiatMinor) / 100, paid.currency, true)}</Text>
        <Text variant="headline" style={{ textAlign: 'center' }}>to {paid.label}</Text>
        <Text variant="callout" tone="secondary">{new Date(paid.at).toLocaleString('en', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text>
      </View>
      <View>
        {notch('left')}{notch('right')}
        <View style={{ marginHorizontal: space.xl, borderTopWidth: StyleSheet.hairlineWidth * 2, borderStyle: 'dashed', borderColor: theme.tertiary }} />
      </View>
      <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.xl }}>
        {line('You paid', `${tokenAmount(paid.amount, paid.decimals)} ${paid.symbol}`)}
        {line('Seller received', `${tokenAmount(paid.usdc, 6)} USDC`)}
        {line('Rate', `1 USDC = ${fiat(paid.rate, paid.currency, true)}`)}
        {line('Transaction', copied ? 'Copied' : short(paid.signature), () => { void Clipboard.setStringAsync(paid.signature); setCopied(true); setTimeout(() => setCopied(false), 1500) })}
        <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: space.md }}>{practice ? 'Practice money on Solana devnet. ' : 'Settled on Solana. '}Rate by CoinGecko API</Text>
      </View>
    </View>
    <Button kind="secondary" icon={ExternalLink} title="View on Solana Explorer" onPress={() => void Linking.openURL(explorer)} />
  </View>
}
