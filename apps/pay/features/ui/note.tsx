import type { ReactNode } from 'react'
import { memo } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { Text } from './primitives'
import { noteInk, wornInk, type NoteInk } from './theme'
import { TokenIcon } from './token-icon'

/** The engraved rosette on banknotes: one line winding between two circles. Drawn once, shared by every note. */
function rosette(size: number, petals: number, depth: number, turns: number) {
  const points: string[] = [], steps = 72 * turns, middle = size / 2
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2 * turns
    const reach = middle * (1 - depth + depth * Math.cos((petals / turns) * angle))
    points.push(`${(middle + reach * Math.cos(angle)).toFixed(1)} ${(middle + reach * Math.sin(angle)).toFixed(1)}`)
  }
  return 'M' + points.join('L') + 'Z'
}
const outer = rosette(220, 47, 0.2, 5), inner = rosette(120, 23, 0.34, 4)

const Engraving = memo(function Engraving({ colors, height, upright }: { colors: NoteInk; height: number; upright?: boolean }) {
  const [x, y] = upright ? ['-26', 118] : ['56%', Math.round(height * 0.32)]
  return <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
    <Rect x="0" y="0" width="100%" height="100%" fill={colors.paper} />
    <Svg x={x} y={y} width={220} height={220}>
      <Path d={outer} fill="none" stroke={colors.line} strokeWidth={0.8} opacity={0.55} />
      <Path d={inner} fill={colors.band} stroke={colors.line} strokeWidth={0.8} opacity={0.6} transform="translate(50 50)" />
    </Svg>
  </Svg>
})

type Props = { mint: string; symbol: string; image: string | null; title: string; detail: string; height?: number; faded?: boolean; upright?: boolean; children?: ReactNode; style?: StyleProp<ViewStyle> }

/** A token as a banknote. `title` is what it is worth, `detail` is how much of the token that is. */
export function Note({ mint, symbol, image, title, detail, height = 176, faded, upright, children, style }: Props) {
  const colors = faded ? wornInk : noteInk(symbol, mint)
  return <View style={[{ height, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.paper }, style]}>
    <Engraving colors={colors} height={height} upright={upright} />
    <View style={{ position: 'absolute', top: 5, left: 5, right: 5, bottom: 5, borderRadius: 8, borderWidth: 1, borderColor: colors.line, opacity: 0.55 }} />
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, height: 70 }}>
      {!upright && <TokenIcon image={image} symbol={symbol} size={40} />}
      <View style={{ flex: 1 }}>
        <Text variant="note" numberOfLines={1} style={{ color: colors.ink }}>{symbol}</Text>
        <Text variant="callout" numberOfLines={1} style={{ color: colors.ink, opacity: 0.8 }}>{detail}</Text>
      </View>
      <Text variant="note" numeric style={{ color: colors.ink, fontSize: 21 }}>{title}</Text>
    </View>
    {children && <View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 18, paddingBottom: 18 }}>{children}</View>}
  </View>
}
