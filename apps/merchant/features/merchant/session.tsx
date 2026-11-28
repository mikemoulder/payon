import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react'
import { AppState } from 'react-native'
import type { Session } from '@supabase/supabase-js'
import { analyticsSchema, workspaceSchema, type Analytics, type Workspace } from '@devpack/contracts'
import { merchantApi, supabase } from './api'
import { ledger, type LedgerItem } from './ledger'
import { pollarClient } from './pollar'

type SessionValue = { session: Session | null | undefined; signOut: () => Promise<void> }
const SessionContext = createContext<SessionValue>({ session: undefined, signOut: async () => undefined })

/** The PayOn session on this device. Supabase refreshes it only while the app is in the foreground. */
export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  useEffect(() => {
    const client = supabase
    if (!client) return
    void client.auth.getSession().then(({ data }) => setSession(data.session))
    const { subscription } = client.auth.onAuthStateChange((_event, current) => setSession(current)).data
    const sync = (state: typeof AppState.currentState) => state === 'active' ? client.auth.startAutoRefresh() : client.auth.stopAutoRefresh()
    sync(AppState.currentState)
    const listener = AppState.addEventListener('change', sync)
    return () => { listener.remove(); subscription.unsubscribe(); void client.auth.stopAutoRefresh() }
  }, [])
  const signOut = useCallback(async () => {
    await supabase?.auth.signOut()
    // The Pollar session goes too, so the next person at this counter signs in fresh.
    try { (await pollarClient()).logout() } catch { /* no Pollar session on this device */ }
  }, [])
  const value = useMemo(() => ({ session, signOut }), [session, signOut])
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export const useSession = () => useContext(SessionContext)

type WorkspaceValue = {
  workspace: Workspace | undefined
  analytics: Analytics | undefined
  items: LedgerItem[]
  error: string
  refreshing: boolean
  refresh: () => Promise<void>
  session: Session
}
const WorkspaceContext = createContext<WorkspaceValue | null>(null)

/**
 * The merchant's ledger, shared by every tab. It reloads on foreground, every 15 seconds while
 * open, and whenever Realtime reports a changed payment or a new deposit. Realtime only prompts a
 * reload: what the app shows always comes from the server's verified state.
 */
export function WorkspaceProvider({ session, children }: PropsWithChildren<{ session: Session }>) {
  const [workspace, setWorkspace] = useState<Workspace>()
  const [analytics, setAnalytics] = useState<Analytics>()
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const active = useRef(false)
  const merchantId = workspace?.merchant?.id

  const refresh = useCallback(async () => {
    if (active.current) return
    active.current = true
    setRefreshing(true)
    try {
      const next = workspaceSchema.parse(await merchantApi('/api/v1/merchant/activity', session))
      setWorkspace(next)
      setError('')
      if (next.merchant) {
        // The chart is extra: a failure here leaves the ledger working.
        try { setAnalytics(analyticsSchema.parse(await merchantApi('/api/v1/merchant/analytics', session))) } catch { /* keep the last chart */ }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reach PayOn. Pull to try again.')
    } finally {
      active.current = false
      setRefreshing(false)
    }
  }, [session])

  useEffect(() => {
    void refresh()
    const foreground = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh() })
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refresh() }, 15_000)
    return () => { foreground.remove(); clearInterval(interval) }
  }, [refresh])

  useEffect(() => {
    const client = supabase
    if (!client || !merchantId) return
    const channel = client.channel('merchant-payments:' + merchantId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: 'merchant_id=eq.' + merchantId }, () => void refresh())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wallet_deposits', filter: 'merchant_id=eq.' + merchantId }, () => void refresh())
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [merchantId, refresh])

  const items = useMemo(() => workspace ? ledger(workspace) : [], [workspace])
  const value = useMemo(() => ({ workspace, analytics, items, error, refreshing, refresh, session }), [workspace, analytics, items, error, refreshing, refresh, session])
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('useWorkspace needs a signed-in merchant.')
  return value
}
