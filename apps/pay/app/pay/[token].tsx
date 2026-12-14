import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { type Href, useLocalSearchParams, useRouter } from 'expo-router'
import { ChevronDown, CircleCheck, Clock, ShieldX } from 'lucide-react-native'
import { type ComponentRef, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import Animated, { SlideInUp, useAnimatedStyle, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ConnectButton } from '@/components/connect-button'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api, ApiError, type Bill, type Option, type Options, type Receipt } from '@/features/pay/api'
import { type Paid, remember } from '@/features/pay/history'
import { compactUsd, fiat, tokenAmount } from '@/features/pay/money'
import { ReceiptCard } from '@/features/pay/receipt-card'
import { useSettings } from '@/features/settings/settings'
import { Note } from '@/features/ui/note'
import { Pocket } from '@/features/ui/pocket'
import { Button, Card, Divider, Empty, Loading, Notice, Pill, Screen, Text } from '@/features/ui/primitives'
import { noteInk, space, useTheme } from '@/features/ui/theme'
import { TokenIcon } from '@/features/ui/token-icon'
import { TopBar } from '@/features/ui/top-bar'
import { online } from '@/features/wallet/after-wallet'
import { payErrorMessage } from '@/features/wallet/wallet-errors'

type Step = 'choose' | 'preparing' | 'signing' | 'sending' | 'confirming' | 'unknown' | 'done'
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export default function Pay() {
  const { token } = useLocalSearchParams<{ token: string }>()
  const { network, setNetwork } = useSettings()
  const state = useQuery({ queryKey: ['bill', token], queryFn: () => api.bill(token), staleTime: Infinity })
  const billNetwork = state.data?.bill.network
  // The bill decides which money is used, so a practice bill can never spend real tokens.
  useEffect(() => { if (billNetwork && billNetwork !== network) setNetwork(billNetwork) }, [billNetwork, network, setNetwork])

  if (state.isError) return <Screen><TopBar title="Bill" /><Notice tone="negative" title="This bill did not open" body={state.error instanceof ApiError ? state.error.message : 'Check your connection and try again.'} action={<Button size="md" kind="secondary" title="Try again" onPress={() => void state.refetch()} style={{ marginTop: space.sm }} />} /></Screen>
  if (!state.data || billNetwork !== network) return <Loading />
  if (state.data.status === 'expired') return <Screen><TopBar title="Bill" /><Empty icon={Clock} title="This bill has expired" body="Exchange rates move, so a bill lasts 15 minutes. Ask the seller for a new one." /></Screen>
  if (state.data.status !== 'open') return <Screen><TopBar title="Bill" /><Empty icon={CircleCheck} title="This bill is already paid" body="You do not need to pay it again." /></Screen>
  return <Checkout token={token} bill={state.data.bill} />
}

