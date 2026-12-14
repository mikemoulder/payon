import type { PropsWithChildren } from 'react'
import { useState } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { space, useTheme } from './theme'

const lip = 30

/** The front of the wallet, fixed to the bottom. Notes slide in behind it, and the main action is sewn onto it. */
export function Pocket({ children }: PropsWithChildren) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [width, setWidth] = useState(0)
  // A shallow thumb cut in the middle, like the one that lets you pull a card out.
  const edge = (y: number) => `M0 ${y} H${width * 0.28} C${width * 0.38} ${y} ${width * 0.38} ${y + 18} ${width / 2} ${y + 18} S${width * 0.62} ${y} ${width * 0.72} ${y} H${width}`
  return <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
    <View style={{ height: lip + 12 }}>{width > 0 && <Svg width={width} height={lip + 12}>
      <Path d={`${edge(6)} V${lip + 12} H0 Z`} fill={theme.sunken} />
      <Path d={edge(6)} fill="none" stroke={theme.raised} strokeWidth={1.5} />
      <Path d={edge(15)} fill="none" stroke={theme.stitch} strokeWidth={1.6} strokeDasharray="7 5" strokeLinecap="round" />
    </Svg>}</View>
    <View style={{ backgroundColor: theme.sunken, paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + space.lg }}>{children}</View>
  </View>
}
