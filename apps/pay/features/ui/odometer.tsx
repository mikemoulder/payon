import { useQueries } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import Animated, { type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, Easing } from 'react-native-reanimated'
import { api } from '@/features/pay/api'
import { Text } from './primitives'
import { radius, useTheme } from './theme'
import { TokenIcon } from './token-icon'

/** The tokens that roll past, with amounts worth the example bill. Live CoinGecko prices replace these once they load. */
const tokens = [
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', logo: require('@/assets/tokens/bonk.png') as number, price: 0.00000177 },
  { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL', logo: require('@/assets/tokens/sol.png') as number, price: 55.2 },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', logo: require('@/assets/tokens/jup.png') as number, price: 0.182 },
  { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', symbol: 'WIF', logo: require('@/assets/tokens/wif.png') as number, price: 0.103 },
  { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', logo: require('@/assets/tokens/usdc.png') as number, price: 1 },
]
const row = 50
const every = 2200

function amount(usd: number, price: number) {
  const value = usd / price
  const digits = value >= 1000 ? 0 : value >= 10 ? 2 : 4
  return value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: value >= 1000 ? 0 : 2 })
}

/** One bill, many ways to pay it: token amounts worth the same money roll through the centre slot. */
export function Odometer({ usd }: { usd: number }) {
  const theme = useTheme()
  const reduce = useReducedMotion()
  const live = useQueries({ queries: tokens.map((t) => ({ queryKey: ['token', 'mainnet', t.mint], queryFn: () => api.token(t.mint, 'mainnet'), staleTime: 300_000, retry: false })) })
  const position = useSharedValue(0)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (reduce) return
    const timer = setInterval(() => setIndex((i) => i + 1), every)
    return () => clearInterval(timer)
  }, [reduce])
  useEffect(() => { position.value = withTiming(index, { duration: 650, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }) }, [index, position])

  return <View accessible accessibilityLabel={`Example: a ${usd} dollar bill can be paid with ${tokens.map((t) => t.symbol).join(', ')}.`} style={{ height: row * 5, width: '100%', alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ position: 'absolute', height: row + 10, width: '76%', borderRadius: radius.md, backgroundColor: theme.surface, boxShadow: theme.shadow }} />
    {tokens.map((token, k) => {
      const data = live[k].data
      const price = data?.priceUsd ?? token.price
      return <Slot key={token.mint} k={k} position={position}>
        <TokenIcon image={data?.image ?? null} logo={token.logo} symbol={token.symbol} size={28} />
        <Text variant="headline" numeric style={{ fontSize: 21, letterSpacing: -0.6 }}>{amount(usd, price)} {token.symbol}</Text>
      </Slot>
    })}
  </View>
}

function Slot({ k, position, children }: { k: number; position: SharedValue<number>; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => {
    const n = tokens.length
    // Distance from the centre slot, wrapped so the list loops forever.
    const d = ((((k - position.value) % n) + n + n / 2) % n) - n / 2
    const far = Math.min(Math.abs(d), 2.5)
    return { transform: [{ translateY: d * row }, { scale: 1 - far * 0.12 }], opacity: far >= 2.4 ? 0 : 1 - far * 0.42 }
  })
  return <Animated.View style={[{ position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>{children}</Animated.View>
}
