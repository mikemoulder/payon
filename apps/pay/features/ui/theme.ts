import { useColorScheme } from 'react-native'
import { useSettings } from '@/features/settings/settings'

/**
 * PayOn is black and white. Token logos are the only colour on screen, so a balance reads as the tokens in it,
 * and red is kept for one job: saying something went wrong.
 */
const light = {
  scheme: 'light' as 'light' | 'dark',
  /** Grouped grey ground with white rows, the way the best phone banking apps stack information. */
  background: '#F2F2F7',
  surface: '#FFFFFF',
  raised: '#E5E5EA',
  sunken: '#EBEBF0',
  ink: '#000000',
  secondary: '#6E6E73',
  tertiary: '#A1A1A6',
  hairline: 'rgba(60, 60, 67, 0.13)',
  action: '#000000',
  inverse: '#FFFFFF',
  positive: '#000000',
  positiveSoft: '#FFFFFF',
  pending: '#000000',
  pendingSoft: '#FFFFFF',
  negative: '#D70015',
  negativeSoft: '#FFEDEE',
  scrim: 'rgba(0, 0, 0, 0.35)',
  glass: 'rgba(242, 242, 247, 0.94)',
  shadow: '0px 1px 2px rgba(0, 0, 0, 0.04), 0px 4px 14px rgba(0, 0, 0, 0.035)',
}

export type Palette = typeof light

const dark: Palette = {
  scheme: 'dark',
  background: '#000000',
  surface: '#1C1C1E',
  raised: '#2C2C2E',
  sunken: '#121214',
  ink: '#FFFFFF',
  secondary: '#98989F',
  tertiary: '#636366',
  hairline: 'rgba(84, 84, 88, 0.5)',
  action: '#FFFFFF',
  inverse: '#000000',
  positive: '#FFFFFF',
  positiveSoft: '#1C1C1E',
  pending: '#FFFFFF',
  pendingSoft: '#1C1C1E',
  negative: '#FF6961',
  negativeSoft: '#2C1314',
  scrim: 'rgba(0, 0, 0, 0.6)',
  glass: 'rgba(0, 0, 0, 0.92)',
  shadow: 'none',
}

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
}

export const radius = { sm: 10, md: 18, lg: 24, pill: 999 }
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 }

/** Follows the phone unless the owner picked light or dark in Settings. */
export function useTheme(): Palette {
  const system = useColorScheme()
  const { appearance } = useSettings()
  const scheme = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance
  return scheme === 'dark' ? dark : light
}
