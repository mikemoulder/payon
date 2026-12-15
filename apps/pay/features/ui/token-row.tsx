import { Check } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { Text } from './primitives'
import { radius, useTheme } from './theme'
import { TokenIcon } from './token-icon'

/** One token as a rounded row: logo, name and amount on the left, value on the right. */
export function TokenRow({ image, symbol, title, subtitle, value, detail, selected, muted, onPress, accessory }: {
  image: string | null; symbol: string; title: string; subtitle?: string; value?: string; detail?: ReactNode; selected?: boolean; muted?: boolean; onPress?: () => void; accessory?: ReactNode
}) {
  const theme = useTheme()
  return <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityState={selected === undefined ? undefined : { selected }}
    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 13, minHeight: 70, borderRadius: radius.md, backgroundColor: theme.surface, boxShadow: theme.shadow,
      borderWidth: 1.5, borderColor: selected ? theme.ink : 'transparent', opacity: muted ? 0.5 : pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
    <TokenIcon image={image} symbol={symbol} size={42} />
    <View style={{ flex: 1, gap: 1 }}>
      <Text variant="headline" numberOfLines={1}>{title}</Text>
      {subtitle ? <Text variant="callout" tone="secondary" numeric numberOfLines={1}>{subtitle}</Text> : null}
    </View>
    {(value || detail) && <View style={{ alignItems: 'flex-end', gap: 1, maxWidth: '48%' }}>
      {value ? <Text variant="headline" numeric numberOfLines={1}>{value}</Text> : null}
      {typeof detail === 'string' ? <Text variant="callout" tone="secondary" numberOfLines={1}>{detail}</Text> : detail}
    </View>}
    {selected && <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}><Check size={14} color={theme.inverse} strokeWidth={3} /></View>}
    {accessory}
  </Pressable>
}
