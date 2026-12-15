import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { type Href, useFocusEffect, useRouter } from 'expo-router'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Copy, Plus, ScanLine, Settings2, Wallet } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ConnectButton } from '@/components/connect-button'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import type { WalletToken } from '@/features/pay/api'
import { type Paid, readHistory } from '@/features/pay/history'
import { fiat, short, tokenAmount } from '@/features/pay/money'
import { useWallet } from '@/features/pay/use-wallet'
import { useSettings } from '@/features/settings/settings'
import { BottomBar, Button, Card, Empty, type Icon, Notice, Pill, Screen, Text } from '@/features/ui/primitives'
import { radius, space, useTheme } from '@/features/ui/theme'
import { TokenRow } from '@/features/ui/token-row'
import { payErrorMessage } from '@/features/wallet/wallet-errors'

export default function Home() {
  const { account, restored } = useSeekerWallet()
  if (!restored) return <View style={{ flex: 1 }} />
  return account ? <Balance address={account.address} /> : <Welcome />
}

function SettingsButton() {
  const theme = useTheme()
  const router = useRouter()
  return <Pressable accessibilityRole="button" accessibilityLabel="Settings" hitSlop={10} onPress={() => router.push('/settings' as Href)}
    style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
    <Settings2 size={20} color={theme.ink} strokeWidth={2} />
  </Pressable>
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

  return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + space.md, paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.lg }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Wordmark />
      <SettingsButton />
    </View>
    <View style={{ flex: 1, justifyContent: 'center', gap: space.xxl }}>
      <View style={{ gap: space.md, alignItems: 'center' }}>
        {practice && <Pill label="Practice money" tone="pending" align="center" />}
        <Text variant="display" style={{ textAlign: 'center', fontSize: 44, lineHeight: 48 }}>Pay any bill with any token</Text>
        <Text variant="body" tone="secondary" style={{ textAlign: 'center', fontSize: 17, lineHeight: 25, maxWidth: 320 }}>Scan a seller’s code and pay with whatever is in your wallet. The seller gets exact USDC.</Text>
      </View>
      <Sample />
    </View>
    <View style={{ gap: space.md }}>
      {error ? <Notice tone="negative" title="Not connected" body={error} /> : null}
      <ConnectButton busy={busy} onPress={() => void start()} />
      <Button kind="ghost" size="md" title={practice ? 'Switch to real money' : 'Try it with practice money'} onPress={() => { setError(''); setNetwork(practice ? 'mainnet' : 'devnet') }} />
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>{practice ? 'Practice uses Solana devnet. Set your wallet app to Devnet first.' : 'Your keys stay in your wallet. PayOn never holds your money.'}</Text>
    </View>
  </View>
}

function Wordmark() {
  const theme = useTheme()
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}><Text variant="headline" tone="inverse" style={{ fontSize: 18 }}>P</Text></View>
    <Text variant="headline" style={{ fontSize: 20 }}>PayOn</Text>
  </View>
}

/** What a bill looks like to the customer: three tokens, one price. */
function Sample() {
  const theme = useTheme()
  const rows: [string, string, string][] = [['BONK', '2,824,850 BONK', 'Best'], ['SOL', '0.0868 SOL', ''], ['USDC', '5 USDC', '']]
  return <View accessible accessibilityLabel="Example: a $5 bill can be paid with BONK, SOL or USDC." style={{ gap: space.sm }}>
    <Text variant="callout" tone="secondary" style={{ textAlign: 'center', marginBottom: space.xs }}>A $5 bill, three ways to pay it</Text>
    {rows.map(([symbol, amount, tag]) => <View key={symbol} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 12, borderRadius: radius.md, backgroundColor: theme.surface, borderWidth: 1.5, borderColor: tag ? theme.ink : 'transparent' }}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}><Text variant="bodyStrong" tone="inverse">{symbol[0]}</Text></View>
      <Text variant="bodyStrong" style={{ flex: 1 }}>{symbol}</Text>
      {tag ? <Pill label={tag} tone="positive" /> : null}
      <Text variant="bodyStrong" numeric>{amount}</Text>
    </View>)}
  </View>
}

