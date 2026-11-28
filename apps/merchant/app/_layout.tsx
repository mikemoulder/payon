import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter'
import { AppProviders } from '@/components/app-providers'
import { SessionProvider, useSession, WorkspaceProvider } from '@/features/merchant/session'
import { Loading } from '@/features/ui/primitives'
import { useTheme } from '@/features/ui/theme'

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold })
  return <AppProviders>
    <SessionProvider>
      {fontsLoaded ? <Navigator /> : <Loading />}
    </SessionProvider>
  </AppProviders>
}

function Navigator() {
  const theme = useTheme()
  const { session } = useSession()
  if (session === undefined) return <Loading />
  const stack = <>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background }, animation: 'fade_from_bottom' }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(session)}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="receipt/[id]" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="top-up" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack.Protected>
    </Stack>
    <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
  </>
  return session ? <WorkspaceProvider key={session.user.id} session={session}>{stack}</WorkspaceProvider> : stack
}
