import { useEffect, useRef, useState } from 'react'
import { Pressable, Share, StyleSheet, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, ZoomIn, FadeIn } from 'react-native-reanimated'
import QRCode from 'react-native-qrcode-svg'
import { Check, Delete, Share2, Tag, X } from 'lucide-react-native'
import { createPaymentResultSchema } from '@devpack/contracts'
import { merchantApi } from '@/features/merchant/api'
import { centsToBaseUnits, keypadDisplay, pressKey } from '@/features/merchant/keypad'
import { displayAmount } from '@/features/merchant/ledger'
import { useWorkspace } from '@/features/merchant/session'
import { Button, Pill, Text } from '@/features/ui/primitives'
import { fonts, radius, space, tabBarHeight, useTheme } from '@/features/ui/theme'

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back']

export default function Sell() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { session, items, refresh, workspace } = useWorkspace()
  const [cents, setCents] = useState('')
  const [reference, setReference] = useState('')
  const [editingReference, setEditingReference] = useState(false)
  const [checkout, setCheckout] = useState<{ id: string; url: string; amount: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<{ key: string; id: string } | null>(null)

  const amount = centsToBaseUnits(cents)
  const live = checkout ? items.find((item) => item.kind === 'payment' && item.id === checkout.id) : undefined
  const status = live?.status ?? 'open'

  async function charge() {
    if (busy || amount === '0') return
    setBusy(true); setError('')
    try {
      const orderReference = reference.trim() || undefined
      const key = amount + '|' + (orderReference ?? '')
      // A retry of the same sale reuses its idempotency key, so it can never create a second checkout.
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() }
      const data = createPaymentResultSchema.parse(await merchantApi('/api/v1/payments', session, {
        method: 'POST', body: JSON.stringify({ amount, orderReference }), headers: { 'Idempotency-Key': request.current.id },
      }))
      request.current = null
      setCheckout({ id: data.payment.id, url: data.checkoutUrl, amount: data.payment.amount })
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined)
      void refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The checkout could not be created.') }
    finally { setBusy(false) }
  }

  function reset() {
    setCheckout(null); setCents(''); setReference(''); setEditingReference(false); setError('')
  }

  const bottom = tabBarHeight + insets.bottom + 22
  if (checkout) return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + space.md, paddingBottom: bottom, paddingHorizontal: space.xl }}>
    {status === 'paid' ? <Paid amount={checkout.amount} onReceipt={() => router.push({ pathname: '/receipt/[id]', params: { id: checkout.id } })} onNew={reset} />
      : <Waiting url={checkout.url} amount={checkout.amount} status={status} merchant={workspace?.merchant?.name ?? ''} onClose={reset}
        onReceipt={() => router.push({ pathname: '/receipt/[id]', params: { id: checkout.id } })} />}
  </View>

  const { whole, fraction } = keypadDisplay(cents)
  return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + space.md, paddingBottom: bottom }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl }}>
      <Text variant="largeTitle">Charge</Text>
      <Pill label="Devnet USDC" tone="pending" dot />
    </View>

    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, paddingHorizontal: space.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }} accessible accessibilityLabel={whole + '.' + fraction + ' USDC'} accessibilityLiveRegion="polite">
        <Text numeric style={{ fontFamily: fonts.bold, fontSize: 68, letterSpacing: -3, lineHeight: 76, color: cents ? theme.ink : theme.tertiary }}>{whole}</Text>
        <Text numeric style={{ fontFamily: fonts.bold, fontSize: 34, letterSpacing: -1, lineHeight: 50, color: cents ? theme.ink : theme.tertiary }}>.{fraction}</Text>
      </View>
      <Text variant="headline" tone="secondary">USDC</Text>
      {editingReference ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.sunken, borderRadius: radius.pill, paddingLeft: 14, paddingRight: 6, height: 40, minWidth: 220 }}>
        <Tag size={15} color={theme.secondary} />
        <TextInput value={reference} onChangeText={setReference} placeholder="Order or table number" placeholderTextColor={theme.tertiary} autoFocus maxLength={100}
          accessibilityLabel="Order reference" style={{ flex: 1, fontFamily: fonts.medium, fontSize: 14, color: theme.ink, paddingVertical: 0 }} />
        <Pressable hitSlop={10} accessibilityLabel="Remove reference" onPress={() => { setReference(''); setEditingReference(false) }}><X size={16} color={theme.secondary} /></Pressable>
      </View> : <Pressable onPress={() => setEditingReference(true)} accessibilityRole="button"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: pressed ? theme.sunken : 'transparent', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.hairline })}>
        <Tag size={14} color={theme.secondary} />
        <Text variant="caption" tone="secondary">Add a reference</Text>
      </Pressable>}
      {Boolean(error) && <Text variant="callout" tone="negative" accessibilityRole="alert" style={{ textAlign: 'center' }}>{error}</Text>}
    </View>

    <View style={{ paddingHorizontal: space.xl, gap: space.lg }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
        {keys.map((key) => <Pressable key={key} accessibilityRole="button" accessibilityLabel={key === 'back' ? 'Delete' : key}
          onPress={() => { void Haptics.selectionAsync().catch(() => undefined); setCents((current) => pressKey(current, key)) }}
          onLongPress={key === 'back' ? () => setCents('') : undefined}
          style={({ pressed }) => ({ width: '33.333%', height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, backgroundColor: pressed ? theme.sunken : 'transparent' })}>
          {key === 'back' ? <Delete size={24} color={theme.ink} strokeWidth={1.8} /> : <Text style={{ fontFamily: fonts.medium, fontSize: 28, color: theme.ink }}>{key}</Text>}
        </Pressable>)}
      </View>
      <Button title={amount === '0' ? 'Enter an amount' : 'Charge ' + displayAmount('USDC', amount) + ' USDC'} disabled={amount === '0'} busy={busy} onPress={() => void charge()} />
    </View>
  </View>
}

