import { useQueries, useQuery } from '@tanstack/react-query'
import { type Href, useRouter } from 'expo-router'
import { ArrowDownUp, ArrowLeftRight, Wallet } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api, ApiError } from '@/features/pay/api'
import { fiat, plainAmount, tokenAmount, toUnits } from '@/features/pay/money'
import { useWallet } from '@/features/pay/use-wallet'
import { useSettings } from '@/features/settings/settings'
import { AmountField } from '@/features/ui/amount-field'
import { Done } from '@/features/ui/done'
import { BottomBar, Button, Card, Empty, Line, Notice, Screen, Text } from '@/features/ui/primitives'
import { Steps } from '@/features/ui/steps'
import { space, useTheme } from '@/features/ui/theme'
import { type SheetToken, TokenSheet } from '@/features/ui/token-sheet'
import { TopBar } from '@/features/ui/top-bar'
import { useNow } from '@/features/ui/use-now'
import { useSend } from '@/features/wallet/use-send'

const SOL = 'So11111111111111111111111111111111111111112'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
/** Tokens anyone can swap into, besides what the wallet already holds. */
const popular = [SOL, USDC, 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3']
const liveEvery = 10_000

export default function Swap() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { account } = useSeekerWallet()
  const { currency, network } = useSettings()
  const wallet = useWallet()
  const send = useSend()
  const [fromMint, setFromMint] = useState<string | null>(null)
  const [toMint, setToMint] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [picking, setPicking] = useState<'from' | 'to' | null>(null)
  const [typed, setTyped] = useState('')
  const now = useNow()
  // The quote waits until typing pauses.
  useEffect(() => { const timer = setTimeout(() => setTyped(amount), 450); return () => clearTimeout(timer) }, [amount])

  const held = (wallet.data?.tokens ?? []).filter((t) => t.raw !== '0' && t.valueUsd > 0)
  const extraMints = popular.filter((m) => !held.some((t) => t.mint === m))
  const extras = useQueries({ queries: extraMints.map((mint) => ({ queryKey: ['token', 'mainnet', mint], queryFn: () => api.token(mint, 'mainnet'), staleTime: 3_600_000, enabled: network === 'mainnet' })) })
  const rate = wallet.data?.perUsd[currency] ?? 0

  const from = held.find((t) => t.mint === fromMint) ?? held[0]
  const targets: SheetToken[] = [
    ...held.map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name, image: t.image, subtitle: `${tokenAmount(t.raw, t.decimals)} ${t.symbol}`, value: fiat(t.valueUsd * rate, currency, true) })),
    ...extras.flatMap((q) => (q.data ? [{ mint: q.data.mint, symbol: q.data.symbol, name: q.data.name, image: q.data.image }] : [])),
  ]
  const fallbackTo = from?.mint === USDC ? SOL : USDC
  const target = targets.find((t) => t.mint === (toMint ?? fallbackTo)) ?? { mint: toMint ?? fallbackTo, symbol: (toMint ?? fallbackTo) === SOL ? 'SOL' : 'USDC', name: '', image: null }
  const units = from ? toUnits(typed, from.decimals) : null
  const tooMuch = units !== null && from !== undefined && BigInt(units) > BigInt(from.raw)
  const quote = useQuery({ queryKey: ['swap', from?.mint, target.mint, units], queryFn: () => api.swapQuote({ inputMint: from!.mint, outputMint: target.mint, amount: units! }),
    enabled: Boolean(from && units && !tooMuch && from.mint !== target.mint && send.step === 'idle'), refetchInterval: liveEvery, staleTime: 0, retry: false })

  if (!account) return <Screen><TopBar title="Swap" /><Empty icon={Wallet} title="Connect a wallet first" body="Swaps use the tokens in your connected wallet." /></Screen>
  if (network === 'devnet') return <Screen><TopBar title="Swap" /><Empty icon={ArrowLeftRight} title="Swaps use real markets" body="There are no exchanges on practice money. Switch to real money in Settings to swap." /></Screen>

  const q = quote.data
  const receive = q ? tokenAmount(q.outAmount, q.outDecimals) : ''
  const max = from ? (from.mint === SOL ? (BigInt(from.raw) > 5_000_000n ? (BigInt(from.raw) - 5_000_000n).toString() : '0') : from.raw) : '0'
  const refresh = quote.dataUpdatedAt ? Math.max(0, Math.ceil((quote.dataUpdatedAt + liveEvery - now) / 1000)) : 0

  if (send.step === 'done' && q && from) return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top, paddingHorizontal: space.xl }}>
    <View style={{ flex: 1, justifyContent: 'center' }}><Done title="Swapped" amount={`${receive} ${target.symbol}`} body={`for ${tokenAmount(q.inAmount, from.decimals)} ${from.symbol}`} /></View>
    <View style={{ gap: space.md, paddingBottom: insets.bottom + space.lg }}>
      <Button kind="secondary" title="View on Solana Explorer" onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${send.signature}`)} />
      <Button title="Done" onPress={() => router.dismissTo('/' as Href)} />
    </View>
  </View>

  if (send.step !== 'idle' && send.step !== 'done') return <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: 'center', paddingHorizontal: space.xl, gap: 40 }}>
    <View style={{ alignItems: 'center', gap: space.sm }}><Text variant="bodyStrong" tone="secondary">Swapping</Text><Text variant="amount" numeric style={{ textAlign: 'center' }}>{from?.symbol} to {target.symbol}</Text></View>
    <Card style={{ padding: space.xl }}>
      {send.step === 'unknown' ? <Notice tone="pending" title="Still waiting for the network" body="The swap was sent but is not confirmed yet. Check your balance in a minute before swapping again." /> :
        <Steps current={send.step} steps={[['preparing', 'Getting the best route'], ['signing', 'Approve in your wallet'], ['sending', 'Swapping on Solana']]} />}
    </Card>
    {send.step === 'unknown' && <Button title="Back to wallet" onPress={() => router.dismissTo('/' as Href)} />}
  </View>

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen style={{ paddingBottom: insets.bottom + 120 }}>
      <TopBar title="Swap" />
      {wallet.data && !from && <Empty icon={Wallet} title="Nothing to swap" body="Deposit a token with a market price first." />}
      {from && <>
        <View style={{ gap: space.sm }}>
          <AmountField label="You pay" value={amount} onChange={setAmount} symbol={from.symbol} image={from.image} onPickToken={() => setPicking('from')} onMax={() => setAmount(plainAmount(max, from.decimals))}
            footer={tooMuch ? 'More than you have' : `You have ${tokenAmount(from.raw, from.decimals)} ${from.symbol}`} />
          <View style={{ alignItems: 'center', marginVertical: -space.xl, zIndex: 1 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Swap direction" disabled={!held.some((t) => t.mint === target.mint)} onPress={() => { setFromMint(target.mint); setToMint(from.mint); setAmount('') }}
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.ink, borderWidth: 4, borderColor: theme.background, alignItems: 'center', justifyContent: 'center' }}>
              <ArrowDownUp size={18} color={theme.inverse} strokeWidth={2.4} />
            </Pressable>
          </View>
          <AmountField label="You get" value={quote.isFetching && !q ? '' : receive} readOnly symbol={target.symbol} image={target.image} onPickToken={() => setPicking('to')}
            footer={q?.outUsd ? `About ${fiat(q.outUsd * rate, currency, true)}` : undefined} />
        </View>
        {units && !tooMuch && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm }}>
          {quote.isFetching ? <ActivityIndicator size="small" color={theme.secondary} /> : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.ink }} />}
          <Text variant="caption" tone="secondary">{quote.isFetching ? 'Getting a fresh quote' : q ? `Live quote, refreshes in ${refresh}s` : ''}</Text>
        </View>}
        {quote.isError && <Notice tone="negative" title="No quote" body={quote.error instanceof ApiError ? quote.error.message : 'Check your connection and try again.'} />}
        {q && <Card style={{ paddingVertical: space.xs }}>
          <Line label="Rate" value={`1 ${from.symbol} ≈ ${tokenAmount((BigInt(q.outAmount) * 10n ** BigInt(from.decimals) / BigInt(q.inAmount)).toString(), q.outDecimals)} ${target.symbol}`} />
          <Line label="You get at least" value={`${tokenAmount(q.minimumOut, q.outDecimals)} ${target.symbol}`} />
          {q.cost !== null && <Line label="Against market price" value={Math.abs(q.cost) < 0.0005 ? 'At market price' : q.cost < 0 ? `${(-q.cost * 100).toFixed(2)}% better` : `${(q.cost * 100).toFixed(2)}% cost`} />}
          <Line label="Price impact" value={`${(q.priceImpact * 100).toFixed(2)}%`} />
          <Line label="Route" value={q.via.slice(0, 2).join(', ')} last />
        </Card>}
        {send.error ? <Notice tone="negative" title="Not swapped" body={send.error} /> : null}
        <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Routes by Jupiter. Market prices by CoinGecko API. If the price moves past the minimum, the swap does not happen and nothing is spent.</Text>
      </>}
    </Screen>
    <BottomBar><Button title={q ? `Swap ${from?.symbol} to ${target.symbol}` : 'Swap'} disabled={!q || tooMuch || quote.isFetching}
      onPress={() => from && units && void send.run(() => api.swapBuild({ wallet: account.address, inputMint: from.mint, outputMint: target.mint, amount: units }))} /></BottomBar>
    <TokenSheet visible={picking !== null} title={picking === 'from' ? 'Swap from' : 'Swap to'} selected={picking === 'from' ? from?.mint : target.mint} onClose={() => setPicking(null)}
      onSelect={(m) => { if (picking === 'from') { setFromMint(m); setAmount(''); if (m === target.mint) setToMint(from?.mint ?? null) } else { if (m === from?.mint) setFromMint(target.mint); setToMint(m) } }}
      tokens={picking === 'from' ? held.map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name, image: t.image, subtitle: `${tokenAmount(t.raw, t.decimals)} ${t.symbol}`, value: fiat(t.valueUsd * rate, currency, true) })) : targets} />
  </View>
}
