import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { type Href, useLocalSearchParams, useRouter } from 'expo-router'
import { ArrowDown, ChevronDown, CircleCheck, Clock, ShieldX } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, View } from 'react-native'
import Animated, { FadeIn, FadeInDown, FadeInLeft, FadeInRight, LinearTransition } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ConnectButton } from '@/components/connect-button'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api, ApiError, type Bill, type Option, type Options, type Receipt } from '@/features/pay/api'
import { type Paid, remember } from '@/features/pay/history'
import { compactUsd, fiat, short, tokenAmount } from '@/features/pay/money'
import { ReceiptCard } from '@/features/pay/receipt-card'
import { useSettings } from '@/features/settings/settings'
import { BottomBar, Button, Card, Empty, Line, Loading, Notice, Pill, Screen, Text } from '@/features/ui/primitives'
import { Steps } from '@/features/ui/steps'
import { radius, space, useTheme } from '@/features/ui/theme'
import { TokenIcon } from '@/features/ui/token-icon'
import { TokenRow } from '@/features/ui/token-row'
import { TopBar } from '@/features/ui/top-bar'
import { clockTime, useNow } from '@/features/ui/use-now'
import { online } from '@/features/wallet/after-wallet'
import { payErrorMessage } from '@/features/wallet/wallet-errors'

type Step = 'summary' | 'choose' | 'review' | 'preparing' | 'signing' | 'sending' | 'confirming' | 'unknown' | 'done'
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
/** The swap price on the review screen is fetched again this often while the customer reads it. */
const liveEvery = 10_000

export default function Pay() {
  const { token } = useLocalSearchParams<{ token: string }>()
  const { network, setNetwork } = useSettings()
  const state = useQuery({ queryKey: ['bill', token], queryFn: () => api.bill(token), staleTime: Infinity })
  const billNetwork = state.data?.bill.network
  // The bill decides which money is used, so a practice bill can never spend real tokens.
  useEffect(() => { if (billNetwork && billNetwork !== network) setNetwork(billNetwork) }, [billNetwork, network, setNetwork])

  if (state.isError) return <Screen><TopBar title="Payment" /><Notice tone="negative" title="This bill did not open" body={state.error instanceof ApiError ? state.error.message : 'Check your connection and try again.'} action={<Button size="md" kind="secondary" title="Try again" onPress={() => void state.refetch()} style={{ marginTop: space.sm }} />} /></Screen>
  if (!state.data || billNetwork !== network) return <Loading />
  if (state.data.status === 'expired') return <Screen><TopBar title="Payment" /><Empty icon={Clock} title="This bill has expired" body="Exchange rates move, so a bill lasts 15 minutes. Ask the seller for a new one." /></Screen>
  if (state.data.status !== 'open') return <Screen><TopBar title="Payment" /><Empty icon={CircleCheck} title="This bill is already paid" body="You do not need to pay it again." /></Screen>
  return <Checkout token={token} bill={state.data.bill} />
}

const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

