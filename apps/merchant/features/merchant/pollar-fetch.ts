/**
 * Two adjustments for Pollar's SDK on Android, applied only to requests for Pollar's API host:
 *
 * 1. Expo installs its own global `fetch`, whose responses are not instances of the global `Response`.
 *    The SDK's request middleware checks `instanceof Response` on every response and throws
 *    ("onResponse: must return new Response()") otherwise, so each response is rebuilt as a global
 *    `Response` with the same status, headers and body.
 * 2. A native app sends no `Origin`, and Pollar refuses a session without an allowed one
 *    (ORIGIN_NOT_ALLOWED). The app is PayOn's own client, so it sends PayOn's web origin, which must
 *    be in the Pollar app's allowed origins like the website itself.
 */
export const pollarApiHost = 'sdk.api.pollar.xyz'

export function pollarFetch(base: typeof fetch, origin: string | undefined): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.includes('//' + pollarApiHost + '/')) return base(input, init)
    const request = new Request(input as RequestInfo, init)
    const headers = new Headers(request.headers)
    if (origin && !headers.has('Origin')) headers.set('Origin', origin)
    const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text()
    const response = await base(request.url, { method: request.method, headers, body, signal: init?.signal ?? request.signal })
    const payload = response.status === 204 || response.status === 304 ? null : await response.text()
    return new Response(payload, { status: response.status, statusText: response.statusText, headers: response.headers })
  }
}

let installed = false
/** Wraps the global fetch once, before the Pollar client captures it. */
export function installPollarFetch(origin: string | undefined) {
  if (installed) return
  installed = true
  globalThis.fetch = pollarFetch(globalThis.fetch.bind(globalThis), origin)
}
