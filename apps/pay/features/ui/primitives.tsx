import type { ComponentType, PropsWithChildren, ReactNode } from 'react'
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text as RNText, View,
  type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { LucideProps } from 'lucide-react-native'
import { ChevronRight } from 'lucide-react-native'
import { fonts, radius, space, useTheme } from './theme'

export type Icon = ComponentType<LucideProps>

const variants = {
  display: { fontFamily: fonts.semibold, fontSize: 50, letterSpacing: -2, lineHeight: 58 },
  amount: { fontFamily: fonts.semibold, fontSize: 32, letterSpacing: -1.1, lineHeight: 38 },
  title: { fontFamily: fonts.bold, fontSize: 26, letterSpacing: -0.8, lineHeight: 32 },
  headline: { fontFamily: fonts.semibold, fontSize: 17, letterSpacing: -0.4, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 16, letterSpacing: -0.3, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 16, letterSpacing: -0.3, lineHeight: 21 },
  callout: { fontFamily: fonts.regular, fontSize: 14.5, letterSpacing: -0.15, lineHeight: 19 },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, letterSpacing: -0.05, lineHeight: 17 },
} satisfies Record<string, TextStyle>

type Tone = 'ink' | 'secondary' | 'tertiary' | 'positive' | 'pending' | 'negative' | 'inverse'

export function Text({ variant = 'body', tone = 'ink', numeric, style, ...props }: TextProps & { variant?: keyof typeof variants; tone?: Tone; numeric?: boolean }) {
  const theme = useTheme()
  return <RNText {...props} style={[variants[variant], { color: theme[tone] }, numeric && { fontVariant: ['tabular-nums'] }, style]} />
}

/** A scrolling screen that clears the status bar. */
export function Screen({ children, refreshing, onRefresh, style }: PropsWithChildren<{ refreshing?: boolean; onRefresh?: () => void; style?: StyleProp<ViewStyle> }>) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return <ScrollView
    style={{ flex: 1, backgroundColor: theme.background }}
    contentContainerStyle={[{ paddingTop: insets.top + space.md, paddingHorizontal: space.xl, paddingBottom: 28 + insets.bottom, gap: space.xxl }, style]}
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
  const height = size === 'lg' ? 54 : size === 'md' ? 44 : 34
  const background = kind === 'primary' ? theme.action : kind === 'secondary' ? theme.surface : kind === 'danger' ? theme.negativeSoft : 'transparent'
  const color = kind === 'primary' ? theme.inverse : kind === 'danger' ? theme.negative : theme.ink
  return <Pressable
    accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
    disabled={disabled || busy}
    onPress={(event) => { void Haptics.selectionAsync().catch(() => undefined); onPress?.(event) }}
    style={({ pressed }) => [{
      height, borderRadius: size === 'lg' ? 16 : radius.sm, backgroundColor: background, paddingHorizontal: size === 'sm' ? 14 : 22,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      opacity: disabled ? 0.3 : pressed ? 0.82 : 1, transform: [{ scale: pressed ? 0.985 : 1 }],
    }, style]}
    {...props}>
    {busy ? <ActivityIndicator color={color} /> : <>
      {IconComponent && <IconComponent size={size === 'sm' ? 16 : 19} color={color} strokeWidth={2.2} />}
      <RNText style={{ fontFamily: fonts.semibold, fontSize: size === 'sm' ? 15 : 17, letterSpacing: -0.35, color }}>{title}</RNText>
    </>}
  </Pressable>
}

export function Card({ children, style, padded = true }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; padded?: boolean }>) {
  const theme = useTheme()
  return <View style={[{ backgroundColor: theme.surface, borderRadius: radius.md, boxShadow: theme.shadow }, padded && { padding: space.lg }, style]}>{children}</View>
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
    neutral: [theme.surface, theme.ink], positive: [theme.ink, theme.inverse],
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
  const [background, color] = tone === 'positive' ? [theme.ink, theme.inverse] : tone === 'pending' ? [theme.raised, theme.ink]
    : tone === 'negative' ? [theme.negativeSoft, theme.negative] : [theme.surface, theme.secondary]
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: align, backgroundColor: background, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
    {dot && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />}
    <RNText style={{ fontFamily: fonts.semibold, fontSize: 12, color }}>{label}</RNText>
  </View>
}

/** An inset-grouped settings row: icon, label, optional value, and a chevron when it opens something. */
export function Row({ icon, label, value, onPress, destructive, trailing, last, choice }: { icon?: Icon; label: string; value?: string; onPress?: () => void; destructive?: boolean; trailing?: ReactNode; last?: boolean; choice?: boolean }) {
  const theme = useTheme()
  return <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined}
    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 56, backgroundColor: pressed ? theme.raised : 'transparent' })}>
    {icon && <IconBubble icon={icon} size={32} tone={destructive ? 'negative' : 'neutral'} />}
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, alignSelf: 'stretch', borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }}>
      <Text variant="body" tone={destructive ? 'negative' : 'ink'} style={{ flex: 1 }}>{label}</Text>
      {value !== undefined && <Text variant="callout" tone="secondary" numberOfLines={1} style={{ maxWidth: '55%' }}>{value}</Text>}
      {trailing}
      {onPress && !destructive && !choice && <ChevronRight size={18} color={theme.tertiary} />}
    </View>
  </Pressable>
}

export function Group({ children, title, footer }: PropsWithChildren<{ title?: string; footer?: string }>) {
  return <View style={{ gap: space.sm }}>
    {title && <Text variant="callout" tone="secondary" style={{ paddingHorizontal: space.lg }}>{title}</Text>}
    <Card padded={false} style={{ overflow: 'hidden' }}>{children}</Card>
    {footer && <Text variant="caption" tone="secondary" style={{ paddingHorizontal: space.lg }}>{footer}</Text>}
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
  const background = tone === 'negative' ? theme.negativeSoft : theme.surface
  return <View accessibilityRole="alert" style={{ backgroundColor: background, borderRadius: radius.md, padding: space.lg, gap: 6 }}>
    <Text variant="bodyStrong" tone={tone === 'negative' ? 'negative' : 'ink'}>{title}</Text>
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

/** The main action, fixed to the bottom of the screen above the gesture bar. */
export function BottomBar({ children }: PropsWithChildren) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: theme.glass, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.hairline, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: insets.bottom + space.md }}>
    {children}
  </View>
}

/** Label on the left, value on the right: one line of a summary. */
export function Line({ label, value, strong, last }: { label: string; value: ReactNode; strong?: boolean; last?: boolean }) {
  const theme = useTheme()
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.lg, minHeight: 50, paddingVertical: 12, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }}>
    <Text variant="body" tone="secondary">{label}</Text>
    {typeof value === 'string' ? <Text variant={strong ? 'headline' : 'bodyStrong'} numeric style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text> : value}
  </View>
}
