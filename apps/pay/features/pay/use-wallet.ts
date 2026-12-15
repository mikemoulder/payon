import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@/components/mobile-wallet-provider'
import { useSettings } from '@/features/settings/settings'
import { api } from './api'

/** The connected wallet's tokens, with any the owner imported by address. */
export function useWallet() {
  const { account } = useMobileWallet()
  const { network, imported } = useSettings()
  const extra = imported[network]
  const address = account?.address
  return useQuery({ queryKey: ['wallet', network, address, extra.join(',')], queryFn: () => api.wallet(address!, network, extra), enabled: Boolean(address), refetchInterval: 60_000 })
}
