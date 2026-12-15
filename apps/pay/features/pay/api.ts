import { apiOrigin, type Network } from '@/constants/app-config'
import type { Currency } from './money'

export type Bill = { network: Network; currency: Currency; fiatMinor: string; usdc: string; recipient: string; label: string; expiresAt: number; reference: string; rate: number }
export type Receipt = { signature: string; payer: string; paidWith: { mint: string; amount: string; decimals: number }; usdc: string; feeLamports: number; at: number | null; final: boolean }
export type BillState = { bill: Bill; status: 'open' | 'confirming' | 'paid' | 'expired'; receipt: Receipt | null }
export type Option = { mint: string; symbol: string; name: string; image: string | null; decimals: number; expected: string; maximum: string; cost: number; liquidityUsd: number | null; tradesLastHour: number | null; score: number | null; via: string[] }
export type Refusal = { mint: string; symbol: string; name: string; image: string | null; valueUsd: number; code: string; reason: string }
export type Options = { options: Option[]; refusals: Refusal[]; checked: number; fee: { lamports: string; opensSellerAccount: boolean; enough: boolean }; quotedAt: number }
export type WalletToken = { mint: string; symbol: string; name: string; image: string | null; decimals: number; raw: string; valueUsd: number; spendableUsd: number; liquidityUsd: number | null; change24h: number | null; imported: boolean }
export type TokenInfo = { mint: string; symbol: string; name: string; image: string | null; decimals: number; priceUsd: number | null; held: string | null }
export type SwapQuote = { inAmount: string; outAmount: string; minimumOut: string; inDecimals: number; outDecimals: number; inUsd: number | null; outUsd: number | null; cost: number | null; priceImpact: number; slippageBps: number; via: string[]; quotedAt: number }
export type Sent = { signature: string; status: 'confirmed' | 'sent' }
export type WalletView = { network: Network; perUsd: Record<Currency, number>; totalUsd: number; spendableUsd: number; sol: string; tokens: WalletToken[] }

/** An answer from PayOn's server. Its message is written for the customer. */
export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) { super(message) }
}

async function call<T>(path: string, body?: unknown, timeoutMs = 30_000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(apiOrigin + path, { method: body ? 'POST' : 'GET', signal: controller.signal, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    const result = await response.json().catch(() => null)
    if (!response.ok || !result) throw new ApiError(result?.error ?? 'PayOn is not answering. Try again in a moment.', result?.code ?? 'unavailable', response.status)
    return result as T
  } catch (cause) {
    if (controller.signal.aborted) throw new Error('Request timed out')
    throw cause
  } finally { clearTimeout(timer) }
}

export const api = {
  bill: (token: string) => call<BillState>(`/api/bills/${token}`),
  wallet: (address: string, network: Network, extra: string[] = []) => call<WalletView>(`/api/wallet/${address}?network=${network}${extra.length ? `&extra=${extra.join(',')}` : ''}`),
  token: (mint: string, network: Network, wallet?: string) => call<TokenInfo>(`/api/token/${encodeURIComponent(mint)}?network=${network}${wallet ? `&wallet=${wallet}` : ''}`),
  transfer: (input: { wallet: string; network: Network; mint: string; to: string; amount: string }) => call<{ transaction: string; opensAccount?: boolean }>('/api/transfer', input),
  swapQuote: (input: { inputMint: string; outputMint: string; amount: string }) => call<SwapQuote>('/api/swap/quote', input),
  swapBuild: (input: { wallet: string; inputMint: string; outputMint: string; amount: string }) => call<{ transaction: string; outAmount: string; minimumOut: string }>('/api/swap/build', input),
  relay: (input: { wallet: string; network: Network; transaction: string }) => call<Sent>('/api/relay', input, 70_000),
  status: (signature: string, network: Network) => call<{ signature: string; status: 'confirmed' | 'sent' | 'failed' | 'unknown' }>(`/api/tx/${signature}?network=${network}`),
  options: (token: string, wallet: string) => call<Options>('/api/options', { token, wallet }),
  build: (token: string, wallet: string, mint: string) => call<{ transaction: string; option: Option; opensSellerAccount: boolean }>('/api/build', { token, wallet, mint }),
  submit: (token: string, wallet: string, transaction: string) => call<{ signature: string; status: 'confirming' | 'sent' }>('/api/submit', { token, wallet, transaction }, 70_000),
}
