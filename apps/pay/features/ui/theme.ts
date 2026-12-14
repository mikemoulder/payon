import { useColorScheme } from 'react-native'

/**
 * PayOn's two themes: off-white and black, no blue. Green is reserved for verified money in,
 * amber for anything waiting on the chain, red for review and errors.
 */
const light = {
  scheme: 'light' as 'light' | 'dark',
  background: '#F5F4F0',
  surface: '#FFFFFF',
  raised: '#FFFFFF',
  sunken: '#ECEBE6',
  ink: '#0B0B0C',
  secondary: '#6A6A70',
  tertiary: '#9C9CA3',
  hairline: 'rgba(11, 11, 12, 0.08)',
  inverse: '#FFFFFF',
  hero: '#0B0B0C',
  heroInk: '#FFFFFF',
  heroMuted: 'rgba(255, 255, 255, 0.62)',
  heroChip: 'rgba(255, 255, 255, 0.12)',
  positive: '#178A4C',
  positiveSoft: '#E3F3E9',
  pending: '#A86A0C',
  pendingSoft: '#FBF0DC',
  negative: '#C2362F',
  negativeSoft: '#FBE6E4',
  shadow: '#000000',
}

const dark: typeof light = {
  scheme: 'dark',
  background: '#000000',
  surface: '#111113',
  raised: '#18181B',
  sunken: '#1E1E22',
  ink: '#F5F5F3',
  secondary: '#A3A3A9',
  tertiary: '#6C6C73',
  hairline: 'rgba(255, 255, 255, 0.09)',
  inverse: '#0B0B0C',
  hero: '#161618',
  heroInk: '#FFFFFF',
  heroMuted: 'rgba(255, 255, 255, 0.58)',
  heroChip: 'rgba(255, 255, 255, 0.09)',
  positive: '#3CCB7F',
  positiveSoft: 'rgba(60, 203, 127, 0.14)',
  pending: '#F0B44C',
  pendingSoft: 'rgba(240, 180, 76, 0.14)',
  negative: '#FF6A61',
  negativeSoft: 'rgba(255, 106, 97, 0.14)',
  shadow: '#000000',
}

export type Palette = typeof light

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
}

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 }
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 }

/** Height of the floating tab bar, without the safe-area inset under it. */
export const tabBarHeight = 68

export function useTheme(): Palette {
  return useColorScheme() === 'dark' ? dark : light
}
