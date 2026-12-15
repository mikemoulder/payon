import { useColorScheme } from 'react-native'

/**
 * PayOn Business shares the PayOn app's two themes: grouped grey and white, or black, no blue.
 * Green is reserved for verified money in, amber for anything waiting on the chain, red for review and errors.
 */
const light = {
  scheme: 'light' as 'light' | 'dark',
  background: '#F2F2F7',
  surface: '#FFFFFF',
  raised: '#FFFFFF',
  sunken: '#EBEBF0',
  ink: '#000000',
  secondary: '#6E6E73',
  tertiary: '#A1A1A6',
  hairline: 'rgba(60, 60, 67, 0.13)',
  inverse: '#FFFFFF',
  hero: '#000000',
  heroInk: '#FFFFFF',
  heroMuted: 'rgba(255, 255, 255, 0.62)',
  heroChip: 'rgba(255, 255, 255, 0.14)',
  positive: '#1F8A44',
  positiveSoft: '#E4F4E8',
  pending: '#A85F00',
  pendingSoft: '#FDF1DE',
  negative: '#D70015',
  negativeSoft: '#FFEDEE',
  shadow: '#000000',
  card: '0px 1px 2px rgba(0, 0, 0, 0.04), 0px 4px 14px rgba(0, 0, 0, 0.035)',
}

const dark: typeof light = {
  scheme: 'dark',
  background: '#000000',
  surface: '#1C1C1E',
  raised: '#1C1C1E',
  sunken: '#2C2C2E',
  ink: '#FFFFFF',
  secondary: '#98989F',
  tertiary: '#636366',
  hairline: 'rgba(84, 84, 88, 0.5)',
  inverse: '#000000',
  hero: '#1C1C1E',
  heroInk: '#FFFFFF',
  heroMuted: 'rgba(255, 255, 255, 0.58)',
  heroChip: 'rgba(255, 255, 255, 0.1)',
  positive: '#30D158',
  positiveSoft: 'rgba(48, 209, 88, 0.15)',
  pending: '#FF9F0A',
  pendingSoft: 'rgba(255, 159, 10, 0.15)',
  negative: '#FF6961',
  negativeSoft: 'rgba(255, 105, 97, 0.15)',
  shadow: '#000000',
  card: 'none',
}

export type Palette = typeof light

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
}

export const radius = { sm: 10, md: 16, lg: 20, xl: 26, pill: 999 }
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 }

/** Height of the floating tab bar, without the safe-area inset under it. */
export const tabBarHeight = 68

export function useTheme(): Palette {
  return useColorScheme() === 'dark' ? dark : light
}
