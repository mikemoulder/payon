import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Session } from '@supabase/supabase-js'
import { Base64 } from 'js-base64'
import QRCode from 'react-native-qrcode-svg'
import { createPaymentResultSchema, formatAsset, formatSol, formatUsdc, parseUsdc, workspaceSchema, type Workspace } from '@devpack/contracts'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { merchantApi, origin, supabase } from '@/features/merchant/api'
import { colors, styles } from '@/features/merchant/theme'

const statuses = { paid: 'Paid', open: 'Open', confirming: 'Awaiting finality', expired: 'Expired', review: 'Needs review' } as const

export default function MerchantScreen() {
  const [session, setSession] = useState<Session | null>()
  const insets = useSafeAreaInsets()
  useEffect(() => {
    if (!supabase) return
    const { subscription } = supabase.auth.onAuthStateChange((_event, current) => setSession(current)).data
    const client = supabase
    function sync(state: typeof AppState.currentState) {
      if (state === 'active') client.auth.startAutoRefresh()
      else client.auth.stopAutoRefresh()
    }
    sync(AppState.currentState)
    const listener = AppState.addEventListener('change', sync)
    return () => { listener.remove(); subscription.unsubscribe(); client.auth.stopAutoRefresh() }
  }, [])
  return (
    <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingBottom: 28 + insets.bottom }]}>
      {!supabase ? <View style={styles.surface}>
        <Text style={styles.heading}>Merchant setup</Text>
        <Text style={styles.body}>Set the app URL and Supabase client settings to open your workspace.</Text>
      </View> : session === undefined ? <ActivityIndicator color={colors.deep} /> :
        !session ? <MerchantSignIn /> : <Ledger key={session.user.id} session={session} />}
    </ScrollView>
  )
}

function Button({ title, action, disabled, quiet }: { title: string; action: () => void; disabled?: boolean; quiet?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={action}
    style={({ pressed }) => [styles.button, quiet && styles.quietButton, (pressed || disabled) && { opacity: 0.55 }]}>
    <Text style={[styles.buttonText, quiet && styles.quietText]}>{title}</Text>
  </Pressable>
}

function MerchantSignIn() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (!supabase || busy) return
    setBusy(true)
    setError('')
    try {
      const result = sent ? await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
        : await supabase.auth.signInWithOtp({ email: email.trim() })
      if (result.error) throw result.error
      setSent(true)
    } catch { setError(sent ? 'That code could not be verified.' : 'The code could not be sent.') }
    finally { setBusy(false) }
  }
  return <View style={styles.surface}>
    <Text style={styles.heading}>Sign in to your store</Text>
    <Text style={styles.muted}>Use the email on your merchant account.</Text>
    <TextInput value={email} onChangeText={setEmail} style={styles.input} accessibilityLabel="Email address" placeholder="Email address"
      keyboardType="email-address" autoCapitalize="none" editable={!sent} autoComplete="email" />
    {sent && <TextInput value={code} onChangeText={setCode} style={styles.input} accessibilityLabel="Verification code"
      placeholder="Verification code" keyboardType="number-pad" autoComplete="one-time-code" />}
    {Boolean(error) && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Button title={busy ? 'Please wait…' : sent ? 'Verify email' : 'Send verification code'} action={() => void submit()}
      disabled={busy || (sent ? !code.trim() : !email.trim())} />
    {sent && <Button quiet title="Use a different email" action={() => { setSent(false); setCode(''); setError('') }} />}
  </View>
}

