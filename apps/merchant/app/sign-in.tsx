import { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { AuthState, PollarClient } from '@pollar/core'
import { ArrowRight, ShieldCheck, Store } from 'lucide-react-native'
import { startSession } from '@/features/merchant/api'
import { pollarClient, pollarConfigured, signInError, verifiedToken } from '@/features/merchant/pollar'
import { Button, Field, Notice, Text } from '@/features/ui/primitives'
import { radius, space, useTheme } from '@/features/ui/theme'

const demoStore = process.env.EXPO_PUBLIC_DEMO_STORE === 'true'

/**
 * Pollar's headless email flow, as on the web: email, then the one-time code. Pollar verifies the
 * email and creates or reconnects the Solana wallet on this device; once its session is verified,
 * PayOn's server checks the token and returns the merchant's session.
 */
export default function SignIn() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [client, setClient] = useState<PollarClient>()
  const [auth, setAuth] = useState<AuthState>({ step: 'idle' })
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'session' | 'demo'>('')
  const [queued, setQueued] = useState(false)
  const tried = useRef<string | null>(null)

  useEffect(() => {
    if (!pollarConfigured) return
    let unsubscribe: (() => void) | undefined
    pollarClient().then((pollar) => {
      setClient(pollar)
      setAuth(pollar.getAuthState())
      unsubscribe = pollar.onAuthStateChange(setAuth)
    }, (cause: Error) => setError(cause.message))
    return () => unsubscribe?.()
  }, [])

  const token = verifiedToken(auth)
  useEffect(() => {
    if (!token || tried.current === token) return
    tried.current = token
    setBusy('session')
    setError('')
    startSession('/api/v1/auth/pollar', token)
      .catch((cause: Error) => { setError(cause.message); tried.current = null })
      .finally(() => setBusy(''))
  }, [token])

  function sendCode() {
    const address = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setError('Enter an email address, like you@shop.com.'); return }
    if (!client) return
    setError(''); setCode('')
    if (auth.step === 'entering_email') { client.sendEmailCode(address); return }
    // A send waits for the client session that beginEmailLogin() opens.
    setQueued(true)
    let off = () => {}
    off = client.onAuthStateChange((next) => {
      if (next.step === 'entering_email') { off(); setQueued(false); client.sendEmailCode(address) }
      else if (next.step === 'error' || next.step === 'idle') { off(); setQueued(false) }
    })
    client.beginEmailLogin()
  }

  function verify() {
    const digits = code.replace(/\s/g, '')
    if (!/^[0-9]{4,8}$/.test(digits)) { setError('Enter the code from the email, digits only.'); return }
    setError('')
    client?.verifyEmailCode(digits)
  }

  function restart() {
    setError(''); setCode(''); setQueued(false)
    client?.cancelLogin()
  }

  async function openDemo() {
    setBusy('demo'); setError('')
    try { await startSession('/api/v1/auth/demo') } catch (cause) { setError(cause instanceof Error ? cause.message : 'The demo store is unavailable.') }
    finally { setBusy('') }
  }

  const step = auth.step
  const sending = step === 'creating_session' || step === 'sending_email' || (step === 'entering_email' && queued)
  const shownError = error || (step === 'error' ? signInError(auth) : '')
  const checking = step === 'verifying_email_code' || step === 'authenticating' || busy === 'session' || Boolean(token)
  const sentTo = step === 'entering_code' || step === 'verifying_email_code' ? auth.email : null

  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: space.xl, gap: space.xxl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="headline" tone="inverse">P</Text>
        </View>
        <Text variant="title">PayOn</Text>
      </View>

      <View style={{ flex: 1, justifyContent: 'center', gap: space.md }}>
        <Text variant="largeTitle" style={{ fontSize: 38, lineHeight: 44 }}>{sentTo ? 'Check your email' : 'Get paid at the counter and online.'}</Text>
        <Text variant="body" tone="secondary">{sentTo ? 'We sent a code to ' + sentTo + '.' : 'USDC on Solana, verified on chain, in one merchant account.'}</Text>
      </View>

      <View style={{ backgroundColor: theme.surface, borderRadius: radius.xl, padding: space.xl, gap: space.lg, borderWidth: 0.5, borderColor: theme.hairline }}>
        {!pollarConfigured && <Notice tone="negative" title="Sign-in is not configured" body="This build has no Pollar publishable key. Set EXPO_PUBLIC_POLLAR_PUBLISHABLE_KEY and rebuild." />}
        {sentTo ? <>
          <Field label="Verification code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode"
            maxLength={8} autoFocus placeholder="••••••" onSubmitEditing={verify} style={{ fontSize: 26, letterSpacing: 8, textAlign: 'center' }} />
          <Button title={checking ? 'Checking' : 'Sign in'} busy={checking} onPress={verify} disabled={!code.trim()} />
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.lg }}>
            <Button kind="ghost" size="sm" title="Send a new code" onPress={() => { setCode(''); client?.sendEmailCode(sentTo) }} />
            <Button kind="ghost" size="sm" title="Use another email" onPress={restart} />
          </View>
        </> : <>
          <Field label="Work email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email"
            textContentType="emailAddress" placeholder="you@shop.com" onSubmitEditing={sendCode} returnKeyType="send" />
          <Button title={checking ? 'Opening your store' : 'Continue'} icon={sending || checking ? undefined : ArrowRight} busy={sending || checking}
            onPress={sendCode} disabled={!client || !email.trim()} />
        </>}
        {Boolean(shownError) && <Text variant="callout" tone="negative" accessibilityRole="alert">{shownError}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <ShieldCheck size={14} color={theme.secondary} />
          <Text variant="caption" tone="secondary">Secured by Pollar Auth</Text>
        </View>
      </View>

      {demoStore && !sentTo && <Button kind="secondary" icon={Store} title="Open the demo store" busy={busy === 'demo'} onPress={() => void openDemo()} />}
    </ScrollView>
  </KeyboardAvoidingView>
}
