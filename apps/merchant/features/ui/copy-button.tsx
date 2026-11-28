import { useState } from 'react'
import { Pressable } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { Check, Copy } from 'lucide-react-native'
import { useTheme } from './theme'

export function CopyButton({ value, label }: { value: string; label: string }) {
  const theme = useTheme()
  const [copied, setCopied] = useState(false)
  return <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={copied ? 'Copied' : 'Copy ' + label}
    onPress={() => {
      void Clipboard.setStringAsync(value).then(() => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
        setCopied(true)
        setTimeout(() => setCopied(false), 1600)
      })
    }}
    style={({ pressed }) => ({ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.sunken, opacity: pressed ? 0.7 : 1 })}>
    {copied ? <Check size={16} color={theme.positive} strokeWidth={2.6} /> : <Copy size={16} color={theme.ink} />}
  </Pressable>
}
