import { useState, useSyncExternalStore } from 'react'
import { Base64 } from 'js-base64'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { merchantApi } from './api'
import { useWorkspace } from './session'
import { walletErrorMessage } from './wallet-errors'
import { online } from './after-wallet'

/**
 * Proves the merchant controls the wallet on this phone: connect through Mobile Wallet Adapter, sign
 * a single-use, short-lived challenge the server issued for this merchant, and let the server verify
 * and consume it.
 */
/** A wallet proven in the shared demo store: verified by the server but not saved, so kept for this app session. */
let demoVerified: string | null = null
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

export function useLinkWallet() {
  const verified = useSyncExternalStore(subscribe, () => demoVerified)
  const wallet = useSeekerWallet()
  const { session, refresh } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function link() {
    if (busy) return
    setBusy(true); setError('')
    try {
      const account = wallet.account ?? await wallet.connect()
      const challenge = await online(() => merchantApi('/api/v1/merchant/wallet', session, {
        method: 'POST', body: JSON.stringify({ action: 'challenge', address: account.address }),
      })) as { id: string; message: string }
      const message = new TextEncoder().encode(challenge.message)
      const signature = extractSignature(await wallet.signMessages(message), message)
      const result = await online(() => merchantApi('/api/v1/merchant/wallet', session, {
        method: 'POST', body: JSON.stringify({ action: 'verify', challenge: challenge.id, signature: Base64.fromUint8Array(signature) }),
      })) as { address: string; saved?: boolean }
      if (result.saved === false) { demoVerified = result.address; listeners.forEach((listener) => listener()) }
      await refresh()
    } catch (cause) { setError(walletErrorMessage(cause, 'The wallet could not be linked.')) }
    finally { setBusy(false) }
  }
  return { link, busy, error, account: wallet.account, verified }
}

export function extractSignature(signed: Uint8Array, message: Uint8Array) {
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64) {
    if (message.every((byte, index) => signed[index + 64] === byte)) return signed.slice(0, 64)
    if (message.every((byte, index) => signed[index] === byte)) return signed.slice(-64)
  }
  throw new Error('The wallet returned an unsupported signature payload.')
}