function Checkout({ token, bill }: { token: string; bill: Bill }) {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const { account, connect, signTransaction } = useSeekerWallet()
  const [chosen, setChosen] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('summary')
  const [error, setError] = useState('')
  const [paid, setPaid] = useState<Paid | null>(null)
  const busy = useRef(false)
  const now = useNow()
  // Forward steps come in from the right, going back from the left.
  const [back, setBack] = useState(false)
  const move = (next: Step) => { const order: Step[] = ['summary', 'choose', 'review']; setBack(order.indexOf(next) < order.indexOf(step)); setStep(next) }
  const enter = (back ? FadeInLeft : FadeInRight).duration(260)
  const practice = bill.network === 'devnet'
  const address = account?.address
  const price = fiat(Number(bill.fiatMinor) / 100, bill.currency, true)
  const left = bill.expiresAt - now

  // Prices move: the list refreshes while the customer chooses, and the chosen swap is re-quoted every few seconds on review.
  const live = step === 'choose' || step === 'review' || step === 'summary'
  const choices = useQuery({ queryKey: ['options', token, address], queryFn: () => api.options(token, address!), enabled: Boolean(address) && live, refetchInterval: step === 'review' ? liveEvery : 25_000, staleTime: 0 })
  const options = choices.data?.options ?? []
  const pick = options.find((option) => option.mint === chosen)

  async function finish(option: Option, receipt: Receipt) {
    const record: Paid = { signature: receipt.signature, network: bill.network, wallet: receipt.payer, label: bill.label, currency: bill.currency, fiatMinor: bill.fiatMinor, usdc: bill.usdc, rate: bill.rate,
      symbol: option.symbol, image: option.image, amount: receipt.paidWith.amount, decimals: receipt.paidWith.decimals, at: receipt.at ?? clockTime() }
    await remember(record).catch(() => undefined)
    void queryClient.invalidateQueries({ queryKey: ['wallet'] })
    setPaid(record); setStep('done')
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
  }

  /** The chain has the last word: a payment counts only when the bill itself reads as paid. */
  async function settle(option: Option, seconds: number) {
    const until = clockTime() + seconds * 1000
    while (clockTime() < until) {
      const state = await online(() => api.bill(token)).catch(() => null)
      if (state?.receipt) { await finish(option, state.receipt); return true }
      await wait(1500)
    }
    return false
  }

  /** One approval does everything: the swap and the payment are a single transaction. */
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
        setError(payErrorMessage(cause, practice)); setStep('review'); void choices.refetch()
      } else {
        // The connection dropped after signing, so the payment may have gone through. Ask the chain before saying anything.
        setStep('confirming')
        if (!(await settle(option, 45))) setStep('unknown')
      }
    } finally { busy.current = false }
  }

  if (step === 'done' && paid) return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen style={{ paddingBottom: insets.bottom + 110, flexGrow: 1, justifyContent: 'center' }}>
      <Animated.View entering={FadeIn.duration(400)}><ReceiptCard paid={paid} /></Animated.View>
    </Screen>
    <BottomBar><Button title="Done" onPress={() => router.dismissTo('/' as Href)} /></BottomBar>
  </View>

  if (step === 'unknown') return <Screen><TopBar title={bill.label} />
    <Notice tone="pending" title="Still waiting for the network" body="Your payment was signed but is not confirmed yet. Do not pay again until you have checked the bill." />
    <Button title="Check the bill" onPress={() => { setStep('confirming'); void settle(pick ?? options[0], 30).then((ok) => { if (!ok) setStep('unknown') }) }} />
    <Button kind="secondary" title="Close" onPress={() => router.dismissTo('/' as Href)} />
  </Screen>

  if (step === 'preparing' || step === 'signing' || step === 'sending' || step === 'confirming') return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + space.xxl, paddingHorizontal: space.xl }}>
    <View style={{ flex: 1, justifyContent: 'center', gap: 40 }}>
      <View style={{ alignItems: 'center', gap: space.sm }}>
        {pick && <TokenIcon image={pick.image} symbol={pick.symbol} size={56} />}
        <Text variant="bodyStrong" tone="secondary" style={{ marginTop: space.sm }}>Paying {bill.label}</Text>
        <Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1}>{price}</Text>
        {pick && <Text variant="callout" tone="secondary" numeric>with {tokenAmount(pick.expected, pick.decimals)} {pick.symbol}</Text>}
      </View>
      <Card style={{ padding: space.xl }}>
        <Steps current={step} steps={[['preparing', 'Checking the price'], ['signing', 'Approve in your wallet'], ['sending', pick?.symbol === 'USDC' ? 'Sending USDC' : `Swapping ${pick?.symbol ?? ''} and paying`], ['confirming', 'Confirming on Solana']]} />
      </Card>
    </View>
    <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', paddingBottom: insets.bottom + space.xl }}>{step === 'signing' ? 'Your wallet shows exactly what leaves your account.' : 'Keep PayOn open.'}</Text>
  </View>

  const header = <View style={{ alignItems: 'center', gap: 6 }}>
    <Text variant="bodyStrong" tone="secondary">{bill.label}</Text>
    <Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1}>{price}</Text>
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      {practice && <Pill label="Practice money" tone="pending" />}
      <Pill label={left > 0 ? `Expires in ${clock(left)}` : 'Expired'} tone={left < 120_000 ? 'negative' : 'neutral'} />
    </View>
  </View>

  if (step === 'summary') return <Animated.View key="summary" entering={enter} style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen style={{ paddingBottom: insets.bottom + 120 }}>
      <TopBar title="Payment summary" />
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs }}><Text variant="title" tone="inverse">{bill.label.slice(0, 1).toUpperCase()}</Text></View>
        {header}
      </View>
      <Card style={{ paddingVertical: space.xs }}>
        <Line label="Pay to" value={bill.label} />
        <Line label="Amount" value={price} />
        <Line label="Seller receives" value={`${tokenAmount(bill.usdc, 6)} USDC`} />
        <Line label="Exchange rate" value={`1 USDC = ${fiat(bill.rate, bill.currency, true)}`} />
        <Line label="Seller’s wallet" value={short(bill.recipient)} />
        <Line label="Network" value={practice ? 'Solana devnet' : 'Solana'} last />
      </Card>
      {error ? <Notice tone="negative" title="Not connected" body={error} /> : null}
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Rate by CoinGecko API. PayOn swaps whatever token you choose into exact USDC in the same transaction.</Text>
    </Screen>
    <BottomBar>
      {account ? <Button title="Choose a token to pay with" disabled={left <= 0} onPress={() => move('choose')} />
        : <ConnectButton onPress={() => { setError(''); connect().then(() => move('choose')).catch((cause) => setError(payErrorMessage(cause, practice))) }} />}
    </BottomBar>
  </Animated.View>

  if (step === 'choose') return <Animated.View key="choose" entering={enter} style={{ flex: 1 }}><Screen>
    <TopBar title="Pay with" onBack={() => move('summary')} />
    {header}
    {choices.isLoading && <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxl }}><ActivityIndicator color={theme.ink} /><Text variant="bodyStrong">Checking your tokens</Text><Text variant="callout" tone="secondary" style={{ textAlign: 'center' }}>Live price, real liquidity and an exact swap quote for each one</Text></Card>}
    {choices.isError && !choices.data && <Notice tone="negative" title="Your tokens did not load" body={payErrorMessage(choices.error, practice).replace('before the payment was sent. Nothing was spent. ', 'while reading prices. ')} action={<Button size="md" kind="secondary" title="Try again" onPress={() => void choices.refetch()} style={{ marginTop: space.sm }} />} />}
    {choices.data && <Choices data={choices.data} bill={bill} practice={practice} onPick={(mint) => { void Haptics.selectionAsync().catch(() => undefined); setChosen(mint); setError(''); move('review') }} />}
  </Screen></Animated.View>

  // Review: the live swap summary for the chosen token.
  const fee = choices.data ? (Number(choices.data.fee.lamports) / 1e9).toFixed(choices.data.fee.opensSellerAccount ? 4 : 5) : null
  const age = choices.dataUpdatedAt ? Math.max(0, Math.ceil((choices.dataUpdatedAt + liveEvery - now) / 1000)) : 0
  const swap = pick && pick.symbol !== 'USDC' && pick.liquidityUsd !== null
  return <Animated.View key="review" entering={enter} style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen style={{ paddingBottom: insets.bottom + 120 }}>
      <TopBar title={swap ? 'Swap and pay' : 'Review payment'} onBack={() => move('choose')} />
      {!pick && choices.data && <Notice tone="pending" title="That token can no longer pay this bill" body="Its price or market moved. Choose another." action={<Button size="md" kind="secondary" title="Choose another" onPress={() => move('choose')} style={{ marginTop: space.sm }} />} />}
      {pick && <>
        <View style={{ gap: space.sm }}>
          <Side label="You pay" image={pick.image} symbol={pick.symbol} amount={tokenAmount(pick.expected, pick.decimals)} note={swap ? `at most ${tokenAmount(pick.maximum, pick.decimals)}` : undefined} />
          <View style={{ alignItems: 'center', marginVertical: -space.xl, zIndex: 1 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.ink, borderWidth: 4, borderColor: theme.background, alignItems: 'center', justifyContent: 'center' }}><ArrowDown size={18} color={theme.inverse} strokeWidth={2.6} /></View>
          </View>
          <Side label={`${bill.label} gets`} image={null} symbol="USDC" amount={tokenAmount(bill.usdc, 6)} note={price} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm }}>
          {choices.isFetching ? <ActivityIndicator size="small" color={theme.secondary} /> : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.ink }} />}
          <Text variant="caption" tone="secondary">{choices.isFetching ? 'Getting a fresh quote' : `Live quote, refreshes in ${age}s`}</Text>
        </View>
        <Card style={{ paddingVertical: space.xs }}>
          {swap && <Line label="Rate" value={`1 USDC ≈ ${tokenAmount((BigInt(pick.expected) * 1_000_000n / BigInt(bill.usdc)).toString(), pick.decimals)} ${pick.symbol}`} />}
          {swap && <Line label="Against market price" value={cost(pick.cost)} />}
          {swap && <Line label="Most you could pay" value={`${tokenAmount(pick.maximum, pick.decimals)} ${pick.symbol}`} />}
          {swap && pick.via.length > 0 && <Line label="Route" value={pick.via.slice(0, 2).join(', ')} />}
          {pick.liquidityUsd !== null && <Line label="Real money in its pools" value={compactUsd(pick.liquidityUsd)} />}
          {!swap && <Line label="Swap" value="None needed" />}
          {fee && <Line label="Network fee" value={`${fee} SOL`} />}
          <Line label="Bill expires in" value={clock(left)} last />
        </Card>
        {error ? <Notice tone="negative" title="Not paid" body={error} /> : null}
        {choices.data && !choices.data.fee.enough && <Notice tone="pending" title="Add a little SOL" body={`This payment needs about ${fee} SOL for network costs.`} />}
        <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>{swap ? 'One approval swaps your token and pays the seller in a single Solana transaction. If the price moves past the most you could pay, nothing is spent.' : 'One approval sends the USDC straight to the seller.'}{choices.data?.fee.opensSellerAccount ? ' The fee includes opening the seller’s USDC account.' : ''} Prices by CoinGecko API.</Text>
      </>}
    </Screen>
    {pick && <BottomBar>
      <Button title={`Approve and pay ${price}`} disabled={!choices.data?.fee.enough || left <= 0} onPress={() => void pay(pick)} style={{ height: 58 }} />
    </BottomBar>}
  </Animated.View>
}

