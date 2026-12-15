import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useRef, useState } from 'react'
import { useMobileWallet } from '@/components/mobile-wallet-provider'
import { ApiError, api } from '@/features/pay/api'
import { useSettings } from '@/features/settings/settings'
import { online } from './after-wallet'
import { payErrorMessage } from './wallet-errors'

export type SendStep = 'idle' | 'preparing' | 'signing' | 'sending' | 'done' | 'unknown'
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Build on PayOn's server, sign in the wallet, then PayOn's server sends it and watches it land. Used by sends and swaps. */
export function useSend() {
  const { account, signTransaction } = useMobileWallet()
  const { network } = useSettings()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<SendStep>('idle')
  const [error, setError] = useState('')
  const [signature, setSignature] = useState('')
  const busy = useRef(false)

  async function settle(sig: string) {
    for (let i = 0; i < 20; i++) {
      const state = await online(() => api.status(sig, network)).catch(() => null)
      if (state?.status === 'confirmed') return true
      if (state?.status === 'failed') throw new ApiError('The network rejected it. Nothing was spent.', 'failed', 409)
      await wait(1500)
    }
    return false
  }

  async function run(build: () => Promise<{ transaction: string }>) {
    if (busy.current || !account) return
    busy.current = true; setError('')
    let signed: string | null = null
    try {
      setStep('preparing')
      const { transaction } = await build()
      setStep('signing')
      signed = await signTransaction(transaction)
      setStep('sending')
      const bytes = signed
      const sent = await online(() => api.relay({ wallet: account.address, network, transaction: bytes }))
      setSignature(sent.signature)
      const landed = sent.status === 'confirmed' || (await settle(sent.signature))
      setStep(landed ? 'done' : 'unknown')
      if (landed) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    } catch (cause) {
      setError(signed && !(cause instanceof ApiError) ? 'The connection dropped after you signed. Check your balance before trying again.' : payErrorMessage(cause, network === 'devnet').replace(' Nothing was spent. Try again.', ' Nothing was spent.'))
      setStep('idle')
    } finally {
      busy.current = false
      void queryClient.invalidateQueries({ queryKey: ['wallet'] })
    }
  }
  return { step, error, signature, run, reset: () => { setStep('idle'); setError('') } }
}
