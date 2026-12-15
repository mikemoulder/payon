import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { useSettings } from '@/features/settings/settings'
import { Loading } from '@/features/ui/primitives'
import { useTheme } from '@/features/ui/theme'

export const unstable_settings = { initialRouteName: 'index' }

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold })
  return <AppProviders>{fontsLoaded || fontError ? <Navigator /> : <Loading />}</AppProviders>
}

function Navigator() {
  const theme = useTheme()
  const { ready } = useSettings()
  useEffect(() => { void SystemUI.setBackgroundColorAsync(theme.background).catch(() => undefined) }, [theme.background])
  if (!ready) return <Loading />
  return <>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="scan" options={{ animation: 'fade', presentation: 'fullScreenModal' }} />
      <Stack.Screen name="pay/[token]" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="deposit" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="withdraw" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="swap" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="import" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="receipt/[signature]" options={{ animation: 'slide_from_bottom' }} />
    </Stack>
    <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
  </>
}