function Waiting({ url, amount, status, merchant, onClose, onReceipt }: { url: string; amount: string; status: string; merchant: string; onClose: () => void; onReceipt: () => void }) {
  const theme = useTheme()
  const pulse = useSharedValue(1)
  useEffect(() => { pulse.value = withRepeat(withSequence(withTiming(0.25, { duration: 700 }), withTiming(1, { duration: 700 })), -1) }, [pulse])
  const dot = useAnimatedStyle(() => ({ opacity: pulse.value }))
  const copy = status === 'confirming' ? ['Confirming on Solana', 'Payment seen. Waiting for finality.']
    : status === 'expired' ? ['Checkout expired', 'Start a new sale to charge again.']
    : status === 'review' ? ['Needs review', 'A transfer arrived that doesn’t match exactly.']
    : ['Waiting for payment', 'Scan with Pollar or any Solana wallet.']
  const color = status === 'review' ? theme.negative : status === 'expired' ? theme.tertiary : theme.pending
  return <Animated.View entering={FadeIn.duration(220)} style={{ flex: 1, gap: space.xl }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text variant="title">{merchant}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Close checkout" onPress={onClose} hitSlop={10}
        style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.sunken, alignItems: 'center', justifyContent: 'center' }}>
        <X size={18} color={theme.ink} />
      </Pressable>
    </View>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl }}>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <Text variant="display" numeric>{displayAmount('USDC', amount)}</Text>
        <Text variant="headline" tone="secondary">USDC</Text>
      </View>
      {/* Always dark on white, whatever the theme, so every scanner reads it. */}
      <View style={{ backgroundColor: '#FFFFFF', padding: 18, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.hairline }}>
        <QRCode value={url} size={212} color="#0B0B0C" backgroundColor="#FFFFFF" />
      </View>
      <View style={{ alignItems: 'center', gap: 4 }} accessibilityLiveRegion="polite">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }, status === 'open' || status === 'confirming' ? dot : null]} />
          <Text variant="headline">{copy[0]}</Text>
        </View>
        <Text variant="callout" tone="secondary">{copy[1]}</Text>
      </View>
    </View>
    <View style={{ flexDirection: 'row', gap: space.md }}>
      <Button kind="secondary" icon={Share2} title="Share link" style={{ flex: 1 }} onPress={() => void Share.share({ message: url }).catch(() => undefined)} />
      {status === 'review' || status === 'expired'
        ? <Button title={status === 'review' ? 'Open receipt' : 'New sale'} style={{ flex: 1 }} onPress={status === 'review' ? onReceipt : onClose} />
        : <Button kind="secondary" title="New sale" style={{ flex: 1 }} onPress={onClose} />}
    </View>
  </Animated.View>
}

/** Shown only once the server has verified a finalized transfer for this checkout. */
function Paid({ amount, onReceipt, onNew }: { amount: string; onReceipt: () => void; onNew: () => void }) {
  const theme = useTheme()
  useEffect(() => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined) }, [])
  return <View style={{ flex: 1, gap: space.xl }}>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
      <Animated.View entering={ZoomIn.springify().damping(14)} style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: theme.positive, alignItems: 'center', justifyContent: 'center' }}>
        <Check size={52} color="#FFFFFF" strokeWidth={3} />
      </Animated.View>
      <Animated.View entering={FadeIn.delay(150)} style={{ alignItems: 'center', gap: space.sm }}>
        <Text variant="title" tone="positive">Paid</Text>
        <Text variant="display" numeric>{displayAmount('USDC', amount)}</Text>
        <Text variant="callout" tone="secondary">USDC received · finalized on Solana</Text>
      </Animated.View>
    </View>
    <View style={{ gap: space.md }}>
      <Button title="New sale" onPress={onNew} />
      <Button kind="secondary" title="View receipt" onPress={onReceipt} />
    </View>
  </View>
}
