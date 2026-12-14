// Runs before any other module. Pollar builds a DPoP proof for every authenticated request, which
// needs crypto.getRandomValues, a spec URL and TextEncoder/TextDecoder on Hermes. Browsers ship
// all of these, so the web preview build skips the native modules.
import { Platform } from 'react-native'

if (Platform.OS !== 'web') {
  require('react-native-get-random-values')
  require('react-native-url-polyfill/auto')
  require('react-native-quick-crypto').install()
  if (typeof globalThis.TextDecoder === 'undefined' || typeof globalThis.TextEncoder === 'undefined') {
    const encoding = require('text-encoding')
    globalThis.TextEncoder ??= encoding.TextEncoder
    globalThis.TextDecoder ??= encoding.TextDecoder
  }
}
