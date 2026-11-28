import { useState } from 'react'
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { address } from '@solana/kit'
import { ArrowDown, Check, ExternalLink, Smartphone, Store, X } from 'lucide-react-native'
import { formatUsdc, parseUsdc } from '@devpack/contracts'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { explorerUrl, shortAddress } from '@/features/merchant/ledger'
import { useWorkspace } from '@/features/merchant/session'
import { topUpInstructions, usdcHeld } from '@/features/merchant/top-up'
import { walletErrorMessage } from '@/features/merchant/wallet-errors'
import { online } from '@/features/merchant/after-wallet'
import { Button, Card, Field, IconBubble, Notice, Text } from '@/features/ui/primitives'
import { radius, space, useTheme } from '@/features/ui/theme'

/**
 * Money in from the merchant's own wallet: devnet USDC from the wallet on this phone to the store's
 * Pollar settlement wallet, signed and sent through Mobile Wallet Adapter. The balance changes only
 * once PayOn reads the finalized transfer from Solana.
 */
export default function TopUp() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const wallet = useSeekerWallet()
  const { workspace, refresh } = useWorkspace()
  const [amount, setAmount] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const store = workspace?.merchant

  async function send() {
    if (!store || busy) return
    setBusy(true); setError('')
    try {
      const units = BigInt(parseUsdc(amount))
      const account = wallet.account ?? await wallet.connect()
      const held = await online(() => usdcHeld(wallet.client.rpc, account.address))
      if (held < units) {
        throw new Error(held === 0n
          ? 'This wallet has no devnet USDC yet. Get some at faucet.circle.com (Solana Devnet), then try again.'
          : 'This wallet holds ' + formatUsdc(held.toString()) + ' devnet USDC. Enter that or less.')
      }
      const signature = await wallet.sendTransactions(await topUpInstructions(account.address, address(store.recipient), units))
      setSent(signature)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      void refresh()
    } catch (cause) {
      setError(walletErrorMessage(cause, 'The wallet did not send the transfer.'))
    } finally { setBusy(false) }
  }

  const close = <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} hitSlop={10}
    style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.sunken, alignItems: 'center', justifyContent: 'center' }}>
    <X size={18} color={theme.ink} />
  </Pressable>

  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.xl, paddingBottom: insets.bottom + 32, gap: space.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="headline">Top up</Text>
        {close}
      </View>

      {sent ? <View style={{ alignItems: 'center', gap: space.lg, paddingVertical: space.xxl }}>
        <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: theme.positiveSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={42} color={theme.positive} strokeWidth={2.6} />
        </View>
        <Text variant="title">Sent from your wallet</Text>
        <Text variant="callout" tone="secondary" style={{ textAlign: 'center' }}>Your balance updates when Solana finalizes the transfer, usually within a minute. It appears in Activity as a top up.</Text>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(explorerUrl(sent))}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: pressed ? theme.hairline : theme.sunken })}>
          <ExternalLink size={16} color={theme.ink} />
          <Text variant="bodyStrong">{shortAddress(sent, 8)}</Text>
        </Pressable>
        <Button title="Done" style={{ alignSelf: 'stretch' }} onPress={() => router.back()} />
      </View> : <>
        <View style={{ gap: space.sm }}>
          <Text variant="largeTitle">Add USDC from your wallet</Text>
          <Text variant="body" tone="secondary">Your wallet app signs one transfer into your store’s settlement wallet.</Text>
        </View>

        <Card padded={false}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
            <IconBubble icon={Smartphone} />
            <View style={{ flex: 1 }}>
              <Text variant="caption" tone="secondary">From</Text>
              <Text variant="bodyStrong">{wallet.account ? shortAddress(wallet.account.address, 6) : 'Wallet on this phone'}</Text>
            </View>
          </View>
          {/* The arrow sits in the icon column between the two rows: money moves down, into the store. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg }}>
            <View style={{ width: 40, alignItems: 'center' }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}>
                <ArrowDown size={15} color={theme.inverse} strokeWidth={2.6} />
              </View>
            </View>
            <View style={{ flex: 1, height: 0.5, backgroundColor: theme.hairline }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
            <IconBubble icon={Store} />
            <View style={{ flex: 1 }}>
              <Text variant="caption" tone="secondary">To</Text>
              <Text variant="bodyStrong">{store ? store.name + ' · ' + shortAddress(store.recipient, 4) : '—'}</Text>
            </View>
          </View>
        </Card>

        <Field label="Amount in USDC" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="1.00"
          style={{ fontSize: 28, height: 68 }} />

        {workspace?.demo && <Notice tone="neutral" title="Shared demo store" body="Anyone can open this store, so anything you send here can be withdrawn by the next visitor." />}
        {Boolean(error) && <Text variant="callout" tone="negative" accessibilityRole="alert">{error}</Text>}
        <View style={{ gap: space.sm }}>
          <Button icon={ArrowDown} title={wallet.account ? 'Send with my wallet' : 'Connect wallet and send'} busy={busy} disabled={!amount.trim() || !store} onPress={() => void send()} />
          <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Devnet USDC only. The wallet pays a small SOL network fee.</Text>
        </View>
      </>}
    </ScrollView>
  </KeyboardAvoidingView>
}
