import { type Href, useRouter } from 'expo-router'
import { X } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { Text } from './primitives'
import { useTheme } from './theme'

export function TopBar({ title, right }: { title?: string; right?: ReactNode }) {
  const theme = useTheme()
  const router = useRouter()
  return <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48 }}>
    <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => router.canGoBack() ? router.back() : router.replace('/' as Href)}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.sunken, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <X size={20} color={theme.ink} strokeWidth={2.2} />
    </Pressable>
    <Text variant="headline" style={{ flex: 1, textAlign: 'center' }} numberOfLines={1}>{title}</Text>
    <View style={{ width: 44, alignItems: 'flex-end' }}>{right}</View>
  </View>
}
