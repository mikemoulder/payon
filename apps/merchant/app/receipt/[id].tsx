import { useState } from 'react'
import { Linking, Pressable, ScrollView, Share, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ArrowDown, Check, Clock, ExternalLink, RefreshCw, Share2, ShieldAlert, X } from 'lucide-react-native'
import { formatAsset } from '@devpack/contracts'
import { merchantApi } from '@/features/merchant/api'
import { channelLabel, dayTitle, explorerUrl, shortAddress, statusLabel, timeOf } from '@/features/merchant/ledger'
import { statusTone } from '@/features/merchant/ledger-row'
import { useWorkspace } from '@/features/merchant/session'
import { CopyButton } from '@/features/ui/copy-button'
import { Button, Card, Divider, Empty, Notice, Pill, Text } from '@/features/ui/primitives'
import { radius, space, useTheme } from '@/features/ui/theme'

/** A sale traced to its Solana transaction: what was paid, how, and the signature that proves it. */
export default function Receipt() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { items, session, refresh, workspace } = useWorkspace()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const item = items.find((entry) => entry.id === id)

  async function checkAgain() {
    if (!item || checking) return
    setChecking(true); setError('')
    try {
      await merchantApi('/api/v1/merchant/payments/' + item.id + '/recheck', session, { method: 'POST' })
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The check could not run.') }
    finally { setChecking(false) }
  }

  const close = <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} hitSlop={10}
    style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.sunken, alignItems: 'center', justifyContent: 'center' }}>
    <X size={18} color={theme.ink} />
  </Pressable>

  if (!item) return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + space.md, paddingHorizontal: space.xl }}>
    <View style={{ alignItems: 'flex-end' }}>{close}</View>
    <Empty icon={Clock} title="Receipt not found" body="It may belong to another store, or the history is still loading." />
  </View>

  const paid = item.status === 'paid'
  const StatusIcon = paid ? Check : item.status === 'review' ? ShieldAlert : Clock
  const rows: [string, string, string?][] = [
    ['Status', statusLabel[item.status]],
    ['Channel', channelLabel[item.channel]],
    ...(item.agentJob ? [['Agent service', item.agentJob.serviceId], ['Job', item.agentJob.jobId]] as [string, string][]
      : item.orderReference ? [['Reference', item.orderReference]] as [string, string][] : []),
    ...(item.note ? [['Note', item.note]] as [string, string][] : []),
    ['Date', item.at ? dayTitle(item.at) + ', ' + timeOf(item.at) : 'Finalized'],
    ['Paid to', workspace?.merchant?.name ?? ''],
    ...(item.source ? [['From', shortAddress(item.source, 6), item.source]] as [string, string, string][] : []),
    ['Asset', item.asset + ' · Solana devnet'],
  ]

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.xl, paddingBottom: insets.bottom + 32, gap: space.xl }} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="headline">Receipt</Text>
        {close}
      </View>

      <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center',
          backgroundColor: paid ? theme.positiveSoft : item.status === 'review' ? theme.negativeSoft : theme.pendingSoft }}>
          {paid ? <ArrowDown size={28} color={theme.positive} strokeWidth={2.4} /> : <StatusIcon size={28} color={item.status === 'review' ? theme.negative : theme.pending} />}
        </View>
        <Text variant="callout" tone="secondary" numberOfLines={1}>{item.title}</Text>
        <Text variant="display" numeric>{(paid ? '+' : '') + formatAsset(item.asset, item.amount)}</Text>
        <Pill label={paid ? 'Received · finalized' : statusLabel[item.status]} tone={statusTone[item.status]} dot align="center" />
      </View>

      {item.status === 'review' && <Notice tone="negative" title="This payment needs review"
        body="A transfer carried this checkout’s reference but didn’t match it exactly, or a second payment arrived. Only the chain can clear it."
        action={<Button kind="secondary" size="md" icon={RefreshCw} title="Check again" busy={checking} onPress={() => void checkAgain()} style={{ marginTop: space.sm }} />} />}
      {Boolean(error) && <Text variant="callout" tone="negative" accessibilityRole="alert">{error}</Text>}

      <Card padded={false}>
        {rows.map(([label, value, copy], index) => <View key={label}>
          {index > 0 && <Divider inset={space.lg} />}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 50, paddingVertical: 12 }}>
            <Text variant="callout" tone="secondary" style={{ width: 110 }}>{label}</Text>
            <Text variant="bodyStrong" style={{ flex: 1, textAlign: 'right' }} selectable>{value}</Text>
            {copy && <CopyButton value={copy} label={label} />}
          </View>
        </View>)}
      </Card>

      {item.signature && <Card style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="caption" tone="secondary">Transaction signature</Text>
            <Text variant="bodyStrong" numeric selectable>{shortAddress(item.signature, 10)}</Text>
          </View>
          <CopyButton value={item.signature} label="signature" />
        </View>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(explorerUrl(item.signature ?? ''))}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: radius.pill, backgroundColor: pressed ? theme.hairline : theme.sunken })}>
          <ExternalLink size={16} color={theme.ink} />
          <Text variant="bodyStrong">View on Solana Explorer</Text>
        </Pressable>
      </Card>}

      {paid && <Button kind="secondary" icon={Share2} title="Share receipt" onPress={() => void Share.share({
        message: [workspace?.merchant?.name, item.title, formatAsset(item.asset, item.amount) + ' ' + item.asset + ' received', item.signature ? explorerUrl(item.signature) : ''].filter(Boolean).join('\n'),
      }).catch(() => undefined)} />}
    </ScrollView>
  </View>
}
