import { ApiError } from '@/features/pay/api'
import { isNetworkFailure, offlineMessage } from './network'

/** What went wrong, in the customer's words. Seeker Connect reports its own codes; PayOn's server writes its own messages. */
export function payErrorMessage(cause: unknown, practice: boolean) {
  if (cause instanceof ApiError) return cause.message
  const code = typeof cause === 'object' && cause && 'code' in cause ? String((cause as { code: unknown }).code) : ''
  switch (code) {
    case 'no-wallet-found': return 'No Solana wallet app is installed. Install Phantom, Solflare or Backpack, then try again.'
    case 'authorization-declined': return 'The wallet did not connect. Approve PayOn in your wallet to continue.'
    case 'request-declined': return 'You declined the payment in your wallet. Nothing was spent.'
    case 'cancelled':
    case 'session-closed': return practice ? 'Your wallet closed before signing. Practice bills need the wallet app set to Devnet.' : 'Your wallet closed before signing. Nothing was spent.'
    case 'association-failed': return 'PayOn could not reach your wallet app. Open it once, then try again.'
    case 'wallet-error': return 'Your wallet did not sign, so nothing was sent. If it showed a warning, check it there, then try again.'
  }
  if (isNetworkFailure(cause)) return offlineMessage
  return 'Something went wrong before the payment was sent. Nothing was spent. Try again.'
}
