import { useMemo } from 'react'
import { RefreshControl, ScrollView, SectionList, StyleSheet, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ReceiptText } from 'lucide-react-native'
import { applyFilter, byDay, type Filter } from '@/features/merchant/ledger'
import { LedgerRow } from '@/features/merchant/ledger-row'
import { useWorkspace } from '@/features/merchant/session'
import { Chip, Divider, Empty, Text } from '@/features/ui/primitives'
import { radius, space, tabBarHeight, useTheme } from '@/features/ui/theme'

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'counter', label: 'Counter' }, { id: 'online', label: 'Online' },
  { id: 'agent', label: 'Agent' }, { id: 'sign', label: 'Store sign' }, { id: 'review', label: 'Review' },
]

export default function Activity() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ filter?: Filter }>()
  const { items, refresh, refreshing } = useWorkspace()
  // The filter lives in the route, so Home's "needs review" banner can open this tab already filtered.
  const filter: Filter = filters.find((item) => item.id === params.filter)?.id ?? 'all'
  const sections = useMemo(() => byDay(applyFilter(items, filter)), [items, filter])
  const review = items.filter((item) => item.status === 'review').length

  return <SectionList
    style={{ flex: 1, backgroundColor: theme.background }}
    contentContainerStyle={{ paddingTop: insets.top + space.md, paddingBottom: tabBarHeight + 28 + insets.bottom }}
    sections={sections}
    keyExtractor={(item) => item.key}
    stickySectionHeadersEnabled={false}
    showsVerticalScrollIndicator={false}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.secondary} colors={[theme.ink]} progressBackgroundColor={theme.surface} />}
    ListHeaderComponent={<View style={{ gap: space.lg, paddingBottom: space.sm }}>
      <Text variant="largeTitle" style={{ paddingHorizontal: space.xl }}>Activity</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl }}>
        {filters.map((item) => <Chip key={item.id} label={item.label} selected={filter === item.id} count={item.id === 'review' ? review : undefined} onPress={() => router.setParams({ filter: item.id })} />)}
      </ScrollView>
    </View>}
    renderSectionHeader={({ section }) => <Text variant="overline" tone="secondary" style={{ paddingHorizontal: space.xl + space.xs, paddingTop: space.xl, paddingBottom: space.sm }}>{section.title}</Text>}
    renderItem={({ item, index, section }) => {
      const first = index === 0
      const last = index === section.data.length - 1
      return <View style={{
        marginHorizontal: space.xl, backgroundColor: theme.surface, overflow: 'hidden',
        borderColor: theme.hairline, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth,
        borderTopWidth: first ? StyleSheet.hairlineWidth : 0, borderBottomWidth: last ? StyleSheet.hairlineWidth : 0,
        borderTopLeftRadius: first ? radius.lg : 0, borderTopRightRadius: first ? radius.lg : 0,
        borderBottomLeftRadius: last ? radius.lg : 0, borderBottomRightRadius: last ? radius.lg : 0,
      }}>
        {!first && <Divider inset={70} />}
        <LedgerRow item={item} />
      </View>
    }}
    ListEmptyComponent={<Empty icon={ReceiptText} title={filter === 'all' ? 'No payments yet' : 'Nothing here'}
      body={filter === 'all' ? 'Verified payments from your counter, store link, agents and printed sign appear here.' : 'No payments match this filter.'} />}
  />
}
