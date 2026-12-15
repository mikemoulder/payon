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
import {
  Address,
  type Base64EncodedWireTransaction,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getAddressDecoder,
  getTransactionEncoder,
  Instruction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Client, createDefaultClient, SolanaCluster } from '@wallet-ui/react-native-kit'
import { createContext, PropsWithChildren, useContext, useMemo } from 'react'
import { Base64 } from 'js-base64'
import { online } from '@/features/merchant/after-wallet'

export interface SeekerWalletAccount {
  address: Address
  label: string
}

export interface SeekerWalletContextValue {
  account?: SeekerWalletAccount
  chain: string
  client: Client
  connect: () => Promise<SeekerWalletAccount>
  disconnect: () => Promise<void>
  identity: AppIdentity
  sendTransactions: (instructions: Instruction[]) => Promise<string>
  signMessages: (message: Uint8Array) => Promise<Uint8Array>
}

/** What the app keeps on the phone: the wallet's permission token and the account it approved. */
interface Stored {
  authToken: string
  account: SeekerWalletAccount
  /** The approved account as the wallet names it (base64), for signMessages. */
  base64Address: string
}

const SeekerWalletContext = createContext<SeekerWalletContextValue>({} as SeekerWalletContextValue)

export function useSeekerWallet() {
  return useContext(SeekerWalletContext)
}

/**
 * The wallet on this phone, over Solana Mobile Wallet Adapter: any MWA wallet (Seeker Wallet, Phantom,
 * Solflare, Backpack) approves the app once, then signs in short sessions that reuse its token.
 */
export function SeekerWalletProvider({
  children,
  cluster,
  identity,
}: PropsWithChildren<{ cluster: SolanaCluster; identity: AppIdentity }>) {
  const chain = cluster.id
  const queryClient = useQueryClient()
  const storageKey = `payon-business.wallet.${chain}`
  const queryKey = useMemo(() => ['mwa-authorization', chain], [chain])
  const { data: stored } = useQuery({
    queryKey,
    queryFn: async () => {
      const raw = await AsyncStorage.getItem(storageKey).catch(() => null)
      try { return raw ? (JSON.parse(raw) as Stored) : null } catch { return null }
    },
    staleTime: Infinity,
  })
  const client = useMemo(() => createDefaultClient(cluster), [cluster])

  const value = useMemo<SeekerWalletContextValue>(() => {
    async function save(next: Stored | null) {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, next)
      await (next ? AsyncStorage.setItem(storageKey, JSON.stringify(next)) : AsyncStorage.removeItem(storageKey)).catch(() => undefined)
    }

    /** One wallet session: authorizes silently with the saved token (or asks once), then runs `work`. */
    async function session<T>(work: (wallet: MobileWallet, current: Stored) => Promise<T>): Promise<T> {
      try {
        return await transact(async (wallet) => {
          let result: AuthorizationResult
          try {
            result = await wallet.authorize({ chain, identity, auth_token: stored?.authToken })
          } catch (cause) {
            // A revoked or expired token: forget it so the next tap asks the wallet afresh.
            if (stored && cause instanceof SolanaMobileWalletAdapterProtocolError &&
              cause.code === SolanaMobileWalletAdapterProtocolErrorCode.ERROR_AUTHORIZATION_FAILED) await save(null)
            throw cause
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
      if (!stored) throw new Error('Connect a wallet first')
      return stored.account
    }

    return {
      account: stored?.account,
      chain,
      client,
      async connect() {
        return session(async (_wallet, current) => current.account)
      },
      async disconnect() {
        await save(null)
      },
      identity,
      async sendTransactions(instructions) {
        const { address } = connected()
        const { value: latestBlockhash } = await online(() => client.rpc.getLatestBlockhash().send())
        const transaction = pipe(
          createTransactionMessage({ version: 0 }),
          (message) => setTransactionMessageFeePayer(address, message),
          (message) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, message),
          (message) => appendTransactionMessageInstructions(instructions, message),
          compileTransaction,
        )
        const payload = Base64.fromUint8Array(new Uint8Array(getTransactionEncoder().encode(transaction)))
        // The wallet only signs; PayOn submits to this app's own cluster (devnet), so the transfer goes
        // through whichever network the wallet app itself is set to.
        const signed = await session(async (wallet) => (await wallet.signTransactions({ payloads: [payload] })).signed_payloads[0])
        // Resending the same signed transaction is safe: Solana deduplicates it by signature.
        return await online(() => client.rpc.sendTransaction(signed as Base64EncodedWireTransaction,
          { encoding: 'base64', preflightCommitment: 'confirmed' }).send())
      },
      async signMessages(message) {
        connected()
        return session(async (wallet, current) => {
          const { signed_payloads } = await wallet.signMessages({ addresses: [current.base64Address], payloads: [Base64.fromUint8Array(message)] })
          return Base64.toUint8Array(signed_payloads[0])
        })
      },
    }
  }, [chain, client, identity, queryClient, queryKey, storageKey, stored])

  return <SeekerWalletContext.Provider value={value}>{children}</SeekerWalletContext.Provider>
}

function remember(result: AuthorizationResult): Stored {
  const first = result.accounts[0]
  if (!first) throw Object.assign(new Error('The wallet approved no account'), { code: 'wallet-error' })
  const address = getAddressDecoder().decode(Base64.toUint8Array(first.address)) as Address
  return { authToken: result.auth_token, base64Address: first.address, account: { address, label: first.label ?? address } }
}

/** Gives every wallet failure one of the codes walletErrorMessage explains. */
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
    if (cause instanceof Error && /no.*(wallet|activity)|ActivityNotFound/i.test(cause.message)) return 'no-wallet-found'
    return 'wallet-error'
  })()
  return Object.assign(cause instanceof Error ? cause : new Error(String(cause)), { code })
}
