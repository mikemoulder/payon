import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react-native'
import { Linking, Pressable } from 'react-native'
import { useMobileWallet } from '@/components/mobile-wallet-provider'
import { api } from '@/features/pay/api'
import { currencies, short } from '@/features/pay/money'
import { type Appearance, useSettings } from '@/features/settings/settings'
import { Group, Row, Screen, Text } from '@/features/ui/primitives'
import { useTheme } from '@/features/ui/theme'
import { TopBar } from '@/features/ui/top-bar'

const looks: [Appearance, string][] = [['system', 'Same as phone'], ['light', 'Light'], ['dark', 'Dark']]

export default function Settings() {
  const theme = useTheme()
  const { account, disconnect } = useMobileWallet()
  const { currency, network, appearance, imported, setCurrency, setNetwork, setAppearance, removeToken } = useSettings()
  const tick = <Check size={20} color={theme.ink} strokeWidth={2.6} />
  const mine = imported[network]
  const names = useQuery({ queryKey: ['imported-names', network, mine.join(',')], queryFn: () => Promise.all(mine.map((mint) => api.token(mint, network).catch(() => null))), enabled: mine.length > 0, staleTime: 300_000 })
  return <Screen>
    <TopBar title="Settings" />
    <Group title="Show balances in" footer="Bills always show the seller’s own currency.">
      {currencies.map((item, index) => <Row choice key={item.code} label={item.name} value={item.symbol} trailing={item.code === currency ? tick : undefined} onPress={item.code === currency ? undefined : () => setCurrency(item.code)} last={index === currencies.length - 1} />)}
    </Group>
    <Group title="Appearance">
      {looks.map(([value, label], index) => <Row choice key={value} label={label} trailing={appearance === value ? tick : undefined} onPress={appearance === value ? undefined : () => setAppearance(value)} last={index === looks.length - 1} />)}
    </Group>
    <Group title="Kind of money" footer="Practice uses test USDC on Solana devnet with live CoinGecko rates. Your wallet app must be set to Devnet.">
      <Row choice label="Real money" trailing={network === 'mainnet' ? tick : undefined} onPress={network === 'mainnet' ? undefined : () => setNetwork('mainnet')} />
      <Row choice label="Practice money" trailing={network === 'devnet' ? tick : undefined} onPress={network === 'devnet' ? undefined : () => setNetwork('devnet')} last />
    </Group>
    {mine.length > 0 && <Group title="Imported tokens" footer="Removing one only hides it here. It stays in your wallet.">
      {mine.map((mint, index) => <Row key={mint} label={names.data?.[index]?.symbol ?? short(mint)} value={short(mint)} last={index === mine.length - 1}
        trailing={<Pressable accessibilityRole="button" accessibilityLabel={`Remove ${names.data?.[index]?.symbol ?? mint}`} hitSlop={8} onPress={() => removeToken(mint)}><Text variant="callout" tone="negative">Remove</Text></Pressable>} />)}
    </Group>}
    {account && <Group title="Wallet"><Row label="Connected" value={short(account.address)} /><Row label="Disconnect" destructive onPress={() => void disconnect().catch(() => undefined)} last /></Group>}
    <Group title="About"><Row label="Prices by CoinGecko API" onPress={() => void Linking.openURL('https://www.coingecko.com/en/api')} last /></Group>
  </Screen>
}
