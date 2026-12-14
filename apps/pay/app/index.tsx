import { useQuery } from '@tanstack/react-query'
import { type Href, useFocusEffect, useRouter } from 'expo-router'
import { ScanLine, Settings2, Wallet } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'
import Animated, { LinearTransition } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ConnectButton } from '@/components/connect-button'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api, type WalletToken } from '@/features/pay/api'
import { type Paid, readHistory } from '@/features/pay/history'
import { compactUsd, fiat, tokenAmount } from '@/features/pay/money'
import { useSettings } from '@/features/settings/settings'
import { Note } from '@/features/ui/note'
import { Pocket } from '@/features/ui/pocket'
import { Button, Card, Divider, Empty, Notice, Pill, Screen, SectionHeader, Text } from '@/features/ui/primitives'
import { noteInk, radius, space, useTheme, wornInk } from '@/features/ui/theme'
import { TokenIcon } from '@/features/ui/token-icon'
import { payErrorMessage } from '@/features/wallet/wallet-errors'

export default function Home() {
  const { account, restored } = useSeekerWallet()
  if (!restored) return <View style={{ flex: 1 }} />
  return account ? <Balance address={account.address} /> : <Welcome />
}

function Header() {
  const theme = useTheme()
  const router = useRouter()
  const { network } = useSettings()
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Text variant="title">PayOn</Text>
      {network === 'devnet' && <Pill label="Practice" tone="pending" />}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Settings" hitSlop={10} onPress={() => router.push('/settings' as Href)} style={{ width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
      <Settings2 size={23} color={theme.ink} strokeWidth={2} />
    </Pressable>
  </View>
}

function Welcome() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { connect } = useSeekerWallet()
  const { network, setNetwork } = useSettings()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const practice = network === 'devnet'

  async function start() {
    if (busy) return
    setBusy(true); setError('')
    try { await connect() } catch (cause) { setError(payErrorMessage(cause, practice)) } finally { setBusy(false) }
  }

  return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + space.md }}>
    <View style={{ paddingHorizontal: space.xl, gap: space.xxl }}>
      <Header />
      <View style={{ gap: space.md }}>
        <Text variant="display" style={{ fontSize: 44, lineHeight: 48 }}>Pay any bill with any token</Text>
        <Text variant="body" tone="secondary" style={{ fontSize: 18, lineHeight: 26 }}>Scan a price in naira and pay with whatever is in your wallet. The seller gets exact USDC.</Text>
      </View>
      {error ? <Notice tone="negative" title="Not connected" body={error} /> : null}
    </View>
    <Fan />
    <Pocket>
      <View style={{ gap: space.md }}>
        <ConnectButton busy={busy} onPress={() => void start()} />
        <Button kind="secondary" title={practice ? 'Switch to real money' : 'Try it with practice money'} onPress={() => { setError(''); setNetwork(practice ? 'mainnet' : 'devnet') }} />
        <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>{practice ? 'Practice uses Solana devnet. Set your wallet app to Devnet first.' : 'Your keys stay in your wallet. PayOn never holds your money.'}</Text>
      </View>
    </Pocket>
  </View>
}

const fan = [['JUP', 'Jupiter', -17, -74, 46], ['USDC', 'USD Coin', -6, -26, 14], ['BONK', 'Bonk', 6, 26, 14], ['SOL', 'Solana', 17, 74, 46]] as const

/** Four tokens as four notes, held like cash and standing in the wallet's pocket. */
function Fan() {
  const { width } = useWindowDimensions()
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flex: 1, alignItems: 'center', marginTop: space.xxl, overflow: 'hidden' }}>
    {fan.map(([symbol, name, angle, x, y]) => <View key={symbol} style={{ position: 'absolute', top: 14, transform: [{ translateX: x * (width / 412) }, { translateY: y }, { rotate: `${angle}deg` }] }}>
      <Note mint={symbol} symbol={symbol} image={null} title="" detail={name} upright style={{ width: 168 }} height={420} />
    </View>)}
  </View>
}