function Ledger({ session }: { session: Session }) {
  const [workspace, setWorkspace] = useState<Workspace>()
  const [amount, setAmount] = useState('')
  const [checkout, setCheckout] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<{ amount: string; id: string } | null>(null)
  const wallet = useSeekerWallet()
  const active = useRef(false)
  const merchantId = workspace?.merchant?.id

  const refresh = useCallback(async () => {
    if (active.current) return
    active.current = true
    try {
      setWorkspace(workspaceSchema.parse(await merchantApi('/api/v1/merchant/activity', session)))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not refresh the merchant ledger.') }
    finally { active.current = false }
  }, [session])

  useEffect(() => {
    void refresh()
    const foreground = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh() })
    const interval = setInterval(() => { if (AppState.currentState === 'active' && merchantId) void refresh() }, 15_000)
    return () => { foreground.remove(); clearInterval(interval) }
  }, [refresh, merchantId])

  useEffect(() => {
    const client = supabase
    if (!client || !merchantId) return
    const channel = client.channel('merchant-payments:' + merchantId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: 'merchant_id=eq.' + merchantId }, () => void refresh())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wallet_deposits', filter: 'merchant_id=eq.' + merchantId }, () => void refresh())
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [merchantId, refresh])

  async function create() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const units = parseUsdc(amount)
      if (request.current?.amount !== units) request.current = { amount: units, id: crypto.randomUUID() }
      const data = createPaymentResultSchema.parse(await merchantApi('/api/v1/payments', session, {
        method: 'POST', body: JSON.stringify({ amount: units }), headers: { 'Idempotency-Key': request.current.id },
      }))
      request.current = null
      setCheckout(data.checkoutUrl)
      setAmount('')
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Checkout could not be created.') }
    finally { setBusy(false) }
  }

  async function linkWallet() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (!wallet.account) {
        await wallet.connect()
        return
      }
      const address = wallet.account.address
      const challenge = await merchantApi('/api/v1/merchant/wallet', session, {
        method: 'POST', body: JSON.stringify({ action: 'challenge', address }),
      }) as { id: string; message: string }
      const message = new TextEncoder().encode(challenge.message)
      const signed = await wallet.signMessages(message)
      const signature = extractSignature(signed, message)
      await merchantApi('/api/v1/merchant/wallet', session, {
        method: 'POST', body: JSON.stringify({ action: 'verify', challenge: challenge.id, signature: Base64.fromUint8Array(signature) }),
      })
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The wallet could not be linked.') }
    finally { setBusy(false) }
  }

  if (!workspace) return <View style={styles.surface}>
    {error ? <><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Button quiet title="Try again" action={() => { setError(''); void refresh() }} /></>
      : <ActivityIndicator color={colors.deep} />}
  </View>
  if (!workspace.merchant) return <View style={styles.surface}>
    <Text style={styles.heading}>Set up your store</Text>
    <Text style={styles.body}>Create your store and Pollar wallet using the same verified email, then return here.</Text>
    <Button title="Open merchant setup" action={() => void Linking.openURL(origin + '/merchant')} />
    <Button quiet title="Refresh merchant account" action={() => void refresh()} />
    <Button quiet title="Sign out" action={() => void supabase?.auth.signOut()} />
  </View>

  return <>
    <View style={styles.row}>
      <Text style={styles.title}>{workspace.merchant.name}</Text>
      <Text style={styles.label}>DEVNET</Text>
    </View>
    <View style={styles.balanceCard}>
      <Text style={styles.balanceLabel}>Available USDC</Text>
      <Text style={styles.balance}>{workspace.usdcBalance === null ? 'Unavailable' : formatUsdc(workspace.usdcBalance)}</Text>
      <Text style={styles.balanceLabel}>{workspace.solBalance === null ? 'SOL unavailable' : formatSol(workspace.solBalance) + ' SOL'}</Text>
      <Text selectable numberOfLines={1} style={styles.balanceLabel}>{workspace.merchant.recipient}</Text>
    </View>
    {Boolean(error) && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <View style={styles.surface}>
      <Text style={styles.heading}>New counter sale</Text>
      <TextInput value={amount} onChangeText={setAmount} style={styles.input} accessibilityLabel="Amount in USDC"
        placeholder="0.00 USDC" keyboardType="decimal-pad" />
      <Button title={busy ? 'Please wait…' : 'Create checkout'} disabled={busy || !amount.trim()} action={() => void create()} />
      {Boolean(checkout) && <View style={styles.stack}>
        <View style={{ alignItems: 'center', paddingVertical: 12 }}><QRCode value={checkout} size={168} /></View>
        <Button quiet title="Share checkout link" action={() => void Share.share({ message: checkout }).catch(() => setError('Could not share the link.'))} />
      </View>}
      <Button quiet title="Print permanent QR sign" action={() => void Linking.openURL(origin + '/print/' + workspace.merchant?.slug)} />
    </View>
    <View style={styles.section}>
      <Text style={styles.heading}>Paid to your wallet</Text>
      {!workspace.deposits.length && <Text style={styles.muted}>USDC or SOL sent from your store sign will appear here.</Text>}
      {workspace.deposits.map((deposit) => <View style={[styles.split, styles.entry]} key={deposit.signature + deposit.asset}>
        <View style={{ flex: 1 }}>
          <Text style={styles.body}>Store sign payment</Text>
          <Text style={styles.muted}>{deposit.receivedAt ? new Date(deposit.receivedAt).toLocaleString() : 'Finalized'}</Text>
        </View>
        <View>
          <Text style={styles.body}>{formatAsset(deposit.asset, deposit.amount)} {deposit.asset}</Text>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://explorer.solana.com/tx/' + deposit.signature + '?cluster=devnet')}>
            <Text style={styles.muted}>View transaction ↗</Text>
          </Pressable>
        </View>
      </View>)}
    </View>
    <View style={styles.section}>
      <View style={styles.row}>
        <Text style={styles.heading}>Recent payments</Text>
        <Button quiet title="Refresh" action={() => void refresh()} />
      </View>
      {!workspace.activity.length && <Text style={styles.muted}>Your first checkout will appear here.</Text>}
      {workspace.activity.map(({ payment, orderReference }) => <View style={[styles.split, styles.entry]} key={payment.id}>
        <View style={{ flex: 1 }}>
          <Text style={styles.body}>{orderReference ?? (payment.channel === 'online' ? 'Online order' : 'Counter sale')}</Text>
          <Text style={payment.status === 'paid' ? styles.paid : styles.muted}>{statuses[payment.status]}</Text>
        </View>
        <View>
          <Text style={styles.body}>{formatUsdc(payment.amount)} USDC</Text>
          {payment.signature && <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://explorer.solana.com/tx/' + payment.signature + '?cluster=devnet')}>
            <Text style={styles.muted}>View transaction ↗</Text>
          </Pressable>}
        </View>
      </View>)}
    </View>
    <View style={styles.surface}>
      <Text style={styles.heading}>Linked Solana wallet</Text>
      <Text selectable style={styles.muted}>{workspace.linkedWallet ?? 'Prove control of an external wallet with Seeker Connect.'}</Text>
      <Button quiet title={wallet.account ? 'Sign wallet link' : 'Connect wallet'} action={() => void linkWallet()} disabled={busy} />
    </View>
    <Button quiet title="Sign out" action={() => void supabase?.auth.signOut()} />
  </>
}

function extractSignature(signed: Uint8Array, message: Uint8Array) {
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64) {
    if (message.every((byte, index) => signed[index + 64] === byte)) return signed.slice(0, 64)
    if (message.every((byte, index) => signed[index] === byte)) return signed.slice(-64)
  }
  throw new Error('The wallet returned an unsupported signature payload.')
}
