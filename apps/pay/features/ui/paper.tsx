import type { PropsWithChildren } from 'react'
import { useState } from 'react'
import { View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { useTheme } from './theme'

/** A till receipt, torn off along the bottom. */
export function Paper({ children }: PropsWithChildren) {
  const theme = useTheme()
  const [width, setWidth] = useState(0)
  const teeth = Math.max(1, Math.round(width / 14)), tooth = width / teeth
  return <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    <View style={{ backgroundColor: theme.paper, borderTopLeftRadius: 6, borderTopRightRadius: 6, paddingHorizontal: 22, paddingTop: 26, paddingBottom: 16 }}>{children}</View>
    <View style={{ height: 9, marginTop: -0.5 }}>{width > 0 && <Svg width={width} height={9}><Path fill={theme.paper} d={`M0 0 ${Array.from({ length: teeth }, (_, i) => `L${(i + 0.5) * tooth} 9 L${(i + 1) * tooth} 0`).join(' ')} Z`} /></Svg>}</View>
  </View>
}
