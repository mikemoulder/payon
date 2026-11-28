import { Tabs } from 'expo-router'
import { useWorkspace } from '@/features/merchant/session'
import { Setup } from '@/features/merchant/setup'
import { Loading } from '@/features/ui/primitives'
import { TabBar } from '@/features/ui/tab-bar'
import { useTheme } from '@/features/ui/theme'

export default function TabsLayout() {
  const theme = useTheme()
  const { workspace, error } = useWorkspace()
  if (!workspace) return error ? <Setup failed={error} /> : <Loading />
  if (!workspace.merchant) return <Setup />
  return <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.background }, animation: 'shift' }}>
    <Tabs.Screen name="index" />
    <Tabs.Screen name="activity" />
    <Tabs.Screen name="sell" />
    <Tabs.Screen name="store" />
    <Tabs.Screen name="account" />
  </Tabs>
}
