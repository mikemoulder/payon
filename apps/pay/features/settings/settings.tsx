import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, type PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react'
import type { Network } from '@/constants/app-config'
import { currencies, type Currency } from '@/features/pay/money'

type Settings = { currency: Currency; network: Network }
type Value = Settings & { ready: boolean; setCurrency: (currency: Currency) => void; setNetwork: (network: Network) => void }

const key = 'payon.settings'
const defaults: Settings = { currency: 'NGN', network: 'mainnet' }
const Context = createContext<Value>({ ...defaults, ready: false, setCurrency: () => undefined, setNetwork: () => undefined })
export const useSettings = () => useContext(Context)

export function SettingsProvider({ children }: PropsWithChildren) {
  const [settings, setSettings] = useState(defaults)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    AsyncStorage.getItem(key).then((saved) => {
      const value = saved ? JSON.parse(saved) : {}
      setSettings({
        currency: currencies.some((c) => c.code === value.currency) ? value.currency : defaults.currency,
        network: value.network === 'devnet' ? 'devnet' : 'mainnet',
      })
    }).catch(() => undefined).finally(() => setReady(true))
  }, [])

  const value = useMemo<Value>(() => {
    const update = (change: Partial<Settings>) => setSettings((current) => {
      const next = { ...current, ...change }
      void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined)
      return next
    })
    return { ...settings, ready, setCurrency: (currency) => update({ currency }), setNetwork: (network) => update({ network }) }
  }, [settings, ready])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