function Balance({ address }: { address: string }) {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { currency, network } = useSettings()
  const [history, setHistory] = useState<Paid[]>([])
  const [copied, setCopied] = useState(false)
  const wallet = useWallet()
  const { refetch } = wallet
  useFocusEffect(useCallback(() => {
    void refetch()
    void readHistory().then((all) => setHistory(all.filter((p) => p.network === network && p.wallet === address).slice(0, 3)))
  }, [refetch, network, address]))

  const data = wallet.data
  const rate = data?.perUsd[currency] ?? 0
  const practice = network === 'devnet'
  const copy = () => { void Clipboard.setStringAsync(address); void Haptics.selectionAsync().catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 1600) }

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen refreshing={wallet.isRefetching} onRefresh={() => void refetch()} style={{ paddingBottom: insets.bottom + 120 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Copy wallet address ${address}`} onPress={copy}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: pressed ? theme.raised : theme.surface })}>
          <Wallet size={16} color={theme.ink} />
          <Text variant="callout" numeric>{copied ? 'Address copied' : short(address)}</Text>
          {!copied && <Copy size={14} color={theme.secondary} />}
        </Pressable>
        <SettingsButton />
      </View>

      <View style={{ alignItems: 'center', gap: space.xs, paddingTop: space.lg }}>
        <Text variant="bodyStrong" tone="secondary">{practice ? 'Practice balance' : 'Total balance'}</Text>
        {data ? <Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1} style={{ textAlign: 'center' }}>{fiat(data.totalUsd * rate, currency, true)}</Text>
          : <View style={{ height: 60, width: 200, borderRadius: radius.md, backgroundColor: theme.surface }} />}
        {data && data.totalUsd - data.spendableUsd > 0.01 && <Text variant="callout" tone="secondary" numeric>{fiat(data.spendableUsd * rate, currency, true)} ready to pay with</Text>}
        {practice && <View style={{ marginTop: space.xs }}><Pill label="Practice money" tone="pending" /></View>}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xxl }}>
        <Action icon={ArrowDownLeft} label="Deposit" onPress={() => router.push('/deposit' as Href)} />
        <Action icon={ArrowUpRight} label="Withdraw" onPress={() => router.push('/withdraw' as Href)} />
        <Action icon={ArrowLeftRight} label="Swap" onPress={() => router.push('/swap' as Href)} />
      </View>

      {wallet.isError && <Notice tone="negative" title="Your balance did not load" body={payErrorMessage(wallet.error, practice).replace('before the payment was sent. Nothing was spent. ', 'while reading your wallet. ')} />}
      {data && Number(data.sol) < 60_000 && <Notice tone="pending" title="Add a little SOL" body="Solana charges a small network fee in SOL for every payment." />}

      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="headline">Tokens</Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/import' as Href)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: pressed ? theme.raised : theme.surface })}>
            <Plus size={15} color={theme.ink} strokeWidth={2.4} /><Text variant="callout">Import</Text>
          </Pressable>
        </View>
        {!data && !wallet.isError && [0, 1, 2].map((i) => <View key={i} style={{ height: 72, borderRadius: radius.md, backgroundColor: theme.surface }} />)}
        {data && (data.tokens.length ? data.tokens.map((token) => <Holding key={token.mint} token={token} rate={rate} />)
          : <Card><Empty icon={Wallet} title="Nothing here yet" body="Deposit tokens to this wallet and they show up here with what they are worth." /></Card>)}
      </View>

      {history.length > 0 && <View style={{ gap: space.md }}>
        <Text variant="headline">Recent payments</Text>
        {history.map((paid) => <TokenRow key={paid.signature} image={paid.image} symbol={paid.symbol} title={paid.label} subtitle={`${tokenAmount(paid.amount, paid.decimals)} ${paid.symbol}`}
          value={fiat(Number(paid.fiatMinor) / 100, paid.currency, true)} detail={new Date(paid.at).toLocaleDateString('en', { day: 'numeric', month: 'short' })} onPress={() => router.push(`/receipt/${paid.signature}` as Href)} />)}
      </View>}
      {data && <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Prices by CoinGecko API</Text>}
    </Screen>
    <BottomBar>
      <Button title="Scan to pay" icon={ScanLine} onPress={() => router.push('/scan' as Href)} style={{ height: 58 }} />
    </BottomBar>
  </View>
}

function Action({ icon: IconComponent, label, onPress }: { icon: Icon; label: string; onPress: () => void }) {
  const theme = useTheme()
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { void Haptics.selectionAsync().catch(() => undefined); onPress() }} style={({ pressed }) => ({ alignItems: 'center', gap: space.sm, opacity: pressed ? 0.7 : 1 })}>
    <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}><IconComponent size={24} color={theme.inverse} strokeWidth={2.2} /></View>
    <Text variant="callout">{label}</Text>
  </Pressable>
}

function Holding({ token, rate }: { token: WalletToken; rate: number }) {
  const { currency } = useSettings()
  const unpriced = token.valueUsd === 0 && token.raw !== '0'
  const note = token.imported && unpriced ? 'No price yet' : token.liquidityUsd !== null && token.spendableUsd === 0 && token.valueUsd > 0 ? 'Too thinly traded to pay' : token.imported ? 'Imported' : token.name
  return <TokenRow image={token.image} symbol={token.symbol} title={token.symbol} subtitle={note}
    value={unpriced ? '—' : fiat(token.valueUsd * rate, currency, true)} detail={tokenAmount(token.raw, token.decimals)} />
}
