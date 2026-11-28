import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { Bot, Globe, QrCode, Store } from 'lucide-react-native'
import { IconBubble, Pill, Text, type Icon, type PillTone } from '@/features/ui/primitives'
import { space, useTheme } from '@/features/ui/theme'
import { channelLabel, displayAmount, statusLabel, timeOf, type Channel, type LedgerItem, type Status } from './ledger'

export const channelIcon: Record<Channel, Icon> = { counter: Store, online: Globe, agent: Bot, sign: QrCode }

export const statusTone: Record<Status, PillTone> = { paid: 'positive', confirming: 'pending', open: 'neutral', expired: 'neutral', review: 'negative' }

/** One sale in a list: what it was, when, its state unless paid, and the amount received. */
export function LedgerRow({ item }: { item: LedgerItem }) {
  const theme = useTheme()
  const paid = item.status === 'paid'
  return <Pressable accessibilityRole="button" accessibilityLabel={item.title + ', ' + displayAmount(item.asset, item.amount) + ' ' + item.asset + ', ' + statusLabel[item.status]}
    onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: item.id } })}
    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: space.lg, backgroundColor: pressed ? theme.sunken : 'transparent' })}>
    <IconBubble icon={channelIcon[item.channel]} tone={item.status === 'review' ? 'negative' : 'neutral'} size={42} />
    <View style={{ flex: 1, gap: 3 }}>
      <Text variant="bodyStrong" numberOfLines={1}>{item.title}</Text>
      <Text variant="caption" tone="secondary" numberOfLines={1}>{[channelLabel[item.channel], timeOf(item.at)].filter(Boolean).join(' · ')}</Text>
    </View>
    <View style={{ alignItems: 'flex-end', gap: 4 }}>
      <Text variant="bodyStrong" numeric tone={paid ? 'ink' : 'secondary'} style={item.status === 'expired' ? { textDecorationLine: 'line-through' } : undefined}>
        {(paid ? '+' : '') + displayAmount(item.asset, item.amount)} <Text variant="caption" tone="secondary">{item.asset}</Text>
      </Text>
      {!paid && <Pill label={statusLabel[item.status]} tone={statusTone[item.status]} />}
    </View>
  </Pressable>
}
