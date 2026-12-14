/** Network failures (no signal, DNS, timeouts) in plain words instead of the platform's exception text. */
export const offlineMessage = 'No internet connection. Check your mobile data or Wi-Fi, then try again.'

export function isNetworkFailure(cause: unknown) {
  const text = cause instanceof Error ? cause.message : String(cause)
  return /UnknownHost|Unable to resolve host|Network request failed|fetch failed|Failed to fetch|timed? ?out|ECONN|ENOTFOUND|SocketTimeout|ConnectException/i.test(text)
}
