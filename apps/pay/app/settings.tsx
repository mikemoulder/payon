import { Check } from 'lucide-react-native'
import { Linking } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { currencies, short } from '@/features/pay/money'
import { useSettings } from '@/features/settings/settings'
import { Group, Row, Screen } from '@/features/ui/primitives'
import { useTheme } from '@/features/ui/theme'
import { TopBar } from '@/features/ui/top-bar'

export default function Settings() {
  const theme = useTheme()
  const { account, disconnect } = useSeekerWallet()
  const { currency, network, setCurrency, setNetwork } = useSettings()
  const tick = <Check size={20} color={theme.positive} strokeWidth={2.6} />
  return <Screen tabs={false}>
    <TopBar title="Settings" />
    <Group title="Show my money in">
      {currencies.map((item, index) => <Row choice key={item.code} label={item.name} value={item.symbol} trailing={item.code === currency ? tick : undefined} onPress={item.code === currency ? undefined : () => setCurrency(item.code)} last={index === currencies.length - 1} />)}
    </Group>
    <Group title="Kind of money" footer="Practice uses test USDC on Solana devnet with live CoinGecko rates. Your wallet app must be set to Devnet.">
      <Row choice label="Real money" trailing={network === 'mainnet' ? tick : undefined} onPress={network === 'mainnet' ? undefined : () => setNetwork('mainnet')} />
      <Row choice label="Practice money" trailing={network === 'devnet' ? tick : undefined} onPress={network === 'devnet' ? undefined : () => setNetwork('devnet')} last />
    </Group>
    {account && <Group title="Wallet"><Row label="Connected" value={short(account.address)} /><Row label="Disconnect" destructive onPress={() => void disconnect().catch(() => undefined)} last /></Group>}
    <Group title="About"><Row label="Data by CoinGecko API" onPress={() => void Linking.openURL('https://www.coingecko.com/en/api')} last /></Group>
  </Screen>
}
