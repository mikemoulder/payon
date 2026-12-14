import { AppState } from 'react-native'
import { isNetworkFailure } from './network'

/**
 * Returning from the wallet app, Android can resolve the wallet's promise while PayOn is still in
 * the background, and many phones block a background app's network for that moment (the lookup fails
 * with "Unable to resolve host"). Calls made right after a wallet interaction wait for the app to be
 * in front, then retry a request that failed before it reached the network.
 */
export function whenForeground(timeoutMs = 5000) {
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise<void>((resolve) => {
    const timer = setTimeout(done, timeoutMs)
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') done() })
    function done() { clearTimeout(timer); listener.remove(); setTimeout(resolve, 250) }
  })
}

export async function online<T>(call: () => Promise<T>, attempts = 4): Promise<T> {
  await whenForeground()
  for (let attempt = 1; ; attempt++) {
    try { return await call() } catch (cause) {
      if (attempt >= attempts || !isNetworkFailure(cause)) throw cause
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
      await whenForeground()
    }
  }
}
