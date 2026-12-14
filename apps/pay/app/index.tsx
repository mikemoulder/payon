import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { useQuery } from '@tanstack/react-query'
import { type Href, useFocusEffect, useRouter } from 'expo-router'
import { ScanLine, Settings2, Wallet } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api, type WalletToken } from '@/features/pay/api'
import { type Paid, readHistory } from '@/features/pay/history'
import { compactUsd, fiat, tokenAmount } from '@/features/pay/money'
import { useSettings } from '@/features/settings/settings'
import { Button, Card, Divider, Empty, Notice, Pill, Screen, SectionHeader, Text } from '@/features/ui/primitives'
import { radius, space, useTheme } from '@/features/ui/theme'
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

  return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.xl }}>
    <Header />
    <View style={{ flex: 1, justifyContent: 'center', gap: space.lg }}>
      <Text variant="display">Pay any bill{'\n'}with any token.</Text>
      <Text variant="body" tone="secondary" style={{ fontSize: 17, lineHeight: 25 }}>Scan a price in naira. PayOn finds the best token in your wallet to pay it with, and the seller receives exact USDC.</Text>
    </View>
    <View style={{ gap: space.md }}>
      {error ? <Notice tone="negative" title="Not connected" body={error} /> : null}
      <SeekerConnectButton enabled={!busy} onPress={() => void start()} style={{ height: 56 }} testID="connect" />
      <Button kind="secondary" title={practice ? 'Switch to real money' : 'Try it with practice money'} onPress={() => { setError(''); setNetwork(practice ? 'mainnet' : 'devnet') }} />
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>{practice ? 'Practice uses Solana devnet. Set your wallet app to Devnet first.' : 'Your keys stay in your wallet. PayOn never holds your money.'}</Text>
    </View>
  </View>
}

function Balance({ address }: { address: string }) {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { currency, network } = useSettings()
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
    <Screen tabs={false} refreshing={wallet.isRefetching} onRefresh={() => void refetch()} style={{ paddingBottom: insets.bottom + 120 }}>
      <Header />
      <View style={{ gap: space.sm }}>
        <Text variant="bodyStrong" tone="secondary">You can spend</Text>
        {data ? <Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1}>{fiat(data.spendableUsd * rate, currency)}</Text>
          : <View style={{ height: 52, width: 220, borderRadius: radius.md, backgroundColor: theme.sunken }} />}
        {data && locked > 0.01 && <Text variant="callout" tone="secondary">{fiat(locked * rate, currency)} more is in tokens too thinly traded to pay with.</Text>}
      </View>
      {wallet.isError && <Notice tone="negative" title="Your balance did not load" body={payErrorMessage(wallet.error, network === 'devnet').replace('before the payment was sent. Nothing was spent. ', 'while reading your wallet. ')} />}
      {data && Number(data.sol) < 60_000 && <Notice tone="pending" title="Add a little SOL" body="Solana charges a small network fee in SOL for every payment." />}
      {data && <View style={{ gap: space.lg }}>
        <SectionHeader title="Your tokens" />
        {data.tokens.length ? <Card padded={false}>{data.tokens.map((token, index) => <View key={token.mint}>{index > 0 && <Divider inset={70} />}<TokenRow token={token} rate={rate} /></View>)}</Card>
          : <Card><Empty icon={Wallet} title="Nothing to spend yet" body="Tokens you add to this wallet show up here with what they can buy." /></Card>}
        <Text variant="caption" tone="tertiary">Data by CoinGecko API</Text>
      </View>}
      {history.length > 0 && <View style={{ gap: space.lg }}>
        <SectionHeader title="Recent payments" />
        <Card padded={false}>{history.map((paid, index) => <View key={paid.signature}>{index > 0 && <Divider inset={70} />}
          <Pressable accessibilityRole="button" onPress={() => router.push(`/receipt/${paid.signature}` as Href)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: pressed ? theme.sunken : 'transparent' })}>
            <TokenIcon image={paid.image} symbol={paid.symbol} />
            <View style={{ flex: 1 }}><Text variant="bodyStrong" numberOfLines={1}>{paid.label}</Text><Text variant="callout" tone="secondary">{tokenAmount(paid.amount, paid.decimals)} {paid.symbol}</Text></View>
            <Text variant="bodyStrong" numeric>{fiat(Number(paid.fiatMinor) / 100, paid.currency, true)}</Text>
          </Pressable></View>)}</Card>
      </View>}
    </Screen>
    <View style={{ position: 'absolute', left: space.xl, right: space.xl, bottom: insets.bottom + space.xl }}>
      <Button title="Scan to pay" icon={ScanLine} onPress={() => router.push('/scan' as Href)} style={{ height: 62 }} />
    </View>
  </View>
}

function TokenRow({ token, rate }: { token: WalletToken; rate: number }) {
  const { currency } = useSettings()
  const usable = token.spendableUsd > 0
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, opacity: usable ? 1 : 0.6 }}>
    <TokenIcon image={token.image} symbol={token.symbol} />
    <View style={{ flex: 1 }}>
      <Text variant="bodyStrong" numberOfLines={1}>{token.symbol}</Text>
      <Text variant="callout" tone="secondary" numberOfLines={1}>{tokenAmount(token.raw, token.decimals)}</Text>
    </View>
    <View style={{ alignItems: 'flex-end' }}>
      <Text variant="bodyStrong" numeric>{fiat(token.valueUsd * rate, currency)}</Text>
      {token.liquidityUsd !== null && <Text variant="callout" tone={usable ? 'secondary' : 'pending'}>{usable ? `${compactUsd(token.liquidityUsd)} liquidity` : `Only ${compactUsd(token.liquidityUsd)} liquidity`}</Text>}
    </View>
  </View>
}
