import { useState } from 'react'
import { Alert, View } from 'react-native'
import Constants from 'expo-constants'
import { Base64 } from 'js-base64'
import { ArrowUp, Building2, Globe, LayoutDashboard, Link2, LogOut, Network, Smartphone, Store } from 'lucide-react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { merchantApi } from '@/features/merchant/api'
import { initials, shortAddress } from '@/features/merchant/ledger'
import { openPage, openWithdraw, storeUrl } from '@/features/merchant/links'
import { useSession, useWorkspace } from '@/features/merchant/session'
import { CopyButton } from '@/features/ui/copy-button'
import { Group, Pill, Row, Screen, Text } from '@/features/ui/primitives'
import { fonts, space, useTheme } from '@/features/ui/theme'

export default function Account() {
  const theme = useTheme()
  const { workspace, session, refresh } = useWorkspace()
  const { signOut } = useSession()
  const wallet = useSeekerWallet()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const merchant = workspace?.merchant
  if (!workspace || !merchant) return null

  /** Proves control of an external wallet with a single-use, server-issued challenge (Mobile Wallet Adapter). */
  async function linkWallet() {
    if (busy) return
    setBusy(true); setError('')
    try {
      const account = wallet.account ?? await wallet.connect()
      const challenge = await merchantApi('/api/v1/merchant/wallet', session, {
        method: 'POST', body: JSON.stringify({ action: 'challenge', address: account.address }),
      }) as { id: string; message: string }
      const message = new TextEncoder().encode(challenge.message)
      const signature = extractSignature(await wallet.signMessages(message), message)
      await merchantApi('/api/v1/merchant/wallet', session, {
        method: 'POST', body: JSON.stringify({ action: 'verify', challenge: challenge.id, signature: Base64.fromUint8Array(signature) }),
      })
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The wallet could not be linked.') }
    finally { setBusy(false) }
  }

  function confirmSignOut() {
    Alert.alert('Sign out of PayOn?', 'You can sign back in with your Pollar email.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ])
  }

  return <Screen>
    <Text variant="largeTitle">Account</Text>
    <View style={{ alignItems: 'center', gap: space.sm }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Text tone="inverse" style={{ fontFamily: fonts.bold, fontSize: 26 }}>{initials(merchant.name)}</Text>
      </View>
      <Text variant="title">{merchant.name}</Text>
      <Text variant="callout" tone="secondary">{session.user.email}</Text>
      {workspace.demo && <Pill label="Shared demo store" tone="pending" />}
    </View>

    <Group title="Store">
      <Row icon={Store} label="Store link" value={'/s/' + merchant.slug} trailing={<CopyButton value={storeUrl(merchant.slug)} label="store link" />} />
      <Row icon={Building2} label="Settlement wallet" value={shortAddress(merchant.recipient, 4)} last trailing={<CopyButton value={merchant.recipient} label="wallet address" />} />
    </Group>

    <Group title="Payouts" footer="Bank payouts run on Pollar’s test environment, so the transfer to your bank is simulated.">
      <Row icon={ArrowUp} label="Withdraw to bank or address" onPress={openWithdraw} last />
    </Group>

    <Group title="Linked wallet" footer={error || 'Prove you control a Solana wallet on this phone with Mobile Wallet Adapter. It is separate from your Pollar settlement wallet.'}>
      <Row icon={workspace.linkedWallet ? Link2 : Smartphone} label={workspace.linkedWallet ? 'Linked' : busy ? 'Waiting for your wallet…' : wallet.account ? 'Sign the link message' : 'Connect a wallet'}
        value={workspace.linkedWallet ? shortAddress(workspace.linkedWallet, 5) : undefined}
        onPress={workspace.demo ? undefined : () => void linkWallet()} last />
    </Group>

    <Group title="More">
      <Row icon={LayoutDashboard} label="Web dashboard" onPress={() => openPage('/dashboard')} />
      <Row icon={Globe} label="Docs" onPress={() => openPage('/docs')} />
      <Row icon={Network} label="Network" value={'Solana devnet · v' + (Constants.expoConfig?.version ?? '1.0.0')} last />
    </Group>

    <Group>
      <Row icon={LogOut} label="Sign out" destructive onPress={confirmSignOut} last />
    </Group>
  </Screen>
}

function extractSignature(signed: Uint8Array, message: Uint8Array) {
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64) {
    if (message.every((byte, index) => signed[index + 64] === byte)) return signed.slice(0, 64)
    if (message.every((byte, index) => signed[index] === byte)) return signed.slice(-64)
  }
  throw new Error('The wallet returned an unsupported signature payload.')
}
