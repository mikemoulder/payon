import { Check } from 'lucide-react-native'
import { ActivityIndicator, View } from 'react-native'
import Animated, { ZoomIn } from 'react-native-reanimated'
import { Text } from './primitives'
import { space, useTheme } from './theme'

/** Where a payment, send or swap is: done steps ticked, the current one spinning, the rest waiting. */
export function Steps({ steps, current }: { steps: [key: string, title: string][]; current: string }) {
  const theme = useTheme()
  const at = steps.findIndex(([key]) => key === current)
  return <View accessibilityLiveRegion="polite" style={{ gap: space.lg }}>
    {steps.map(([key, title], index) => {
      const done = index < at, now = index === at
      return <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 28, height: 28 }}>
          {done ? <Animated.View key="done" entering={ZoomIn.duration(240)} style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.ink }}><Check size={15} color={theme.inverse} strokeWidth={3} /></Animated.View>
            : <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: now ? theme.ink : theme.raised }}>{now ? <ActivityIndicator size="small" color={theme.ink} /> : null}</View>}
        </View>
        <Text variant={now ? 'bodyStrong' : 'body'} tone={done || now ? 'ink' : 'tertiary'}>{title}</Text>
      </View>
    })}
  </View>
}
