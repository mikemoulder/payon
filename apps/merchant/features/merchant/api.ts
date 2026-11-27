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

export async function merchantApi(path: string, session: Session, options?: RequestInit): Promise<unknown> {
  if (!origin) throw new Error('Merchant API has not been configured.')
  const headers = new Headers(options?.headers)
  headers.set('Authorization', 'Bearer ' + session.access_token)
  if (options?.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(origin + path, { ...options, headers })
  const body = await response.json()
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Request failed.')
  return body
}
