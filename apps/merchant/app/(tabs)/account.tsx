import { Alert, View } from 'react-native'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { ArrowDown, ArrowUp, Building2, Globe, LayoutDashboard, Link2, FileText, LogOut, Network, Shield, Smartphone, Store } from 'lucide-react-native'
import { useLinkWallet } from '@/features/merchant/use-link-wallet'
import { initials, shortAddress } from '@/features/merchant/ledger'
import { openPage, openSignedIn, openWithdraw, storeUrl } from '@/features/merchant/links'
import { useSession, useWorkspace } from '@/features/merchant/session'
import { CopyButton } from '@/features/ui/copy-button'
import { Group, Pill, Row, Screen, Text } from '@/features/ui/primitives'
import { fonts, space, useTheme } from '@/features/ui/theme'

export default function Account() {
  const theme = useTheme()
  const { workspace, session } = useWorkspace()
  const { signOut } = useSession()
  const { link, busy, error, account, verified } = useLinkWallet()
  const merchant = workspace?.merchant
  if (!workspace || !merchant) return null
  const linkedAddress = workspace.linkedWallet ?? verified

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
      {workspace.demo && <Pill label="Shared demo store" tone="pending" align="center" />}
    </View>

    <Group title="Store">
      <Row icon={Store} label="Store link" value={'/s/' + merchant.slug} trailing={<CopyButton value={storeUrl(merchant.slug)} label="store link" />} />
      <Row icon={Building2} label="Settlement wallet" value={shortAddress(merchant.recipient, 4)} last trailing={<CopyButton value={merchant.recipient} label="wallet address" />} />
    </Group>

    <Group title="Payouts" footer="Bank payouts run on Pollar’s test environment, so the transfer to your bank is simulated.">
      <Row icon={ArrowDown} label="Top up from my wallet" onPress={() => router.push('/top-up')} />
      <Row icon={ArrowUp} label="Withdraw to bank or address" onPress={() => void openWithdraw(session)} last />
    </Group>

    <Group title="Linked wallet" footer={error || (workspace.demo
      ? 'In the shared demo store your wallet is verified with a signature but not saved, so the next visitor starts fresh.'
      : 'Prove you control a Solana wallet on this phone with Mobile Wallet Adapter. It is separate from your Pollar settlement wallet.')}>
      <Row icon={linkedAddress ? Link2 : Smartphone}
        label={linkedAddress ? (workspace.linkedWallet ? 'Linked' : 'Verified') : busy ? 'Waiting for your wallet…' : account ? 'Sign to verify' : 'Connect a wallet'}
        value={linkedAddress ? shortAddress(linkedAddress, 5) : undefined}
        onPress={linkedAddress ? undefined : () => void link()} last />
    </Group>

    <Group title="More">
      <Row icon={LayoutDashboard} label="Web dashboard" onPress={() => void openSignedIn(session, '/dashboard')} />
      <Row icon={Globe} label="Docs" onPress={() => openPage('/docs')} />
      <Row icon={FileText} label="Terms of service" onPress={() => openPage('/terms')} />
      <Row icon={Shield} label="Privacy policy" onPress={() => openPage('/privacy')} />
      <Row icon={Network} label="Network" value={'Solana devnet · v' + (Constants.expoConfig?.version ?? '1.0.0')} last />
    </Group>

    <Group>
      <Row icon={LogOut} label="Sign out" destructive onPress={confirmSignOut} last />
    </Group>
  </Screen>
}