function Side({ label, image, symbol, amount, note }: { label: string; image: string | null; symbol: string; amount: string; note?: string }) {
  const theme = useTheme()
  return <View style={{ backgroundColor: theme.surface, borderRadius: radius.lg, padding: space.xl, gap: space.sm }}>
    <Text variant="callout" tone="secondary">{label}</Text>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Animated.View key={amount} entering={FadeIn.duration(320)} style={{ flex: 1 }}><Text variant="amount" numeric adjustsFontSizeToFit numberOfLines={1}>{amount}</Text></Animated.View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.background, borderRadius: radius.pill, paddingLeft: 6, paddingRight: 12, paddingVertical: 6 }}>
        <TokenIcon image={image} symbol={symbol} size={26} /><Text variant="bodyStrong">{symbol}</Text>
      </View>
    </View>
    {note ? <Text variant="callout" tone="secondary" numeric>{note}</Text> : null}
  </View>
}

function Choices({ data, bill, practice, onPick }: { data: Options; bill: Bill; practice: boolean; onPick: (mint: string) => void }) {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  const showRefused = open || !data.options.length
  return <>
    {!data.options.length && <Notice tone="pending" title={practice ? 'You need test USDC' : 'Nothing in this wallet can pay this bill'} body={practice ? 'Get free devnet USDC at faucet.circle.com, then come back.' : 'Below is what PayOn checked and why each token was refused.'} />}
    {data.options.length > 0 && <View style={{ gap: space.sm }}>
      {data.options.map((option, index) => <TokenRow key={option.mint} image={option.image} symbol={option.symbol} title={option.symbol}
        subtitle={option.symbol === 'USDC' ? 'No swap needed' : cost(option.cost)} value={`${tokenAmount(option.expected, option.decimals)}`}
        detail={index === 0 && data.options.length > 1 ? <Pill label="Best for this bill" tone="positive" /> : option.symbol} onPress={() => onPick(option.mint)} />)}
    </View>}
    {data.refusals.length > 0 && <View style={{ gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showRefused }} onPress={() => setOpen((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
        <ShieldX size={18} color={theme.secondary} /><Text variant="bodyStrong" tone="secondary" style={{ flex: 1 }}>{data.refusals.length === 1 ? '1 token' : `${data.refusals.length} tokens`} PayOn would not use</Text>{data.options.length > 0 && <Animated.View style={{ transform: [{ rotate: showRefused ? '180deg' : '0deg' }], transitionProperty: 'transform', transitionDuration: 200 }}><ChevronDown size={18} color={theme.secondary} /></Animated.View>}
      </Pressable>
      {showRefused && data.refusals.map((refusal, index) => <Animated.View key={refusal.mint} entering={FadeInDown.duration(220).delay(index * 40)} layout={LinearTransition.duration(200)} style={{ flexDirection: 'row', gap: space.md, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: theme.hairline }}>
        <TokenIcon image={refusal.image} symbol={refusal.symbol} size={36} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}><Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{refusal.symbol}</Text><Text variant="callout" tone="secondary" numeric>{fiat(refusal.valueUsd * bill.rate, bill.currency)}</Text></View>
          <Text variant="callout" tone="secondary">{refusal.reason}</Text>
        </View>
      </Animated.View>)}
    </View>}
    <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Amounts are live swap quotes. Market data by CoinGecko API.</Text>
  </>
}

/** The swap's cost against CoinGecko's price. A small negative means the route beats the quoted price. */
function cost(value: number) {
  if (value === 0) return 'No swap needed'
  if (Math.abs(value) < 0.0005) return 'At market price'
  return value < 0 ? `${(-value * 100).toFixed(1)}% under market` : `${(value * 100).toFixed(1)}% swap cost`
}
