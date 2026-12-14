import { Anybody_800ExtraBold } from '@expo-google-fonts/anybody'
import { FamiljenGrotesk_400Regular, FamiljenGrotesk_500Medium, FamiljenGrotesk_600SemiBold, FamiljenGrotesk_700Bold, useFonts } from '@expo-google-fonts/familjen-grotesk'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { useSettings } from '@/features/settings/settings'
import { Loading } from '@/features/ui/primitives'
import { useTheme } from '@/features/ui/theme'

export const unstable_settings = { initialRouteName: 'index' }

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Anybody_800ExtraBold, FamiljenGrotesk_400Regular, FamiljenGrotesk_500Medium, FamiljenGrotesk_600SemiBold, FamiljenGrotesk_700Bold })
  return <AppProviders>{fontsLoaded || fontError ? <Navigator /> : <Loading />}</AppProviders>
}

function Navigator() {
  const theme = useTheme()
  const { ready } = useSettings()
  if (!ready) return <Loading />
  return <>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="scan" options={{ animation: 'fade', presentation: 'fullScreenModal' }} />
      <Stack.Screen name="pay/[token]" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="receipt/[signature]" options={{ animation: 'slide_from_bottom' }} />
    </Stack>
    <StatusBar style="light" />
  </>
}