function Checkout({ token, bill }: { token: string; bill: Bill }) {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const { account, connect, signTransaction } = useSeekerWallet()
  const [chosen, setChosen] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('choose')
  const [error, setError] = useState('')
  const [paid, setPaid] = useState<Paid | null>(null)
  const [showRefused, setShowRefused] = useState(false)
  const busy = useRef(false)
  const practice = bill.network === 'devnet'
  const address = account?.address
  const price = fiat(Number(bill.fiatMinor) / 100, bill.currency, true)

  // Prices move, so the choice is refreshed while the customer is still deciding.
  const choices = useQuery({ queryKey: ['options', token, address], queryFn: () => api.options(token, address!), enabled: Boolean(address) && step === 'choose', refetchInterval: 25_000, staleTime: 0 })
  const options = choices.data?.options ?? []
  const pick = options.find((option) => option.mint === chosen) ?? options[0]

  async function finish(option: Option, receipt: Receipt) {
    const record: Paid = { signature: receipt.signature, network: bill.network, wallet: receipt.payer, label: bill.label, currency: bill.currency, fiatMinor: bill.fiatMinor, usdc: bill.usdc, rate: bill.rate,
      symbol: option.symbol, image: option.image, amount: receipt.paidWith.amount, decimals: receipt.paidWith.decimals, at: receipt.at ?? Date.now() }
    await remember(record).catch(() => undefined)
    void queryClient.invalidateQueries({ queryKey: ['wallet'] })
    setPaid(record); setStep('done')
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
  }

  /** The chain has the last word: a payment counts only when the bill itself reads as paid. */
  async function settle(option: Option, seconds: number) {
    const until = Date.now() + seconds * 1000
    while (Date.now() < until) {
      const state = await online(() => api.bill(token)).catch(() => null)
      if (state?.receipt) { await finish(option, state.receipt); return true }
      await wait(1500)
    }
    return false
  }

  async function pay(option: Option) {
    if (busy.current || !address) return
    busy.current = true; setError('')
    let signed: string | null = null
    try {
      setStep('preparing')
      const built = await api.build(token, address, option.mint)
      setStep('signing')
      signed = await signTransaction(built.transaction)
      setStep('sending')
      const bytes = signed
      await online(() => api.submit(token, address, bytes))
      setStep('confirming')
      if (!(await settle(built.option, 60))) setStep('unknown')
    } catch (cause) {
      if (!signed || (cause instanceof ApiError && cause.status < 500 && cause.code !== 'in_progress')) {
        setError(payErrorMessage(cause, practice)); setStep('choose'); void choices.refetch()
      } else {
        // The connection dropped after signing, so the payment may have gone through. Ask the chain before saying anything.
        setStep('confirming')
        if (!(await settle(option, 45))) setStep('unknown')
      }
    } finally { busy.current = false }
  }

  if (step === 'done' && paid) return <Screen style={{ paddingTop: insets.top }}>
    <Animated.View entering={SlideInUp.duration(620)}><ReceiptCard paid={paid} /></Animated.View>
    <Button title="Done" onPress={() => router.dismissTo('/' as Href)} />
  </Screen>

  if (step === 'unknown') return <Screen><TopBar title={bill.label} />
    <Notice tone="pending" title="Still waiting for the network" body="Your payment was signed but is not confirmed yet. Do not pay again until you have checked the bill." />
    <Button title="Check the bill" onPress={() => { setStep('confirming'); void settle(pick, 30).then((ok) => { if (!ok) setStep('unknown') }) }} />
    <Button kind="secondary" title="Close" onPress={() => router.dismissTo('/' as Href)} />
  </Screen>

  if (step !== 'choose') {
    const words: Record<string, [string, string]> = { preparing: ['Checking the price', 'Doing a test run before your wallet opens'], signing: ['Approve in your wallet', 'Your wallet shows what leaves your account'], sending: ['Sending the payment', 'Keep PayOn open'], confirming: ['Confirming on Solana', 'This usually takes a few seconds'] }
    return <View accessibilityLiveRegion="polite" style={{ flex: 1, backgroundColor: theme.background }}>
      {pick && <HandOver option={pick} step={step} label={bill.label} />}
      <View style={{ alignItems: 'center', gap: space.sm, paddingHorizontal: space.xxl, paddingBottom: insets.bottom + 90 }}>
        <Text variant="title" style={{ textAlign: 'center' }}>{words[step][0]}</Text><Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>{words[step][1]}</Text>
        <ActivityIndicator color={theme.action} style={{ marginTop: space.md }} />
      </View>
    </View>
  }

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen style={{ paddingBottom: insets.bottom + 150 }}>
      <TopBar title={bill.label} />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1}>{price}</Text>
        <Text variant="callout" tone="secondary" numeric>{bill.label} receives {tokenAmount(bill.usdc, 6)} USDC</Text>
        {practice && <Pill label="Practice money" tone="pending" align="center" />}
      </View>
      {error ? <Notice tone="negative" title="Not paid" body={error} /> : null}
      {!account && <View style={{ gap: space.md }}><Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>Connect a wallet to see what you can pay with.</Text><ConnectButton onPress={() => { setError(''); connect().catch((cause) => setError(payErrorMessage(cause, practice))) }} /></View>}
      {account && choices.isLoading && <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxl }}><ActivityIndicator color={theme.action} /><Text variant="bodyStrong">Comparing your tokens</Text><Text variant="callout" tone="secondary" style={{ textAlign: 'center' }}>Price, liquidity and recent trades</Text></Card>}
      {account && choices.isError && !choices.data && <Notice tone="negative" title="Your tokens did not load" body={payErrorMessage(choices.error, practice).replace('before the payment was sent. Nothing was spent. ', 'while reading prices. ')} action={<Button size="md" kind="secondary" title="Try again" onPress={() => void choices.refetch()} style={{ marginTop: space.sm }} />} />}
      {choices.data && <Choices data={choices.data} bill={bill} pick={pick} onPick={setChosen} showRefused={showRefused} onToggle={() => setShowRefused((v) => !v)} practice={practice} />}
    </Screen>
    {pick && choices.data && <Pocket>
      <Button title={`Pay ${price} with ${pick.symbol}`} disabled={!choices.data.fee.enough} onPress={() => void pay(pick)} style={{ height: 62 }} />
    </Pocket>}
  </View>
}

