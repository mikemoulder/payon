import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, type PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react'
import type { Network } from '@/constants/app-config'
import { currencies, type Currency } from '@/features/pay/money'

export type Appearance = 'system' | 'light' | 'dark'
type Settings = { currency: Currency; network: Network; appearance: Appearance; imported: Record<Network, string[]> }
type Value = Settings & {
  ready: boolean
  setCurrency: (currency: Currency) => void
  setNetwork: (network: Network) => void
  setAppearance: (appearance: Appearance) => void
  importToken: (mint: string) => void
  removeToken: (mint: string) => void
}

const key = 'payon.settings'
/** Balances start in US dollars. Bills are always shown in the seller's own currency. */
const defaults: Settings = { currency: 'USD', network: 'mainnet', appearance: 'system', imported: { mainnet: [], devnet: [] } }
const Context = createContext<Value>({ ...defaults, ready: false, setCurrency: () => undefined, setNetwork: () => undefined, setAppearance: () => undefined, importToken: () => undefined, removeToken: () => undefined })
export const useSettings = () => useContext(Context)

const mints = (value: unknown) => (Array.isArray(value) ? value.filter((m): m is string => typeof m === 'string').slice(0, 20) : [])

export function SettingsProvider({ children }: PropsWithChildren) {
  const [settings, setSettings] = useState(defaults)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    AsyncStorage.getItem(key).then((saved) => {
      const value = saved ? JSON.parse(saved) : {}
      setSettings({
        // The first versions started everyone in naira. A choice made in Settings since then is kept.
        currency: value.chosenCurrency && currencies.some((c) => c.code === value.currency) ? value.currency : defaults.currency,
        network: value.network === 'devnet' ? 'devnet' : 'mainnet',
        appearance: ['light', 'dark'].includes(value.appearance) ? value.appearance : 'system',
        imported: { mainnet: mints(value.imported?.mainnet), devnet: mints(value.imported?.devnet) },
      })
    }).catch(() => undefined).finally(() => setReady(true))
  }, [])

  const value = useMemo<Value>(() => {
    const update = (change: (current: Settings) => Partial<Settings>, extra: Record<string, unknown> = {}) => setSettings((current) => {
      const next = { ...current, ...change(current) }
      void AsyncStorage.getItem(key).then((saved) => AsyncStorage.setItem(key, JSON.stringify({ ...(saved ? JSON.parse(saved) : {}), ...next, ...extra }))).catch(() => undefined)
      return next
    })
    return {
      ...settings, ready,
      setCurrency: (currency) => update(() => ({ currency }), { chosenCurrency: true }),
      setNetwork: (network) => update(() => ({ network })),
      setAppearance: (appearance) => update(() => ({ appearance })),
      importToken: (mint) => update((c) => ({ imported: { ...c.imported, [c.network]: [...c.imported[c.network].filter((m) => m !== mint), mint].slice(-20) } })),
      removeToken: (mint) => update((c) => ({ imported: { ...c.imported, [c.network]: c.imported[c.network].filter((m) => m !== mint) } })),
    }
  }, [settings, ready])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
