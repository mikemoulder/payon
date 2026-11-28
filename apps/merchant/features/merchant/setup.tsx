import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { CloudOff, Wallet } from 'lucide-react-native'
import { merchantSchema } from '@devpack/contracts'
import { Button, Card, Field, IconBubble, Screen, Text } from '@/features/ui/primitives'
import { space } from '@/features/ui/theme'
import { merchantApi } from './api'
import { pollarClient, solanaAddress } from './pollar'
import { shortAddress } from './ledger'
import { useSession, useWorkspace } from './session'

export function slugFor(name: string) {
  return name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63)
}

/**
 * First launch: name the store. Its settlement wallet is the Pollar Solana wallet created when the
 * merchant signed in on this device; the server checks it belongs to the same verified email.
 */
export function Setup({ failed }: { failed?: string }) {
  const { session, refresh, refreshing } = useWorkspace()
  const { signOut } = useSession()
  const [address, setAddress] = useState<string | null>()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [edited, setEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (failed) return
    let unsubscribe: (() => void) | undefined
    pollarClient().then((pollar) => {
      setAddress(solanaAddress(pollar))
      unsubscribe = pollar.onAuthStateChange(() => setAddress(solanaAddress(pollar)))
    }, () => setAddress(null))
    return () => unsubscribe?.()
  }, [failed])

  if (failed) return <Screen tabs={false} style={{ flexGrow: 1, justifyContent: 'center' }}>
    <View style={{ alignItems: 'center', gap: space.md }}>
      <IconBubble icon={CloudOff} size={64} />
      <Text variant="title" style={{ textAlign: 'center' }}>Can’t reach PayOn</Text>
      <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>{failed}</Text>
    </View>
    <View style={{ gap: space.md }}>
      <Button title="Try again" busy={refreshing} onPress={() => void refresh()} />
      <Button kind="ghost" title="Sign out" onPress={() => void signOut()} />
    </View>
  </Screen>

  async function create() {
    if (!address || busy) return
    setBusy(true); setError('')
    try {
      merchantSchema.parse(await merchantApi('/api/v1/merchant', session, { method: 'POST', body: JSON.stringify({ name: name.trim(), slug, wallet: address }) }))
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The store could not be created.') }
    finally { setBusy(false) }
  }

  return <Screen tabs={false}>
    <View style={{ gap: space.sm, paddingTop: space.xl }}>
      <Text variant="overline" tone="secondary">Step 1 of 1</Text>
      <Text variant="largeTitle">Name your store</Text>
      <Text variant="body" tone="secondary">Customers see this name on your checkout and on the printed sign.</Text>
    </View>
    <View style={{ gap: space.lg }}>
      <Field label="Store name" value={name} placeholder="Corner Coffee" autoFocus
        onChangeText={(next) => { setName(next); if (!edited) setSlug(slugFor(next)) }} />
      <Field label="Store link" value={slug} autoCapitalize="none" autoCorrect={false} placeholder="corner-coffee"
        onChangeText={(next) => { setEdited(true); setSlug(slugFor(next)) }} />
    </View>
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <IconBubble icon={Wallet} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">Pollar settlement wallet</Text>
        <Text variant="caption" tone="secondary">{address ? 'Solana ' + shortAddress(address, 6) : address === null ? 'Sign in with Pollar on this phone to create it.' : 'Looking for your wallet…'}</Text>
      </View>
    </Card>
    {Boolean(error) && <Text variant="callout" tone="negative" accessibilityRole="alert">{error}</Text>}
    <View style={{ gap: space.md }}>
      <Button title="Create store" busy={busy} disabled={!address || !name.trim() || slug.length < 2} onPress={() => void create()} />
      <Button kind="ghost" title="Sign out" onPress={() => void signOut()} />
    </View>
  </Screen>
}
