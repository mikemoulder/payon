export const currencies = [
  { code: 'NGN', symbol: '₦', name: 'Nigerian naira' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British pound' },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian dollar' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian ringgit' },
  { code: 'PHP', symbol: '₱', name: 'Philippine peso' },
  { code: 'USD', symbol: '$', name: 'US dollar' },
] as const
export type Currency = (typeof currencies)[number]['code']

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

export function fiat(value: number, code: Currency, exact = false) {
  const symbol = currencies.find((c) => c.code === code)!.symbol
  const [whole, cents] = Math.abs(value).toFixed(2).split('.')
  // Naira and peso prices rarely use cents, so large amounts drop them.
  return (value < 0 ? '-' : '') + symbol + group(whole) + (cents === '00' || (!exact && Math.abs(value) >= 10_000) ? '' : '.' + cents)
}

/** Base units as a readable token amount, rounded down so it never claims more than there is. */
export function tokenAmount(units: string, decimals: number) {
  const digits = units.padStart(decimals + 1, '0')
  const whole = digits.slice(0, digits.length - decimals).replace(/^0+(?=\d)/, '')
  const fraction = digits.slice(digits.length - decimals)
  const shown = whole.length > 4 ? '' : whole !== '0' ? fraction.slice(0, 4) : fraction.slice(0, Math.max(6, fraction.search(/[1-9]/) + 3))
  const trimmed = shown.replace(/0+$/, '')
  return group(whole) + (trimmed ? '.' + trimmed : '')
}

export function compactUsd(value: number) {
  if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`
  if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`
  if (value >= 1e3) return `$${Math.round(value / 1e3)}K`
  return `$${value.toFixed(0)}`
}

/** Typed text as base units, or null when it is not a usable amount. Never rounds: extra decimals make it invalid. */
export function toUnits(text: string, decimals: number) {
  const value = text.trim().replace(/,/g, '')
  if (!/^\d*\.?\d*$/.test(value) || value === '' || value === '.') return null
  const [whole = '', fraction = ''] = value.split('.')
  if (fraction.length > decimals) return null
  const units = BigInt((whole || '0') + fraction.padEnd(decimals, '0'))
  return units > 0n ? units.toString() : null
}

/** Base units as plain text for an input box: every digit, no grouping. */
export function plainAmount(units: string, decimals: number) {
  const digits = units.padStart(decimals + 1, '0')
  const whole = digits.slice(0, digits.length - decimals).replace(/^0+(?=\d)/, '')
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, '')
  return whole + (fraction ? '.' + fraction : '')
}

export const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`

const origins = /^https:\/\/[^/]+\/b\/([A-Za-z0-9_-]{100,240})\/?$/

/** The bill inside a scanned code or pasted link. Only PayOn's own address and bill path are accepted. */
export function billToken(text: string, origin: string) {
  const value = text.trim()
  const match = origins.exec(value)
  if (match && value.startsWith(origin + '/b/')) return match[1]
  return /^payon-app:\/\/pay\/([A-Za-z0-9_-]{100,240})$/.exec(value)?.[1] ?? null
}
