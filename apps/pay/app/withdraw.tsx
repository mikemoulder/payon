import * as Clipboard from 'expo-clipboard'
import { type Href, useRouter } from 'expo-router'
import { ClipboardPaste, Wallet } from 'lucide-react-native'
import { useState } from 'react'
import { Linking, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api } from '@/features/pay/api'
import { fiat, plainAmount, short, tokenAmount, toUnits } from '@/features/pay/money'
import { useWallet } from '@/features/pay/use-wallet'
import { useSettings } from '@/features/settings/settings'
import { AmountField } from '@/features/ui/amount-field'
import { Done } from '@/features/ui/done'
import { BottomBar, Button, Card, Empty, Line, Notice, Screen, Text } from '@/features/ui/primitives'
import { Steps } from '@/features/ui/steps'
import { fonts, radius, space, useTheme } from '@/features/ui/theme'
import { TokenSheet } from '@/features/ui/token-sheet'
import { TopBar } from '@/features/ui/top-bar'
import { useSend } from '@/features/wallet/use-send'

const SOL = 'So11111111111111111111111111111111111111112'
const isAddress = (value: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)

export default function Withdraw() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { account } = useSeekerWallet()
  const { currency, network } = useSettings()
  const wallet = useWallet()
  const send = useSend()
  const [mint, setMint] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [to, setTo] = useState('')
  const [picking, setPicking] = useState(false)
  const [review, setReview] = useState(false)

  if (!account) return <Screen><TopBar title="Withdraw" /><Empty icon={Wallet} title="Connect a wallet first" body="Withdraw sends tokens from your connected wallet." /></Screen>
  const tokens = (wallet.data?.tokens ?? []).filter((t) => t.raw !== '0')
  const token = tokens.find((t) => t.mint === mint) ?? tokens[0]
  const rate = wallet.data?.perUsd[currency] ?? 0
  const units = token ? toUnits(amount, token.decimals) : null
  // SOL pays the fee, so Max leaves a little behind.
  const max = token ? (token.mint === SOL ? (BigInt(token.raw) > 1_000_000n ? (BigInt(token.raw) - 1_000_000n).toString() : '0') : token.raw) : '0'
  const tooMuch = units !== null && BigInt(units) > BigInt(token?.raw ?? '0')
  const worthValue = token && units && token.valueUsd > 0 ? (Number(units) / Number(token.raw)) * token.valueUsd * rate : null
  const worth = worthValue === null ? null : worthValue < 0.01 ? `under ${fiat(0.01, currency, true)}` : fiat(worthValue, currency, true)
  const destination = to.trim()
  const ready = Boolean(token && units && !tooMuch && isAddress(destination) && destination !== account.address)
  const practice = network === 'devnet'

  if (send.step === 'done' && token) return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top, paddingHorizontal: space.xl }}>
    <View style={{ flex: 1, justifyContent: 'center' }}><Done title="Sent" amount={`${tokenAmount(units ?? '0', token.decimals)} ${token.symbol}`} body={`to ${short(destination)}`} /></View>
    <View style={{ gap: space.md, paddingBottom: insets.bottom + space.lg }}>
      <Button kind="secondary" title="View on Solana Explorer" onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${send.signature}${practice ? '?cluster=devnet' : ''}`)} />
      <Button title="Done" onPress={() => router.dismissTo('/' as Href)} />
    </View>
  </View>

  if (send.step !== 'idle' && send.step !== 'done') return <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: 'center', paddingHorizontal: space.xl, gap: 40 }}>
    <View style={{ alignItems: 'center', gap: space.sm }}><Text variant="bodyStrong" tone="secondary">Sending</Text><Text variant="amount" numeric>{token ? `${tokenAmount(units ?? '0', token.decimals)} ${token.symbol}` : ''}</Text></View>
    <Card style={{ padding: space.xl }}>
      {send.step === 'unknown' ? <Notice tone="pending" title="Still waiting for the network" body="It was sent but is not confirmed yet. Check your balance in a minute before sending again." /> :
        <Steps current={send.step} steps={[['preparing', 'Preparing the transfer'], ['signing', 'Approve in your wallet'], ['sending', 'Sending on Solana']]} />}
    </Card>
    {send.step === 'unknown' && <Button title="Back to wallet" onPress={() => router.dismissTo('/' as Href)} />}
  </View>

  if (review && token && units) return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen style={{ paddingBottom: insets.bottom + 120 }}>
      <TopBar title="Review" onBack={() => setReview(false)} />
      <View style={{ alignItems: 'center', gap: space.xs }}>
        <Text variant="bodyStrong" tone="secondary">You send</Text>
        <Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1}>{tokenAmount(units, token.decimals)} {token.symbol}</Text>
        {worth && <Text variant="callout" tone="secondary" numeric>about {worth}</Text>}
      </View>
      <Card style={{ paddingVertical: space.xs }}>
        <Line label="To" value={short(destination)} />
        <Line label="Token" value={token.name} />
        <Line label="Network" value={practice ? 'Solana devnet' : 'Solana'} />
        <Line label="Network fee" value="about 0.00002 SOL" last />
      </Card>
      {token.mint !== SOL && <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>If the receiver has never held {token.symbol}, opening their account for it costs about 0.002 SOL more.</Text>}
      {send.error ? <Notice tone="negative" title="Not sent" body={send.error} /> : null}
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Transfers on Solana cannot be reversed. Check the address.</Text>
    </Screen>
    <BottomBar><Button title="Approve and send" onPress={() => void send.run(() => api.transfer({ wallet: account.address, network, mint: token.mint, to: destination, amount: units }))} /></BottomBar>
  </View>

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen style={{ paddingBottom: insets.bottom + 120 }}>
      <TopBar title="Withdraw" />
      {wallet.isLoading && <View style={{ height: 140, borderRadius: radius.lg, backgroundColor: theme.surface }} />}
      {wallet.data && !token && <Empty icon={Wallet} title="Nothing to withdraw" body="This wallet holds no tokens yet." />}
      {token && <>
        <AmountField label="Amount" value={amount} onChange={setAmount} symbol={token.symbol} image={token.image} onPickToken={() => setPicking(true)} onMax={() => setAmount(plainAmount(max, token.decimals))}
          footer={tooMuch ? 'More than you have' : worth ? `About ${worth}. You have ${tokenAmount(token.raw, token.decimals)}` : `You have ${tokenAmount(token.raw, token.decimals)} ${token.symbol}`} />
        <View style={{ gap: space.sm }}>
          <Text variant="callout" tone="secondary">Send to</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: theme.surface, borderRadius: radius.md, paddingLeft: space.lg, paddingRight: space.xs, minHeight: 56 }}>
            <TextInput value={to} onChangeText={setTo} placeholder="Solana wallet address" placeholderTextColor={theme.tertiary} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Solana wallet address to send to"
              style={{ flex: 1, color: theme.ink, fontFamily: fonts.medium, fontSize: 16, paddingVertical: 14 }} />
            <Button size="sm" kind="ghost" icon={ClipboardPaste} title="Paste" onPress={() => void Clipboard.getStringAsync().then((v) => setTo(v.trim()))} />
          </View>
          {destination.length > 0 && !isAddress(destination) && <Text variant="callout" tone="negative">That is not a Solana address.</Text>}
          {destination === account.address && <Text variant="callout" tone="negative">That is this wallet.</Text>}
        </View>
        <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Withdraw sends tokens to another Solana wallet, such as an exchange account that pays out to your bank.</Text>
      </>}
    </Screen>
    <BottomBar><Button title="Review" disabled={!ready} onPress={() => setReview(true)} /></BottomBar>
    <TokenSheet visible={picking} title="Choose a token" selected={token?.mint} onSelect={(m) => { setMint(m); setAmount('') }} onClose={() => setPicking(false)}
      tokens={tokens.map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name, image: t.image, subtitle: `${tokenAmount(t.raw, t.decimals)} ${t.symbol}`, value: t.valueUsd > 0 ? fiat(t.valueUsd * rate, currency, true) : undefined }))} />
  </View>
}
