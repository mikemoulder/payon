import { ChevronDown } from 'lucide-react-native'
import { Pressable, TextInput, View } from 'react-native'
import { Text } from './primitives'
import { fonts, radius, space, useTheme } from './theme'
import { TokenIcon } from './token-icon'

/** A big amount box with the token beside it. Touching the token opens the list to change it. */
export function AmountField({ label, value, onChange, symbol, image, onPickToken, footer, onMax, readOnly }: {
  label: string; value: string; onChange?: (text: string) => void; symbol: string; image: string | null; onPickToken?: () => void; footer?: string; onMax?: () => void; readOnly?: boolean
}) {
  const theme = useTheme()
  return <View style={{ backgroundColor: theme.surface, borderRadius: radius.lg, padding: space.xl, gap: space.sm }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text variant="callout" tone="secondary">{label}</Text>
      {onMax && <Pressable accessibilityRole="button" hitSlop={8} onPress={onMax} style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: theme.raised }}><Text variant="caption">Max</Text></Pressable>}
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <TextInput value={value} onChangeText={onChange} editable={!readOnly} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={theme.tertiary} accessibilityLabel={label}
        style={{ flex: 1, minWidth: 0, color: theme.ink, fontFamily: fonts.bold, fontSize: 34, letterSpacing: -1, paddingVertical: 0 }} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Token: ${symbol}. Change`} disabled={!onPickToken} onPress={onPickToken}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: pressed ? theme.raised : theme.background, borderRadius: radius.pill, paddingLeft: 6, paddingRight: onPickToken ? 10 : 12, paddingVertical: 6 })}>
        <TokenIcon image={image} symbol={symbol} size={26} />
        <Text variant="bodyStrong">{symbol}</Text>
        {onPickToken && <ChevronDown size={16} color={theme.ink} />}
      </Pressable>
    </View>
    {footer ? <Text variant="callout" tone="secondary" numeric>{footer}</Text> : null}
  </View>
}
