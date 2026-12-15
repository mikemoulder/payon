import { Check } from 'lucide-react-native'
import { View } from 'react-native'
import Animated, { ZoomIn } from 'react-native-reanimated'
import { Text } from './primitives'
import { space, useTheme } from './theme'

/** A finished send or swap: a tick, the headline amount and one line about it. */
export function Done({ title, amount, body }: { title: string; amount: string; body?: string }) {
  const theme = useTheme()
  return <View style={{ alignItems: 'center', gap: space.md }}>
    <Animated.View entering={ZoomIn.duration(320)} style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm }}>
      <Check size={36} color={theme.inverse} strokeWidth={3} />
    </Animated.View>
    <Text variant="bodyStrong" tone="secondary">{title}</Text>
    <Text variant="amount" numeric adjustsFontSizeToFit numberOfLines={1} style={{ textAlign: 'center' }}>{amount}</Text>
    {body ? <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>{body}</Text> : null}
  </View>
}
