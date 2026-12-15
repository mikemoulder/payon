import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  type AppIdentity,
  type AuthorizationResult,
  type MobileWallet,
  SolanaMobileWalletAdapterError,
  SolanaMobileWalletAdapterErrorCode,
  SolanaMobileWalletAdapterProtocolError,
  SolanaMobileWalletAdapterProtocolErrorCode,
  transact,
} from '@solana-mobile/mobile-wallet-adapter-protocol'
import { type Address, getAddressDecoder, getBase58Decoder } from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'
import { Base64 } from 'js-base64'
import { createContext, PropsWithChildren, useContext, useMemo } from 'react'
import { walletIdentity } from '@/constants/app-config'

export interface WalletAccount {
  address: Address
  label: string
}

export interface MobileWalletContextValue {
  account?: WalletAccount
  chain: string
  connect: () => Promise<WalletAccount>
  disconnect: () => Promise<void>
  /**
   * The wallet signs and sends, as Mobile Wallet Adapter 2.0 requires every wallet to support, and returns the
   * signature. Wallets warn about, or refuse, sign-only requests from apps they do not know.
   */
  signAndSend: (base64: string) => Promise<string>
  /** False until the last wallet connection has been looked up. */
  restored: boolean
  signMessages: (message: Uint8Array) => Promise<Uint8Array>
}

/** What PayOn keeps on the phone for one cluster: the wallet's permission token and the account it approved. */
interface Stored {
  authToken: string
  account: WalletAccount
  /** The approved account as the wallet names it (base64), for signMessages. */
  base64Address: string
}

const MobileWalletContext = createContext<MobileWalletContextValue>({} as MobileWalletContextValue)

export function useMobileWallet() {
  return useContext(MobileWalletContext)
}

/**
 * The wallet connection, over Solana Mobile Wallet Adapter: any MWA wallet on the phone (Seeker Wallet,
 * Phantom, Solflare, Backpack) opens, approves PayOn once, and signs each payment.
 */
export function MobileWalletProvider({ children, cluster, identity }: PropsWithChildren<{ cluster: SolanaCluster; identity: AppIdentity }>) {
  const chain = cluster.id
  const queryClient = useQueryClient()
  const storageKey = `payon.wallet.${chain}`
  const queryKey = useMemo(() => ['mwa-authorization', chain], [chain])
  const { data: stored, isFetched } = useQuery({
    queryKey,
    queryFn: async () => {
      const raw = await AsyncStorage.getItem(storageKey).catch(() => null)
      try { return raw ? (JSON.parse(raw) as Stored) : null } catch { return null }
    },
    staleTime: Infinity,
  })

  const value = useMemo<MobileWalletContextValue>(() => {
    async function save(next: Stored | null) {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, next)
      await (next ? AsyncStorage.setItem(storageKey, JSON.stringify(next)) : AsyncStorage.removeItem(storageKey)).catch(() => undefined)
    }

    function remember(result: AuthorizationResult): Stored {
      const first = result.accounts[0]
      if (!first) throw Object.assign(new Error('The wallet approved no account'), { code: 'wallet-error' })
      const address = getAddressDecoder().decode(Base64.toUint8Array(first.address)) as Address
      return { authToken: result.auth_token, base64Address: first.address, account: { address, label: first.label ?? address } }
    }

    /** One wallet session: authorizes silently with the saved token (or asks once), then runs `work`. */
    async function session<T>(work: (wallet: MobileWallet, current: Stored) => Promise<T>): Promise<T> {
      // Asked before the wallet opens, so the lookup does not hold the wallet session open.
      const named = await walletIdentity().catch(() => identity)
      try {
        return await transact(async (wallet) => {
          let result: AuthorizationResult
          try {
            result = await wallet.authorize({ chain, identity: named, auth_token: stored?.authToken })
          } catch (cause) {
            if (!stored || !isProtocol(cause, SolanaMobileWalletAdapterProtocolErrorCode.ERROR_AUTHORIZATION_FAILED)) throw cause
            // The saved token is revoked, expired or was issued under another identity: forget it and ask
            // once more in this same session.
            await save(null)
            result = await wallet.authorize({ chain, identity: named })
          }
          const current = remember(result)
          if (current.authToken !== stored?.authToken || current.account.address !== stored?.account.address) await save(current)
          return work(wallet, current)
        })
      } catch (cause) {
        throw walletError(cause)
      }
    }

    function connected() {
      if (!stored) throw Object.assign(new Error('Connect a wallet first'), { code: 'not-connected' })
      return stored
    }

    return {
      account: stored?.account,
      chain,
      restored: isFetched,
      async connect() {
        return session(async (_wallet, current) => current.account)
      },
      async disconnect() {
        await save(null)
      },
      async signAndSend(base64) {
        connected()
        return session(async (wallet) => {
          const { signatures } = await wallet.signAndSendTransactions({ payloads: [base64] })
          if (!signatures[0]) throw Object.assign(new Error('The wallet returned no signature'), { code: 'wallet-error' })
          return getBase58Decoder().decode(Base64.toUint8Array(signatures[0]))
        })
      },
      async signMessages(message) {
        connected()
        return session(async (wallet, current) => {
          const { signed_payloads } = await wallet.signMessages({ addresses: [current.base64Address], payloads: [Base64.fromUint8Array(message)] })
          return Base64.toUint8Array(signed_payloads[0])
        })
      },
    }
  }, [chain, identity, isFetched, queryClient, queryKey, storageKey, stored])

  return <MobileWalletContext.Provider value={value}>{children}</MobileWalletContext.Provider>
}

function isProtocol(cause: unknown, code: number) {
  return cause instanceof SolanaMobileWalletAdapterProtocolError && cause.code === code
}

/** Gives every wallet failure one of the codes payErrorMessage explains to the customer. */
function walletError(cause: unknown): Error {
  const code = (() => {
    if (cause instanceof SolanaMobileWalletAdapterProtocolError) {
      if (cause.code === SolanaMobileWalletAdapterProtocolErrorCode.ERROR_AUTHORIZATION_FAILED) return 'authorization-declined'
      if (cause.code === SolanaMobileWalletAdapterProtocolErrorCode.ERROR_NOT_SIGNED) return 'request-declined'
      return 'wallet-error'
    }
    if (cause instanceof SolanaMobileWalletAdapterError) {
      switch (cause.code) {
        case SolanaMobileWalletAdapterErrorCode.ERROR_WALLET_NOT_FOUND: return 'no-wallet-found'
        case SolanaMobileWalletAdapterErrorCode.ERROR_SESSION_CLOSED:
        case SolanaMobileWalletAdapterErrorCode.ERROR_ASSOCIATION_CANCELLED: return 'session-closed'
        case SolanaMobileWalletAdapterErrorCode.ERROR_SESSION_TIMEOUT: return 'association-failed'
      }
      return 'wallet-error'
    }
    if (typeof cause === 'object' && cause && 'code' in cause) return String((cause as { code: unknown }).code)
    // The native module reports a missing wallet as a plain error from Android's activity launcher.
    if (cause instanceof Error && /no.*(wallet|activity)|ActivityNotFound/i.test(cause.message)) return 'no-wallet-found'
    return 'wallet-error'
  })()
  return Object.assign(cause instanceof Error ? cause : new Error(String(cause)), { code })
}
