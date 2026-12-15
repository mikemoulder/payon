import { X } from 'lucide-react-native'
import { Modal, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text } from './primitives'
import { space, useTheme } from './theme'
import { TokenRow } from './token-row'

export type SheetToken = { mint: string; symbol: string; name: string; image: string | null; subtitle?: string; value?: string; muted?: boolean }

/** A full list of tokens to choose one from, sliding up over the screen. */
export function TokenSheet({ visible, title, tokens, selected, onSelect, onClose }: { visible: boolean; title: string; tokens: SheetToken[]; selected?: string; onSelect: (mint: string) => void; onClose: () => void }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} statusBarTranslucent>
    <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: theme.scrim }} />
    <View style={{ maxHeight: '78%', backgroundColor: theme.background, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: space.sm }}>
      <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.raised }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingVertical: space.md }}>
        <Text variant="headline" style={{ flex: 1 }}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center' }}><X size={18} color={theme.ink} /></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.xl, gap: space.sm }}>
        {tokens.map((token) => <TokenRow key={token.mint} image={token.image} symbol={token.symbol} title={token.symbol} subtitle={token.subtitle ?? token.name} value={token.value} muted={token.muted}
          selected={token.mint === selected} onPress={() => { onSelect(token.mint); onClose() }} />)}
      </ScrollView>
    </View>
  </Modal>
}
