import type { Address } from '@solana/kit'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'
import { createContext, type PropsWithChildren, useContext, useMemo, useState } from 'react'

/** Browser preview only, for checking layouts. It can look at a public address and can never sign. */
type Value = { account?: { address: Address; label: string }; chain: string; restored: boolean; connect: () => Promise<{ address: Address; label: string }>; disconnect: () => Promise<void>; signTransaction: (base64: string) => Promise<string> }
const Context = createContext<Value>({} as Value)
export const useMobileWallet = () => useContext(Context)

export function MobileWalletProvider({ children, cluster }: PropsWithChildren<{ cluster: SolanaCluster; identity: unknown }>) {
  const preview = process.env.EXPO_PUBLIC_PREVIEW_WALLET as Address | undefined
  const [connected, setConnected] = useState(false)
  const value = useMemo<Value>(() => {
    const account = preview && { address: preview, label: 'Preview' }
    return {
      account: connected ? account : undefined, chain: cluster.id, restored: true,
      async connect() { if (!account) throw new Error('No preview wallet is set'); setConnected(true); return account },
      async disconnect() { setConnected(false) },
      async signTransaction() { throw Object.assign(new Error('The preview cannot sign'), { code: 'request-declined' }) },
    }
  }, [cluster.id, connected, preview])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