function Balance({ address }: { address: string }) {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { currency, network } = useSettings()
  const [open, setOpen] = useState<string | null>(null)
  const [history, setHistory] = useState<Paid[]>([])
  const wallet = useQuery({ queryKey: ['wallet', network, address], queryFn: () => api.wallet(address, network), refetchInterval: 60_000 })
  const { refetch } = wallet
  useFocusEffect(useCallback(() => {
    void refetch()
    void readHistory().then((all) => setHistory(all.filter((p) => p.network === network && p.wallet === address).slice(0, 3)))
  }, [refetch, network, address]))

  const data = wallet.data
  const rate = data?.perUsd[currency] ?? 0
  const locked = data ? data.totalUsd - data.spendableUsd : 0

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen refreshing={wallet.isRefetching} onRefresh={() => void refetch()} style={{ paddingBottom: insets.bottom + 150 }}>
      <Header />
      <View style={{ gap: space.xs }}>
        <Text variant="bodyStrong" tone="secondary">You can spend</Text>
        {data ? <Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1}>{fiat(data.spendableUsd * rate, currency)}</Text>
          : <View style={{ height: 52, width: 220, borderRadius: radius.md, backgroundColor: theme.sunken }} />}
        {data && locked > 0.01 && <Text variant="callout" tone="secondary">{fiat(locked * rate, currency)} more is in tokens too thinly traded to pay with.</Text>}
      </View>
      {wallet.isError && <Notice tone="negative" title="Your balance did not load" body={payErrorMessage(wallet.error, network === 'devnet').replace('before the payment was sent. Nothing was spent. ', 'while reading your wallet. ')} />}
      {data && Number(data.sol) < 60_000 && <Notice tone="pending" title="Add a little SOL" body="Solana charges a small network fee in SOL for every payment." />}
      {data && (data.tokens.length ? <View>
        {data.tokens.map((token, index) => <TokenNote key={token.mint} token={token} rate={rate} index={index} open={open === token.mint || index === data.tokens.length - 1} under={index > 0 && open === data.tokens[index - 1].mint}
          onPress={() => setOpen((current) => current === token.mint ? null : token.mint)} />)}
      </View> : <Card><Empty icon={Wallet} title="Nothing to spend yet" body="Tokens you add to this wallet show up here with what they can buy." /></Card>)}
      {history.length > 0 && <View style={{ gap: space.lg }}>
        <SectionHeader title="Recent payments" />
        <Card padded={false}>{history.map((paid, index) => <View key={paid.signature}>{index > 0 && <Divider inset={70} />}
          <Pressable accessibilityRole="button" onPress={() => router.push(`/receipt/${paid.signature}` as Href)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: pressed ? theme.sunken : 'transparent' })}>
            <TokenIcon image={paid.image} symbol={paid.symbol} />
            <View style={{ flex: 1 }}><Text variant="bodyStrong" numberOfLines={1}>{paid.label}</Text><Text variant="callout" tone="secondary">{tokenAmount(paid.amount, paid.decimals)} {paid.symbol}</Text></View>
            <Text variant="bodyStrong" numeric>{fiat(Number(paid.fiatMinor) / 100, paid.currency, true)}</Text>
          </Pressable></View>)}</Card>
      </View>}
      {data && <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Data by CoinGecko API</Text>}
    </Screen>
    <Pocket>
      <Button title="Scan to pay" icon={ScanLine} onPress={() => router.push('/scan' as Href)} style={{ height: 62 }} />
    </Pocket>
  </View>
}

const noteHeight = 152, peek = 72

/** Notes overlap so each shows its name and worth. Touching one pulls it out to show what its market is like. */
function TokenNote({ token, rate, index, open, under, onPress }: { token: WalletToken; rate: number; index: number; open: boolean; under: boolean; onPress: () => void }) {
  const { currency } = useSettings()
  const usable = token.spendableUsd > 0
  const colors = usable ? noteInk(token.symbol, token.mint) : wornInk
  const market = token.liquidityUsd === null ? 'Sellers are paid in USDC, so it needs no swap.'
    : usable ? `${compactUsd(token.liquidityUsd)} of real money in its pools.` : `Only ${compactUsd(token.liquidityUsd)} of real money in its pools, too little to pay with.`
  return <Animated.View layout={LinearTransition.duration(220)} style={{ marginTop: index === 0 ? 0 : under ? 8 : peek - noteHeight }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${token.symbol}, ${fiat(token.valueUsd * rate, currency)}. ${market}`} onPress={onPress}>
      <Note mint={token.mint} symbol={token.symbol} image={token.image} title={fiat(token.valueUsd * rate, currency)} detail={tokenAmount(token.raw, token.decimals)} height={noteHeight} faded={!usable} style={{ boxShadow: '0 -3px 10px rgba(30, 4, 11, 0.35)' }}>
        {open && <Text variant="callout" style={{ color: colors.ink, maxWidth: '62%' }}>{market}</Text>}
      </Note>
    </Pressable>
  </Animated.View>
}