function Choices({ data, bill, pick, onPick, showRefused, onToggle, practice }: { data: Options; bill: Bill; pick?: Option; onPick: (mint: string) => void; showRefused: boolean; onToggle: () => void; practice: boolean }) {
  const theme = useTheme()
  const perUsd = bill.rate
  const fee = (Number(data.fee.lamports) / 1e9).toFixed(data.fee.opensSellerAccount ? 4 : 5)
  return <>
    {!data.options.length && <Notice tone="pending" title={practice ? 'You need test USDC' : 'Nothing in this wallet can pay this bill'} body={practice ? 'Get free devnet USDC at faucet.circle.com, then come back.' : 'Below is what PayOn checked and why each token was refused.'} />}
    {!data.fee.enough && <Notice tone="pending" title="Add a little SOL" body={`This payment needs about ${fee} SOL for network costs.`} />}
    {pick && <Notes options={data.options} pick={pick} onPick={onPick} />}
    {pick && <View style={{ gap: space.md }}>
      <Fact label="The most you could pay" value={`${tokenAmount(pick.maximum, pick.decimals)} ${pick.symbol}`} />
      <Fact label="Against the market price" value={cost(pick.cost)} />
      {pick.liquidityUsd !== null && <Fact label="Real money in its pools" value={compactUsd(pick.liquidityUsd)} />}
      {pick.tradesLastHour !== null && <Fact label="Trades in the last hour" value={pick.tradesLastHour.toLocaleString('en')} />}
    </View>}
    {data.refusals.length > 0 && <View style={{ gap: space.md }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showRefused || !data.options.length }} onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
        <ShieldX size={18} color={theme.secondary} /><Text variant="bodyStrong" tone="secondary" style={{ flex: 1 }}>{data.refusals.length === 1 ? '1 token' : `${data.refusals.length} tokens`} PayOn would not use</Text>{data.options.length > 0 && <ChevronDown size={18} color={theme.secondary} style={{ transform: [{ rotate: showRefused ? '180deg' : '0deg' }] }} />}
      </Pressable>
      {(showRefused || !data.options.length) && <Card padded={false}>{data.refusals.map((refusal, index) => <View key={refusal.mint}>{index > 0 && <Divider inset={70} />}
        <View style={{ flexDirection: 'row', gap: space.md, padding: space.lg }}><TokenIcon image={refusal.image} symbol={refusal.symbol} /><View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}><Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{refusal.symbol}</Text><Text variant="callout" tone="secondary" numeric>{fiat(refusal.valueUsd * perUsd, bill.currency)}</Text></View>
          <Text variant="callout" tone="secondary">{refusal.reason}</Text></View></View></View>)}</Card>}
    </View>}
    <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>{`Network costs about ${fee} SOL${data.fee.opensSellerAccount ? ', which includes opening the seller’s USDC account' : ''}. Data by CoinGecko API.`}</Text>
  </>
}

