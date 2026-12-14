/**
 * PayOn is a leather wallet. The ground is oxblood leather, the main action is marigold, and everything that stands
 * for money (a token's note, a receipt) is paper lying on it. There is one theme: a wallet looks the same at night.
 */
const leather = {
  background: '#4B0F1F',
  surface: '#5C1A2C',
  raised: '#6B2437',
  sunken: '#3A0A17',
  stitch: '#A9586B',
  ink: '#FFEFE4',
  secondary: '#DDB2B4',
  tertiary: '#C0929A',
  hairline: 'rgba(255, 239, 228, 0.13)',
  action: '#FFB938',
  inverse: '#3A0A17',
  paper: '#FFF8F1',
  paperInk: '#34121B',
  paperMuted: '#80616A',
  paperLine: '#E4D2CB',
  positive: '#9BE3AE',
  positiveSoft: 'rgba(155, 227, 174, 0.16)',
  pending: '#FFC85C',
  pendingSoft: 'rgba(255, 200, 92, 0.15)',
  negative: '#FFAA98',
  negativeSoft: 'rgba(255, 170, 152, 0.16)',
}

export type Palette = typeof leather

export const fonts = {
  regular: 'FamiljenGrotesk_400Regular',
  medium: 'FamiljenGrotesk_500Medium',
  semibold: 'FamiljenGrotesk_600SemiBold',
  bold: 'FamiljenGrotesk_700Bold',
  /** Amounts and names, stamped like the figures on a banknote. */
  stamp: 'Anybody_800ExtraBold',
}

export const radius = { sm: 8, md: 14, lg: 20, pill: 999 }
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 }

export const useTheme = (): Palette => leather

export type NoteInk = { paper: string; band: string; line: string; ink: string }
const hues: Record<string, [hue: number, saturation: number]> = {
  SOL: [266, 78], USDC: [212, 82], USDT: [165, 52], BONK: [27, 92], JUP: [96, 55], WIF: [345, 62], SKR: [186, 48], PYTH: [250, 60], RAY: [222, 70], TRUMP: [46, 80], PENGU: [200, 75],
}
/** Each token prints its own colour of note. Known tokens use their brand's hue; any other always gets the same one, from its address. */
export function noteInk(symbol: string, mint: string): NoteInk {
  let seed = 7
  for (const letter of mint) seed = (seed * 31 + letter.charCodeAt(0)) % 3600
  const [h, s] = hues[symbol.replace(/[^A-Za-z]/g, '').toUpperCase()] ?? [seed / 10, 58]
  return { paper: `hsl(${h}, ${s}%, 83%)`, band: `hsl(${h}, ${s}%, 74%)`, line: `hsl(${h}, ${Math.round(s * 0.7)}%, 52%)`, ink: `hsl(${h}, ${Math.round(s * 0.75)}%, 17%)` }
}
/** A token PayOn would not pay with: a worn note that has lost its colour. */
export const wornInk: NoteInk = { paper: '#74404D', band: '#804B58', line: '#A66F7B', ink: '#FFE3DA' }
