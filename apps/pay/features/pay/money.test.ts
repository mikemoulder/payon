import { describe, expect, it } from 'vitest'
import { billToken, compactUsd, fiat, plainAmount, tokenAmount, toUnits } from './money'

describe('money', () => {
  it('formats fiat the way each currency is read', () => {
    expect(fiat(15000, 'NGN')).toBe('₦15,000')
    expect(fiat(700, 'NGN')).toBe('₦700')
    expect(fiat(12.5, 'EUR')).toBe('€12.50')
    expect(fiat(1234567.891, 'NGN')).toBe('₦1,234,567')
  })
  it('never rounds a token amount up', () => {
    expect(tokenAmount('581683999999', 5)).toBe('5,816,839')
    expect(tokenAmount('10850599', 6)).toBe('10.8505')
    expect(tokenAmount('189999999', 9)).toBe('0.189999')
    expect(tokenAmount('1234', 9)).toBe('0.00000123')
    expect(tokenAmount('0', 6)).toBe('0')
    expect(tokenAmount('5000000', 6)).toBe('5')
  })
  it('shortens liquidity', () => {
    expect(compactUsd(1_253_830)).toBe('$1.3M')
    expect(compactUsd(212_000)).toBe('$212K')
  })
})

describe('billToken', () => {
  const origin = 'https://paywithpayon.vercel.app', token = 'A'.repeat(120)
  it('reads a PayOn bill', () => {
    expect(billToken(`${origin}/b/${token}`, origin)).toBe(token)
    expect(billToken(` payon-app://pay/${token} `, origin)).toBe(token)
  })
  it('refuses any other address', () => {
    expect(billToken(`https://paywithpayon.vercel.app.evil.com/b/${token}`, origin)).toBeNull()
    expect(billToken(`https://evil.com/b/${token}`, origin)).toBeNull()
    expect(billToken(`${origin}/b/short`, origin)).toBeNull()
    expect(billToken(`solana:${token}`, origin)).toBeNull()
  })
  it('reads typed amounts exactly', () => {
    expect(toUnits('1.5', 6)).toBe('1500000')
    expect(toUnits('0.000001', 6)).toBe('1')
    expect(toUnits('.25', 9)).toBe('250000000')
    expect(toUnits('1,000', 5)).toBe('100000000')
    expect(toUnits('0.0000001', 6)).toBe(null)
    expect(toUnits('0', 6)).toBe(null)
    expect(toUnits('abc', 6)).toBe(null)
    expect(plainAmount('1500000', 6)).toBe('1.5')
    expect(plainAmount('100000000', 5)).toBe('1000')
  })
})
