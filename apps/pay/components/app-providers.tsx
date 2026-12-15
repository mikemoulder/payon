import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PropsWithChildren } from 'react'
import { MobileWalletProvider } from '@/components/mobile-wallet-provider'
import { clusters, identity } from '@/constants/app-config'
import { SettingsProvider, useSettings } from '@/features/settings/settings'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 5_000 } } })

export function AppProviders({ children }: PropsWithChildren) {
  return <QueryClientProvider client={queryClient}><SettingsProvider><Wallet>{children}</Wallet></SettingsProvider></QueryClientProvider>
}

/** Real and practice money use separate wallet authorizations, one per Solana cluster. */
function Wallet({ children }: PropsWithChildren) {
  const { network } = useSettings()
  return <MobileWalletProvider cluster={clusters[network]} identity={identity}>{children}</MobileWalletProvider>
}