function Fact({ label, value }: { label: string; value: string }) {
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.lg }}><Text variant="body" tone="secondary">{label}</Text><Text variant="bodyStrong" numeric style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text></View>
}

/** The notes this bill can be paid with, best first. Swipe or touch one to choose it. */
function Notes({ options, pick, onPick }: { options: Option[]; pick: Option; onPick: (mint: string) => void }) {
  const { width } = useWindowDimensions()
  const list = useRef<ComponentRef<typeof ScrollView>>(null)
  const note = options.length > 1 ? width - space.xl * 2 - 36 : width - space.xl * 2, step = note + space.md
  function choose(index: number) {
    const option = options[Math.max(0, Math.min(options.length - 1, index))]
    if (option.mint === pick.mint) return
    void Haptics.selectionAsync().catch(() => undefined)
    onPick(option.mint)
  }
  return <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} snapToInterval={step} decelerationRate="fast" accessibilityRole="radiogroup" style={{ marginHorizontal: -space.xl }} contentContainerStyle={{ paddingHorizontal: space.xl, gap: space.md }}
    onMomentumScrollEnd={(event) => choose(Math.round(event.nativeEvent.contentOffset.x / step))}>
    {options.map((option, index) => {
      const colors = noteInk(option.symbol, option.mint), selected = option.mint === pick.mint
      return <Pressable key={option.mint} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => { choose(index); list.current?.scrollTo({ x: index * step }) }} style={{ width: note }}>
        <Note mint={option.mint} symbol={option.symbol} image={option.image} title="" detail={option.name} height={190}>
          {index === 0 && options.length > 1 && <Text variant="callout" style={{ color: colors.ink }}>Best for this bill</Text>}
          <Text variant="display" numeric numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.ink, fontSize: 38, lineHeight: 46 }}>{tokenAmount(option.expected, option.decimals)}</Text>
        </Note>
      </Pressable>
    })}
  </ScrollView>
}

const handed = { preparing: 0.06, signing: 0.3, sending: 0.66, confirming: 0.9 } as Record<Step, number>

/** The note goes across the counter as the payment moves: held while the wallet is asked, gone once it is sent. */
function HandOver({ option, step, label }: { option: Option; step: Step; label: string }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const colors = noteInk(option.symbol, option.mint), height = 190, given = handed[step] ?? 0
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: withTiming(-given * height, { duration: 700 }) }] }), [given])
  return <View style={{ flex: 1, justifyContent: 'center', paddingTop: insets.top, paddingHorizontal: space.xxl }}>
    <Text variant="bodyStrong" tone="secondary" style={{ textAlign: 'center', marginBottom: space.md }}>{label}</Text>
    <View style={{ height: 12, marginHorizontal: -space.sm, borderRadius: 6, backgroundColor: theme.sunken, borderBottomWidth: 2, borderBottomColor: theme.stitch }} />
    <View style={{ height: height + 8, overflow: 'hidden' }}>
      <Animated.View style={slide}><Note mint={option.mint} symbol={option.symbol} image={option.image} title="" detail={option.name} height={height}>
        <Text variant="display" numeric numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.ink, fontSize: 38, lineHeight: 46 }}>{tokenAmount(option.expected, option.decimals)}</Text>
      </Note></Animated.View>
    </View>
  </View>
}

/** The swap's cost against CoinGecko's price. A small negative means the route beats the quoted price. */
function cost(value: number) {
  if (value === 0) return 'No swap needed'
  if (Math.abs(value) < 0.0005) return 'At market price'
  return value < 0 ? `${(-value * 100).toFixed(1)}% under market` : `${(value * 100).toFixed(1)}% swap cost`
}
