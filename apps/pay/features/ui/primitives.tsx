import type { ComponentType, PropsWithChildren, ReactNode } from 'react'
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type PressableProps, type TextInputProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { LucideProps } from 'lucide-react-native'
import { ChevronRight } from 'lucide-react-native'
import { fonts, radius, space, tabBarHeight, useTheme, type Palette } from './theme'

export type Icon = ComponentType<LucideProps>

const variants = {
  display: { fontFamily: fonts.bold, fontSize: 46, letterSpacing: -1.8, lineHeight: 52 },
  largeTitle: { fontFamily: fonts.bold, fontSize: 32, letterSpacing: -1, lineHeight: 38 },
  title: { fontFamily: fonts.semibold, fontSize: 22, letterSpacing: -0.5, lineHeight: 28 },
  headline: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.2, lineHeight: 21 },
  body: { fontFamily: fonts.regular, fontSize: 15, letterSpacing: -0.1, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 15, letterSpacing: -0.1, lineHeight: 21 },
  callout: { fontFamily: fonts.regular, fontSize: 14, letterSpacing: -0.05, lineHeight: 19 },
  caption: { fontFamily: fonts.medium, fontSize: 12.5, letterSpacing: 0, lineHeight: 16 },
  overline: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, lineHeight: 14, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>

type Tone = 'ink' | 'secondary' | 'tertiary' | 'positive' | 'pending' | 'negative' | 'inverse' | 'heroInk' | 'heroMuted'

export function Text({ variant = 'body', tone = 'ink', numeric, style, ...props }: TextProps & { variant?: keyof typeof variants; tone?: Tone; numeric?: boolean }) {
  const theme = useTheme()
  return <RNText {...props} style={[variants[variant], { color: theme[tone] }, numeric && { fontVariant: ['tabular-nums'] }, style]} />
}

/** A scrolling screen that clears the status bar and the floating tab bar. */
export function Screen({ children, refreshing, onRefresh, tabs = true, style }: PropsWithChildren<{ refreshing?: boolean; onRefresh?: () => void; tabs?: boolean; style?: StyleProp<ViewStyle> }>) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return <ScrollView
    style={{ flex: 1, backgroundColor: theme.background }}
    contentContainerStyle={[{ paddingTop: insets.top + space.md, paddingHorizontal: space.xl, paddingBottom: (tabs ? tabBarHeight + 28 : 28) + insets.bottom, gap: space.xxl }, style]}
    keyboardShouldPersistTaps="handled"
    showsVerticalScrollIndicator={false}
    refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={theme.secondary} colors={[theme.ink]} progressBackgroundColor={theme.surface} /> : undefined}>
    {children}
  </ScrollView>
}

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  title: string
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'lg' | 'md' | 'sm'
  icon?: Icon
  busy?: boolean
  style?: StyleProp<ViewStyle>
}

export function Button({ title, kind = 'primary', size = 'lg', icon: IconComponent, busy, disabled, style, onPress, ...props }: ButtonProps) {
  const theme = useTheme()
  const height = size === 'lg' ? 54 : size === 'md' ? 44 : 36
  const background = kind === 'primary' ? theme.ink : kind === 'secondary' ? theme.sunken : kind === 'danger' ? theme.negativeSoft : 'transparent'
  const color = kind === 'primary' ? theme.inverse : kind === 'danger' ? theme.negative : theme.ink
  return <Pressable
    accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
    disabled={disabled || busy}
    onPress={(event) => { void Haptics.selectionAsync().catch(() => undefined); onPress?.(event) }}
    style={({ pressed }) => [{
      height, borderRadius: radius.pill, backgroundColor: background, paddingHorizontal: size === 'sm' ? 14 : 22,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      opacity: disabled ? 0.4 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }],
    }, style]}
    {...props}>
    {busy ? <ActivityIndicator color={color} /> : <>
      {IconComponent && <IconComponent size={size === 'sm' ? 16 : 19} color={color} strokeWidth={2.2} />}
      <RNText style={{ fontFamily: fonts.semibold, fontSize: size === 'sm' ? 14 : 16, letterSpacing: -0.2, color }}>{title}</RNText>
    </>}
  </Pressable>
}

/** A round action with a label under it, as in a bank app's quick actions. */
export function QuickAction({ label, icon: IconComponent, onPress, onHero }: { label: string; icon: Icon; onPress: () => void; onHero?: boolean }) {
  const theme = useTheme()
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { void Haptics.selectionAsync().catch(() => undefined); onPress() }}
    style={({ pressed }) => ({ alignItems: 'center', gap: 8, flex: 1, opacity: pressed ? 0.7 : 1 })}>
    <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: onHero ? theme.heroChip : theme.sunken }}>
      <IconComponent size={21} color={onHero ? theme.heroInk : theme.ink} strokeWidth={2} />
    </View>
    <Text variant="caption" tone={onHero ? 'heroInk' : 'ink'}>{label}</Text>
  </Pressable>
}

export function Card({ children, style, padded = true }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; padded?: boolean }>) {
  const theme = useTheme()
  return <View style={[{ backgroundColor: theme.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.hairline, overflow: 'hidden' }, padded && { padding: space.lg }, style]}>{children}</View>
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: -space.sm }}>
    <Text variant="headline">{title}</Text>
    {action && <Pressable hitSlop={12} accessibilityRole="button" onPress={onAction}><Text variant="callout" tone="secondary">{action}</Text></Pressable>}
  </View>
}

