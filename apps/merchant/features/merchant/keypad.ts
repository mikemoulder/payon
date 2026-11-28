/** Cents typed on the keypad as base units: "1250" is 12.50 USDC. */
export function centsToBaseUnits(cents: string) {
  return cents ? (BigInt(cents) * 10_000n).toString() : '0'
}

/** Applies one key, refusing anything above the 1,000 USDC checkout cap. */
export function pressKey(cents: string, key: string) {
  if (key === 'back') return cents.slice(0, -1)
  const next = (cents + key).replace(/^0+/, '')
  return BigInt(next || '0') <= 100_000n ? next : cents
}

/** The keypad's display: grouped whole units and two-digit cents. */
export function keypadDisplay(cents: string) {
  const value = cents || '0'
  const whole = (BigInt(value) / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return { whole, fraction: value.padStart(2, '0').slice(-2) }
}
