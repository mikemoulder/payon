import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { ClipboardPaste, Search } from 'lucide-react-native'
import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api, ApiError } from '@/features/pay/api'
import { tokenAmount } from '@/features/pay/money'
import { useSettings } from '@/features/settings/settings'
import { BottomBar, Button, Notice, Screen, Text } from '@/features/ui/primitives'
import { fonts, radius, space, useTheme } from '@/features/ui/theme'
import { TokenRow } from '@/features/ui/token-row'
import { TopBar } from '@/features/ui/top-bar'

const isAddress = (value: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)

export default function Import() {
  const theme = useTheme()
  const router = useRouter()
  const { account } = useSeekerWallet()
  const { network, imported, importToken } = useSettings()
  const [text, setText] = useState('')
  const mint = text.trim()
  const valid = isAddress(mint)
  const found = useQuery({ queryKey: ['token', network, mint, account?.address], queryFn: () => api.token(mint, network, account?.address), enabled: valid, retry: false })
  const already = imported[network].includes(mint)
  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen>
      <TopBar title="Import a token" />
      <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>PayOn lists tokens with a market price on CoinGecko. Add any other token by its mint address.</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: theme.surface, borderRadius: radius.md, paddingHorizontal: space.lg, minHeight: 56 }}>
        <Search size={18} color={theme.secondary} />
        <TextInput value={text} onChangeText={setText} placeholder="Token mint address" placeholderTextColor={theme.tertiary} autoCapitalize="none" autoCorrect={false}
          style={{ flex: 1, color: theme.ink, fontFamily: fonts.medium, fontSize: 16, paddingVertical: 14 }} accessibilityLabel="Token mint address" />
        <Button size="sm" kind="ghost" icon={ClipboardPaste} title="Paste" onPress={() => void Clipboard.getStringAsync().then((v) => setText(v.trim()))} />
      </View>
      {mint.length > 0 && !valid && <Text variant="callout" tone="negative" style={{ textAlign: 'center' }}>That is not a Solana address.</Text>}
      {found.isLoading && <View style={{ height: 72, borderRadius: radius.md, backgroundColor: theme.surface }} />}
      {found.isError && <Notice tone="negative" title="Token not found" body={found.error instanceof ApiError ? found.error.message : 'Check the address and your connection.'} />}
      {found.data && <TokenRow image={found.data.image} symbol={found.data.symbol} title={found.data.symbol} subtitle={found.data.name}
        value={found.data.held === null ? undefined : `${tokenAmount(found.data.held, found.data.decimals)}`} detail={found.data.held === null ? undefined : 'in your wallet'} />}
      {found.data && !found.data.priceUsd && <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>CoinGecko has no price for this token yet, so it shows without a value and cannot pay bills.</Text>}
    </Screen>
    <BottomBar>
      <Button title={already ? 'Already imported' : 'Import token'} disabled={!found.data || already} onPress={() => { if (found.data) { importToken(found.data.mint); router.back() } }} />
    </BottomBar>
  </View>
}
