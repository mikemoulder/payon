import type { Address } from '@solana/kit'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'
import { createContext, type PropsWithChildren, useContext, useMemo, useState } from 'react'

/**
 * Browser preview only, for checking layouts and recording the demo. Mobile Wallet Adapter is Android-only,
 * so here the "wallet" is either a public address that can never sign (EXPO_PUBLIC_PREVIEW_WALLET), or a
 * signer the recorder runs on its own machine (EXPO_PUBLIC_DEMO_SIGNER, a localhost URL) that holds a
 * demo key, signs and sends. Neither exists in the Android app.
 */
type Account = { address: Address; label: string }
type Value = { account?: Account; chain: string; restored: boolean; connect: () => Promise<Account>; disconnect: () => Promise<void>; signAndSend: (base64: string) => Promise<string> }
const Context = createContext<Value>({} as Value)
export const useMobileWallet = () => useContext(Context)

export function MobileWalletProvider({ children, cluster }: PropsWithChildren<{ cluster: SolanaCluster; identity: unknown }>) {
  const preview = process.env.EXPO_PUBLIC_PREVIEW_WALLET as Address | undefined
  const signer = process.env.EXPO_PUBLIC_DEMO_SIGNER
  const [account, setAccount] = useState<Account | undefined>()
  const value = useMemo<Value>(() => ({
    account, chain: cluster.id, restored: true,
    async connect() {
      const next = signer ? { address: (await (await fetch(`${signer}/address`)).json()).address as Address, label: 'Demo wallet' } : preview ? { address: preview, label: 'Preview' } : null
      if (!next) throw new Error('No preview wallet is set')
      setAccount(next)
      return next
    },
    async disconnect() { setAccount(undefined) },
    async signAndSend(base64) {
      if (!signer) throw Object.assign(new Error('The preview cannot sign'), { code: 'request-declined' })
      const response = await fetch(`${signer}/sign-and-send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ transaction: base64, chain: cluster.id }) })
      const result = await response.json() as { signature?: string; error?: string }
      if (!response.ok || !result.signature) throw Object.assign(new Error(result.error ?? 'The demo signer failed'), { code: 'wallet-error' })
      return result.signature
    },
  }), [account, cluster.id, preview, signer])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