export function IconBubble({ icon: IconComponent, tone = 'neutral', size = 40 }: { icon: Icon; tone?: 'neutral' | 'positive' | 'pending' | 'negative' | 'ink'; size?: number }) {
  const theme = useTheme()
  const map: Record<string, [string, string]> = {
    neutral: [theme.sunken, theme.ink], positive: [theme.positiveSoft, theme.positive],
    pending: [theme.pendingSoft, theme.pending], negative: [theme.negativeSoft, theme.negative], ink: [theme.ink, theme.inverse],
  }
  const [background, color] = map[tone]
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}>
    <IconComponent size={size * 0.45} color={color} strokeWidth={2} />
  </View>
}

export type PillTone = 'positive' | 'pending' | 'negative' | 'neutral'
export function Pill({ label, tone = 'neutral', dot, align = 'flex-start' }: { label: string; tone?: PillTone; dot?: boolean; align?: 'flex-start' | 'center' | 'flex-end' }) {
  const theme = useTheme()
  const [background, color] = tone === 'positive' ? [theme.positiveSoft, theme.positive] : tone === 'pending' ? [theme.pendingSoft, theme.pending]
    : tone === 'negative' ? [theme.negativeSoft, theme.negative] : [theme.sunken, theme.secondary]
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: align, backgroundColor: background, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
    {dot && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />}
    <RNText style={{ fontFamily: fonts.semibold, fontSize: 12, color }}>{label}</RNText>
  </View>
}

export function Chip({ label, selected, onPress, count }: { label: string; selected: boolean; onPress: () => void; count?: number }) {
  const theme = useTheme()
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { void Haptics.selectionAsync().catch(() => undefined); onPress() }}
    style={({ pressed }) => ({ height: 36, paddingHorizontal: 15, borderRadius: radius.pill, flexDirection: 'row', gap: 6, alignItems: 'center',
      backgroundColor: selected ? theme.ink : theme.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: selected ? theme.ink : theme.hairline, opacity: pressed ? 0.8 : 1 })}>
    <RNText style={{ fontFamily: fonts.semibold, fontSize: 14, color: selected ? theme.inverse : theme.ink }}>{label}</RNText>
    {Boolean(count) && <RNText style={{ fontFamily: fonts.semibold, fontSize: 12, color: selected ? theme.inverse : theme.negative }}>{count}</RNText>}
  </Pressable>
}

/** An inset-grouped settings row: icon, label, optional value, and a chevron when it opens something. */
export function Row({ icon, label, value, onPress, destructive, trailing, last, choice }: { icon?: Icon; label: string; value?: string; onPress?: () => void; destructive?: boolean; trailing?: ReactNode; last?: boolean; choice?: boolean }) {
  const theme = useTheme()
  return <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined}
    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 56, backgroundColor: pressed ? theme.sunken : 'transparent' })}>
    {icon && <IconBubble icon={icon} size={32} tone={destructive ? 'negative' : 'neutral'} />}
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, alignSelf: 'stretch', borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }}>
      <Text variant="bodyStrong" tone={destructive ? 'negative' : 'ink'} style={{ flex: 1 }}>{label}</Text>
      {value !== undefined && <Text variant="callout" tone="secondary" numberOfLines={1} style={{ maxWidth: '55%' }}>{value}</Text>}
      {trailing}
      {onPress && !destructive && !choice && <ChevronRight size={18} color={theme.tertiary} />}
    </View>
  </Pressable>
}

export function Group({ children, title, footer }: PropsWithChildren<{ title?: string; footer?: string }>) {
  return <View style={{ gap: space.sm }}>
    {title && <Text variant="overline" tone="secondary" style={{ paddingHorizontal: space.xs }}>{title}</Text>}
    <Card padded={false}>{children}</Card>
    {footer && <Text variant="caption" tone="tertiary" style={{ paddingHorizontal: space.xs }}>{footer}</Text>}
  </View>
}

export function Empty({ icon, title, body, action }: { icon: Icon; title: string; body: string; action?: ReactNode }) {
  return <View style={{ alignItems: 'center', gap: space.md, paddingVertical: 36, paddingHorizontal: space.xl }}>
    <IconBubble icon={icon} size={56} />
    <Text variant="headline" style={{ textAlign: 'center' }}>{title}</Text>
    <Text variant="callout" tone="secondary" style={{ textAlign: 'center' }}>{body}</Text>
    {action}
  </View>
}

export function Notice({ tone, title, body, action }: { tone: 'pending' | 'negative' | 'neutral'; title: string; body?: string; action?: ReactNode }) {
  const theme = useTheme()
  const background = tone === 'pending' ? theme.pendingSoft : tone === 'negative' ? theme.negativeSoft : theme.sunken
  return <View accessibilityRole="alert" style={{ backgroundColor: background, borderRadius: radius.md, padding: space.lg, gap: 6 }}>
    <Text variant="bodyStrong" tone={tone === 'neutral' ? 'ink' : tone}>{title}</Text>
    {body && <Text variant="callout" tone="secondary">{body}</Text>}
    {action}
  </View>
}

export function Loading() {
  const theme = useTheme()
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.background }}><ActivityIndicator color={theme.secondary} /></View>
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const theme = useTheme()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.hairline, marginLeft: inset }} />
}

export const usePalette = (): Palette => useTheme()

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const theme = useTheme()
  return <View style={{ gap: 8 }}>
    <Text variant="caption" tone="secondary">{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor={theme.tertiary} selectionColor={theme.ink} cursorColor={theme.ink}
      style={[{ height: 56, borderRadius: radius.md, backgroundColor: theme.sunken, paddingHorizontal: space.lg, color: theme.ink, fontFamily: fonts.medium, fontSize: 17 }, style]}
      {...props} />
  </View>
}

/** The main action, fixed to the bottom on a solid ground so the list never shows through. */
export function Footer({ children }: PropsWithChildren) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + space.lg, backgroundColor: theme.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.hairline }}>{children}</View>
}
