import { describe, expect, it } from 'vitest'
import type { Workspace } from '@devpack/contracts'
import { applyFilter, byDay, dayTitle, displayAmount, initials, ledger, splitAmount } from './ledger'
import { centsToBaseUnits, keypadDisplay, pressKey } from './keypad'

const sig = (c: string) => c.repeat(88)
const payment = (id: string, over: Partial<Workspace['activity'][number]['payment']> = {}, orderReference: string | null = null, createdAt?: string) => ({
  payment: { id, merchantName: 'Rex', channel: 'counter' as const, amount: '1000000', expiresAt: '2026-11-28T12:00:00Z', status: 'paid' as const, signature: null, ...over },
  orderReference, note: null, createdAt,
})
const workspace = (activity: Workspace['activity'], deposits: Workspace['deposits'] = []): Workspace => ({
  merchant: { id: '00000000-0000-4000-8000-000000000001', name: 'Rex', slug: 'rex', recipient: '8WNueiJ8mBhm8WNueiJ8mBhm8WNueiJ8mBhm' },
  linkedWallet: null, usdcBalance: '0', solBalance: null, activity, deposits, demo: false,
})

describe('ledger', () => {
  it('merges sales and sign deposits newest first, and shows a verified transfer once', () => {
    const items = ledger(workspace([
      payment('00000000-0000-4000-8000-00000000000a', { signature: sig('A') }, null, '2026-11-28T10:00:00Z'),
      payment('00000000-0000-4000-8000-00000000000b', { channel: 'online', status: 'review' }, 'agent:launch-kit:job-7', '2026-11-28T11:00:00Z'),
    ], [
      { signature: sig('A'), asset: 'USDC', amount: '1000000', source: null, receivedAt: '2026-11-28T10:00:01Z' },
      { signature: sig('B'), asset: 'SOL', amount: '50000000', source: null, receivedAt: '2026-11-28T12:00:00Z' },
    ]))
    expect(items.map((item) => item.channel)).toEqual(['sign', 'agent', 'counter'])
    expect(items[1]).toMatchObject({ title: 'Launch kit', agentJob: { serviceId: 'launch-kit', jobId: 'job-7' } })
    expect(applyFilter(items, 'review')).toHaveLength(1)
    expect(applyFilter(items, 'online')).toHaveLength(0)
  })

  it('groups by day and names today and yesterday', () => {
    const now = new Date('2026-11-28T15:00:00')
    expect(dayTitle(new Date('2026-11-28T09:00:00').toISOString(), now)).toBe('Today')
    expect(dayTitle(new Date('2026-11-27T23:00:00').toISOString(), now)).toBe('Yesterday')
    const items = ledger(workspace([payment('00000000-0000-4000-8000-00000000000c', {}, null, new Date('2026-11-28T09:00:00').toISOString())]))
    expect(byDay(items, now).map((group) => group.title)).toEqual(['Today'])
  })

  it('formats amounts with grouping and two-digit cents', () => {
    expect(splitAmount('USDC', '1234500000')).toEqual({ whole: '1,234', fraction: '50' })
    expect(displayAmount('USDC', '7200000')).toBe('7.20')
    expect(displayAmount('SOL', '50000000')).toBe('0.05')
    expect(initials('Panama Logistics')).toBe('PL')
    expect(initials('rex')).toBe('RE')
  })
})

describe('keypad', () => {
  it('types cents and caps the sale at 1,000 USDC', () => {
    let cents = ''
    for (const key of ['0', '1', '2', '5', '0']) cents = pressKey(cents, key)
    expect(cents).toBe('1250')
    expect(centsToBaseUnits(cents)).toBe('12500000')
    expect(keypadDisplay('123456')).toEqual({ whole: '1,234', fraction: '56' })
    expect(pressKey('100000', '0')).toBe('100000')
    expect(pressKey('99999', '00')).toBe('99999')
    expect(pressKey('1250', 'back')).toBe('125')
    expect(centsToBaseUnits('')).toBe('0')
  })
})

describe('top up', () => {
  it('builds an idempotent account create and one checked USDC transfer to the store', async () => {
    const { topUpInstructions } = await import('./top-up')
    const { address } = await import('@solana/kit')
    const from = address('8WNueiJ8mBhmXNaV1f2Y3jmrXqU3cPNx1qQr6nZy8cJ7')
    const to = address('EByKhd55n3HdPybmvhrgmdyiHoJyhS4H4SggJ8w9T7AK')
    const [create, transfer] = await topUpInstructions(from, to, 2_500_000n)
    expect(create.programAddress).toBe('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
    expect(transfer.programAddress).toBe('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
    expect(transfer.data?.[0]).toBe(12)
    await expect(topUpInstructions(from, from, 1n)).rejects.toThrow()
    await expect(topUpInstructions(from, to, 0n)).rejects.toThrow()
  })
})

describe('pollar fetch', () => {
  it('adds the origin and rebuilds the response only for Pollar requests', async () => {
    const { pollarFetch } = await import('./pollar-fetch')
    const seen: { url: string; origin: string | null }[] = []
    const base = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ url: String(input), origin: new Headers(init?.headers).get('Origin') })
      return { status: 403, statusText: 'Forbidden', headers: new Headers({ 'x-a': '1' }), text: async () => '{"code":"X"}' } as unknown as Response
    }) as typeof fetch
    const wrapped = pollarFetch(base, 'https://getpayon.vercel.app')
    const response = await wrapped('https://sdk.api.pollar.xyz/v3/auth/session', { method: 'POST', body: '{}' })
    expect(response).toBeInstanceOf(Response)
    expect(response.status).toBe(403)
    expect(await response.text()).toBe('{"code":"X"}')
    expect(seen[0].origin).toBe('https://getpayon.vercel.app')
    await wrapped('https://example.com/x')
    expect(seen[1]).toEqual({ url: 'https://example.com/x', origin: null })
  })
})
