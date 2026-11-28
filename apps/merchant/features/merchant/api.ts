import { createClient, type Session } from '@supabase/supabase-js'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const origin = process.env.EXPO_PUBLIC_APP_ORIGIN?.replace(/\/$/, '')
export const supabase = url && key && origin ? createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storage: Platform.OS === 'web' ? undefined : {
      getItem: SecureStore.getItemAsync,
      setItem: SecureStore.setItemAsync,
      removeItem: SecureStore.deleteItemAsync,
    },
  },
}) : null

/** Network failures (no signal, DNS, timeouts) in plain words instead of the platform's exception text. */
export const offlineMessage = 'No internet connection. Check your mobile data or Wi-Fi, then try again.'
export function isNetworkFailure(cause: unknown) {
  const text = cause instanceof Error ? cause.message : String(cause)
  return /UnknownHost|Unable to resolve host|Network request failed|fetch failed|Failed to fetch|timed? ?out|ECONN|ENOTFOUND|SocketTimeout|ConnectException/i.test(text)
}
async function request(url: string, init?: RequestInit) {
  try { return await fetch(url, init) } catch (cause) { throw new Error(isNetworkFailure(cause) ? offlineMessage : 'Could not reach PayOn. Try again.') }
}

export async function merchantApi(path: string, session: Session, options?: RequestInit): Promise<unknown> {
  if (!origin) throw new Error('Merchant API has not been configured.')
  const headers = new Headers(options?.headers)
  headers.set('Authorization', 'Bearer ' + session.access_token)
  if (options?.body) headers.set('Content-Type', 'application/json')
  const response = await request(origin + path, { ...options, headers })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Request failed.')
  return body
}

/** Exchanges a verified Pollar token (or the shared demo store) for a PayOn session on this device. */
export async function startSession(path: '/api/v1/auth/pollar' | '/api/v1/auth/demo', token?: string) {
  if (!origin || !supabase) throw new Error('This build has no PayOn server configured.')
  const response = await request(origin + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: token ? JSON.stringify({ token }) : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Sign-in failed. Try again.')
  const result = await supabase.auth.setSession({ access_token: data.accessToken, refresh_token: data.refreshToken })
  if (result.error) throw result.error
}
