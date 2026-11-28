import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { ArrowDown, ArrowUp, Plus, QrCode, ReceiptText, ShieldAlert, Smartphone } from 'lucide-react-native'
import { formatSol, formatUsdc } from '@devpack/contracts'
import { greeting, initials, splitAmount } from '@/features/merchant/ledger'
import { LedgerRow } from '@/features/merchant/ledger-row'
import { openWithdraw } from '@/features/merchant/links'
import { useWorkspace } from '@/features/merchant/session'
import { useLinkWallet } from '@/features/merchant/use-link-wallet'
import { Button, Card, Divider, Empty, IconBubble, Notice, Pill, QuickAction, Screen, SectionHeader, Text } from '@/features/ui/primitives'
import { fonts, radius, space, useTheme } from '@/features/ui/theme'

export default function Home() {
  const theme = useTheme()
  const { workspace, analytics, items, refresh, refreshing, error, session } = useWorkspace()
  const wallet = useLinkWallet()
  const merchant = workspace?.merchant
  if (!workspace || !merchant) return null
  const review = items.filter((item) => item.status === 'review').length
  // Expired checkouts were never paid; Home shows money in and money on its way, Activity keeps everything.
  const recent = items.filter((item) => item.status !== 'expired').slice(0, 5)
  const balance = workspace.usdcBalance === null ? null : splitAmount('USDC', workspace.usdcBalance)

  return <Screen refreshing={refreshing} onRefresh={() => void refresh()}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Text variant="callout" tone="secondary">{greeting()}</Text>
        <Text variant="title" numberOfLines={1}>{merchant.name}</Text>
      </View>
      <Pill label="Devnet" tone="pending" dot />
      <Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={() => router.navigate('/account')}
        style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="caption" tone="inverse" style={{ fontFamily: fonts.bold, fontSize: 14 }}>{initials(merchant.name)}</Text>
      </Pressable>
    </View>

    <View style={{ backgroundColor: theme.hero, borderRadius: radius.xl, padding: space.xl, gap: space.xl, borderWidth: theme.scheme === 'dark' ? 0.5 : 0, borderColor: theme.hairline }}>
      <View style={{ gap: 6 }}>
        <Text variant="callout" tone="heroMuted">Available balance</Text>
        {balance ? <View style={{ flexDirection: 'row', alignItems: 'flex-end' }} accessible accessibilityLabel={formatUsdc(workspace.usdcBalance ?? '0') + ' USDC'}>
          <Text variant="display" tone="heroInk" numeric>{balance.whole}</Text>
          <Text variant="title" tone="heroMuted" numeric style={{ marginBottom: 6 }}>.{balance.fraction}</Text>
          <Text variant="headline" tone="heroMuted" style={{ marginBottom: 9, marginLeft: 8 }}>USDC</Text>
        </View> : <Text variant="title" tone="heroInk">Balance unavailable</Text>}
        <Text variant="callout" tone="heroMuted" numeric>{workspace.solBalance === null ? 'SOL unavailable' : '+ ' + formatSol(workspace.solBalance) + ' SOL'}</Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <QuickAction onHero label="Charge" icon={Plus} onPress={() => router.navigate('/sell')} />
        <QuickAction onHero label="Withdraw" icon={ArrowUp} onPress={() => void openWithdraw(session)} />
        <QuickAction onHero label="Store QR" icon={QrCode} onPress={() => router.navigate('/store')} />
        <QuickAction onHero label="Top up" icon={ArrowDown} onPress={() => router.push('/top-up')} />
      </View>
    </View>

    {Boolean(error) && <Notice tone="negative" title="Showing the last update" body={error} />}
    {review > 0 && <Pressable onPress={() => router.navigate({ pathname: '/activity', params: { filter: 'review' } })}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: theme.negativeSoft, borderRadius: radius.md, padding: space.lg }}>
        <ShieldAlert size={22} color={theme.negative} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" tone="negative">{review === 1 ? '1 payment needs review' : review + ' payments need review'}</Text>
          <Text variant="caption" tone="secondary">The chain shows something that doesn’t match the checkout exactly.</Text>
        </View>
      </View>
    </Pressable>}

    {!workspace.linkedWallet && !wallet.verified && <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <IconBubble icon={Smartphone} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">Link your Solana wallet</Text>
          <Text variant="caption" tone="secondary">Sign one message in your wallet app to prove it’s yours. Then top up from it any time.</Text>
        </View>
      </View>
      {Boolean(wallet.error) && <Text variant="caption" tone="negative">{wallet.error}</Text>}
      <Button size="md" title={wallet.account ? 'Sign to verify' : 'Connect wallet'} busy={wallet.busy} onPress={() => void wallet.link()} />
    </Card>}

    {analytics && <WeekCard days={analytics.days.slice(-7)} />}

    <View style={{ gap: space.md }}>
      <SectionHeader title="Recent activity" action={items.length ? 'See all' : undefined} onAction={() => router.navigate('/activity')} />
      <Card padded={false}>
        {recent.length ? recent.map((item, index) => <View key={item.key}>
          {index > 0 && <Divider inset={70} />}
          <LedgerRow item={item} />
        </View>) : <Empty icon={ReceiptText} title="No payments yet" body="Charge a customer at the counter or share your store link. Verified payments appear here." />}
      </Card>
    </View>
  </Screen>
}

/** The last seven days of verified USDC, one bar a day, today in full ink. */
function WeekCard({ days }: { days: { date: string; usdc: string; sales: number }[] }) {
  const theme = useTheme()
  const total = days.reduce((sum, day) => sum + BigInt(day.usdc), 0n)
  const sales = days.reduce((sum, day) => sum + day.sales, 0)
  const max = days.reduce((top, day) => BigInt(day.usdc) > top ? BigInt(day.usdc) : top, 0n)
  const { whole, fraction } = splitAmount('USDC', total.toString())
  return <Card style={{ gap: space.lg }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <View style={{ gap: 2 }}>
        <Text variant="caption" tone="secondary">Last 7 days</Text>
        <Text variant="title" numeric>{whole}.{fraction} <Text variant="callout" tone="secondary">USDC</Text></Text>
      </View>
      <Pill label={sales === 1 ? '1 sale' : sales + ' sales'} />
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 92, gap: 10 }}>
      {days.map((day, index) => {
        const value = BigInt(day.usdc)
        const height = max > 0n ? Math.max(6, Number((value * 80n) / max)) : 6
        const today = index === days.length - 1
        return <View key={day.date} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
          <View style={{ width: '100%', height, borderRadius: 6, backgroundColor: today ? theme.ink : value > 0n ? theme.tertiary : theme.sunken }} />
          <Text variant="caption" tone={today ? 'ink' : 'tertiary'} style={{ fontSize: 11 }}>
            {new Date(day.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'narrow' })}
          </Text>
        </View>
      })}
    </View>
  </Card>
}
