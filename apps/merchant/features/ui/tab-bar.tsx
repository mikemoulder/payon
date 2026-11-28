import type { ComponentProps } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Tabs } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { House, Plus, ReceiptText, Store, UserRound } from 'lucide-react-native'
import { fonts, tabBarHeight, useTheme } from './theme'
import type { Icon } from './primitives'

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

const tabs: Record<string, { label: string; icon: Icon }> = {
  index: { label: 'Home', icon: House },
  activity: { label: 'Activity', icon: ReceiptText },
  sell: { label: 'Charge', icon: Plus },
  store: { label: 'Store', icon: Store },
  account: { label: 'Account', icon: UserRound },
}

/**
 * The floating bottom bar: a solid rounded slab over the content, four destinations and a raised
 * Charge button in the middle, the one action a counter needs at any moment.
 */
export function TabBar({ state, navigateToTab }: TabBarProps) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) + 6 }]}>
    <View style={[styles.bar, {
      backgroundColor: theme.raised, borderColor: theme.hairline,
      shadowColor: theme.shadow, shadowOpacity: theme.scheme === 'dark' ? 0.6 : 0.12,
    }]}>
      {state.routes.map((route, index) => {
        const tab = tabs[route.name]
        if (!tab) return null
        const focused = state.index === index
        const press = () => {
          if (focused) return
          void Haptics.selectionAsync().catch(() => undefined)
          navigateToTab(route.key)
        }
        if (route.name === 'sell') return <Pressable key={route.key} onPress={press} accessibilityRole="tab" accessibilityLabel="Charge"
          accessibilityState={{ selected: focused }} style={styles.slot}>
          {({ pressed }) => <View style={[styles.charge, { backgroundColor: theme.ink, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
            <Plus size={26} color={theme.inverse} strokeWidth={2.6} />
          </View>}
        </Pressable>
        const IconComponent = tab.icon
        const color = focused ? theme.ink : theme.tertiary
        return <Pressable key={route.key} onPress={press} accessibilityRole="tab" accessibilityLabel={tab.label}
          accessibilityState={{ selected: focused }} style={styles.slot}>
          {({ pressed }) => <View style={[styles.item, { opacity: pressed ? 0.6 : 1 }]}>
            <View style={[styles.iconWrap, focused && { backgroundColor: theme.sunken }]}>
              <IconComponent size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
            </View>
            <Text style={[styles.label, { color, fontFamily: focused ? fonts.semibold : fonts.medium }]}>{tab.label}</Text>
          </View>}
        </Pressable>
      })}
    </View>
  </View>
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 14, right: 14, alignItems: 'center' },
  bar: {
    width: '100%', maxWidth: 520, height: tabBarHeight, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6,
    shadowOffset: { width: 0, height: 10 }, shadowRadius: 24, elevation: Platform.OS === 'android' ? 16 : 0,
  },
  slot: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center' },
  item: { alignItems: 'center', gap: 3 },
  iconWrap: { width: 48, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, letterSpacing: 0 },
  charge: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
})
