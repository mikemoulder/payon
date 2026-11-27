import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'

export default function RootLayout() {
  return (
    <AppProviders>
      <Stack>
        <Stack.Screen name="index" options={{ title: "Merchant", headerShadowVisible: false }} />
      </Stack>
      <StatusBar style="auto" />
    </AppProviders>
  )
}
