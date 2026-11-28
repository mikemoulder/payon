import { useState } from 'react'
import { Base64 } from 'js-base64'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { merchantApi } from './api'
import { useWorkspace } from './session'

/**
 * Proves the merchant controls the wallet on this phone: connect through Mobile Wallet Adapter, sign
 * a single-use, short-lived challenge the server issued for this merchant, and let the server verify
 * and consume it.
 */
export function useLinkWallet() {
  const wallet = useSeekerWallet()
  const { session, refresh } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function link() {
    if (busy) return
    setBusy(true); setError('')
    try {
      const account = wallet.account ?? await wallet.connect()
      const challenge = await merchantApi('/api/v1/merchant/wallet', session, {
        method: 'POST', body: JSON.stringify({ action: 'challenge', address: account.address }),
      }) as { id: string; message: string }
      const message = new TextEncoder().encode(challenge.message)
      const signature = extractSignature(await wallet.signMessages(message), message)
      await merchantApi('/api/v1/merchant/wallet', session, {
        method: 'POST', body: JSON.stringify({ action: 'verify', challenge: challenge.id, signature: Base64.fromUint8Array(signature) }),
      })
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The wallet could not be linked.') }
    finally { setBusy(false) }
  }
  return { link, busy, error, account: wallet.account }
}

export function extractSignature(signed: Uint8Array, message: Uint8Array) {
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64) {
    if (message.every((byte, index) => signed[index + 64] === byte)) return signed.slice(0, 64)
    if (message.every((byte, index) => signed[index] === byte)) return signed.slice(-64)
  }
  throw new Error('The wallet returned an unsupported signature payload.')
}
