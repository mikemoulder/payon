import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Network } from '@/constants/app-config'
import type { Currency } from './money'

/** Receipts live on this phone only. The payments themselves are on Solana. */
export type Paid = { signature: string; network: Network; wallet: string; label: string; currency: Currency; fiatMinor: string; usdc: string; rate: number; symbol: string; image: string | null; amount: string; decimals: number; at: number }

const key = 'payon.history'
export async function readHistory(): Promise<Paid[]> {
  try { return JSON.parse((await AsyncStorage.getItem(key)) ?? '[]') } catch { return [] }
}
export async function remember(paid: Paid) {
  const rest = (await readHistory()).filter((item) => item.signature !== paid.signature)
  await AsyncStorage.setItem(key, JSON.stringify([paid, ...rest].slice(0, 100)))
}
