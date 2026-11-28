import type { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'
import { createContext, PropsWithChildren, useContext, useMemo } from 'react'
import type { SeekerWalletContextValue } from './seeker-wallet-provider'

/**
 * Seeker Connect (Mobile Wallet Adapter) exists only on Android. The web build of the merchant app,
 * used for previews, gets this stand-in: every wallet action says it needs the Android app.
 */
const unavailable = () => Promise.reject(new Error('Linking a wallet needs the PayOn Android app.'))
const SeekerWalletContext = createContext<SeekerWalletContextValue>({} as SeekerWalletContextValue)

export function useSeekerWallet() {
  return useContext(SeekerWalletContext)
}

export function SeekerWalletProvider({ children, cluster, identity }: PropsWithChildren<{ cluster: SolanaCluster; identity: DappIdentity }>) {
  const value = useMemo(() => ({
    chain: cluster.id, identity, client: undefined as never,
    connect: unavailable, disconnect: async () => undefined, sendTransactions: unavailable, signIn: unavailable, signMessages: unavailable,
  }) as SeekerWalletContextValue, [cluster.id, identity])
  return <SeekerWalletContext.Provider value={value}>{children}</SeekerWalletContext.Provider>
}
