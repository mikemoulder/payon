import * as WebBrowser from 'expo-web-browser'
import { origin } from './api'

/**
 * Pollar's bank and send screens are built for the browser, so Android opens the web dashboard's
 * Withdraw view in an in-app browser tab. The merchant signs in there with the same Pollar email.
 */
export function openWithdraw() {
  if (origin) void WebBrowser.openBrowserAsync(origin + '/dashboard?view=withdraw')
}

export function openPage(path: string) {
  if (origin) void WebBrowser.openBrowserAsync(origin + path)
}

export const storeUrl = (slug: string) => (origin ?? '') + '/s/' + slug
