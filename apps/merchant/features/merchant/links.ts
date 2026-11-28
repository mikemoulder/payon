import type { Session } from '@supabase/supabase-js'
import { Alert } from 'react-native'
import * as WebBrowser from 'expo-web-browser'
import { merchantApi, origin } from './api'

/**
 * Opens a signed-in page of the website (Withdraw, the dashboard) as the app's own account. The
 * phone's browser may be signed in to someone else, so the app asks PayOn for a one-time sign-in
 * code and /handoff swaps the browser to this account before showing the page. The code travels in
 * the URL fragment, which is never sent to a server.
 */
export async function openSignedIn(session: Session, path: string) {
  if (!origin) return
  try {
    const { tokenHash } = await merchantApi('/api/v1/auth/handoff', session, { method: 'POST' }) as { tokenHash: string }
    const fragment = new URLSearchParams({ token: tokenHash, next: path }).toString()
    await WebBrowser.openBrowserAsync(origin + '/handoff#' + fragment)
  } catch (cause) {
    Alert.alert('Could not open the website', cause instanceof Error ? cause.message : 'Try again in a moment.')
  }
}

/** Pollar's bank and send screens run on the web, so Withdraw opens the dashboard's Withdraw view. */
export const openWithdraw = (session: Session) => openSignedIn(session, '/dashboard?view=withdraw')

/** A public page of the website (docs, terms, the printable sign). */
export function openPage(path: string) {
  if (origin) void WebBrowser.openBrowserAsync(origin + path)
}

export const storeUrl = (slug: string) => (origin ?? '') + '/s/' + slug
