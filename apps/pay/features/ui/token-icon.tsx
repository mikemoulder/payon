import { Image } from 'expo-image'
import { useState } from 'react'
import { View } from 'react-native'
import { Text } from './primitives'
import { useTheme } from './theme'

export function TokenIcon({ image, symbol, size = 42 }: { image: string | null; symbol: string; size?: number }) {
  const theme = useTheme()
  const [failed, setFailed] = useState(false)
  if (image && !failed) return <Image source={{ uri: image }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.raised }} />
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}>
    <Text variant="headline" tone="inverse" style={{ fontSize: size * 0.4, lineHeight: size * 0.5 }}>{symbol.replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase() || '?'}</Text>
  </View>
}
