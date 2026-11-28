import { Platform } from 'react-native'
import { createLocalStorageAdapter, PollarClient, type AuthState } from '@pollar/core'
import { installPollarFetch } from './pollar-fetch'

/** Only a publishable testnet key may ship in the app; secret keys stay on the server. */
export const pollarKey = process.env.EXPO_PUBLIC_POLLAR_PUBLISHABLE_KEY
export const pollarConfigured = Boolean(pollarKey?.startsWith('pub_testnet_'))

/**
 * One Pollar client for the app. Pollar rotates single-use refresh tokens, so two clients sharing
 * a session would sign each other out. On Android the session and the DPoP key live in SecureStore.
 */
let client: Promise<PollarClient> | undefined
export function pollarClient() {
  if (!pollarKey || !pollarConfigured) return Promise.reject(new Error('Pollar sign-in is not configured in this build.'))
  client ??= (async () => {
    if (Platform.OS !== 'web') installPollarFetch(process.env.EXPO_PUBLIC_APP_ORIGIN?.replace(/\/$/, ''))
    const storage = Platform.OS === 'web' ? createLocalStorageAdapter()
      : await (await import('@pollar/core/adapters/expo')).createSecureStoreAdapter()
    return new PollarClient({ apiKey: pollarKey, storage })
  })()
  return client
}

/** The Pollar access token, only once Pollar has revalidated the session (never an optimistic restore). */
export function verifiedToken(state: AuthState) {
  return state.step === 'authenticated' && state.verified ? state.session.token?.accessToken ?? null : null
}

export function solanaAddress(pollar: PollarClient) {
  return pollar.getWallets().find((wallet) => wallet.chain === 'SOLANA')?.address ?? null
}

/** Pollar's error codes in the merchant's words; anything else keeps Pollar's own message. */
export function signInError(state: Extract<AuthState, { step: 'error' }>) {
  const code = String(state.errorCode ?? '')
  if (/CODE|OTP/i.test(code) || /verify code/i.test(state.message ?? '')) return 'That code did not work. Send a new code and use the newest email.'
  if (/EXPIRED|TIMEOUT/i.test(code)) return 'The sign-in timed out. Send a new code to try again.'
  if (/ORIGIN/i.test(code)) return 'This app is not allowed to sign in yet. Add it under the Pollar app’s allowed origins.'
  return state.message || 'Sign-in failed. Try again.'
}
