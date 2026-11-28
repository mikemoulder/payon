import { isNetworkFailure, offlineMessage } from './network'

/** Seeker Connect's error codes (and an empty devnet wallet) in the merchant's words. */
export function walletErrorMessage(cause: unknown, fallback: string) {
  const code = typeof cause === 'object' && cause && 'code' in cause ? String((cause as { code: unknown }).code) : ''
  const message = cause instanceof Error ? cause.message : ''
  switch (code) {
    case 'no-wallet-found': return 'No Solana wallet app is installed on this phone. Install Phantom, Solflare or Backpack, then try again.'
    case 'authorization-declined': return 'The wallet did not connect. Approve PayOn in your wallet app to continue.'
    case 'request-declined': return 'You declined the request in your wallet.'
    case 'cancelled':
    case 'session-closed': return 'Your wallet closed before signing. If it showed an error, switch the wallet app to Devnet and try again.'
    case 'association-failed': return 'PayOn could not reach your wallet app. Open the wallet once, then try again.'
  }
  if (isNetworkFailure(cause)) return offlineMessage
  if (/insufficient|0x1\b|debit an account/i.test(message)) return 'This wallet does not hold enough devnet USDC, or SOL for the network fee.'
  return message || fallback
}
