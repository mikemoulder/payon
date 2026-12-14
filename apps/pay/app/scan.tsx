import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { type Href, useRouter } from 'expo-router'
import { Camera } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { apiOrigin } from '@/constants/app-config'
import { billToken } from '@/features/pay/money'
import { Button, Empty, Text } from '@/features/ui/primitives'
import { space, useTheme } from '@/features/ui/theme'
import { TopBar } from '@/features/ui/top-bar'

export default function Scan() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [permission, requestPermission] = useCameraPermissions()
  const [hint, setHint] = useState('Point at the seller’s QR code')
  const opened = useRef(false)

  function read(text: string, pasted = false) {
    if (opened.current) return
    const token = billToken(text, apiOrigin)
    if (!token) { setHint(pasted ? 'The copied text is not a PayOn bill link' : 'That is not a PayOn bill'); return }
    opened.current = true
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    router.replace(`/pay/${token}` as Href)
  }
  const paste = async () => read(await Clipboard.getStringAsync(), true)

  if (!permission?.granted) return <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + space.md, paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.xl }}>
    <TopBar title="Scan to pay" />
    <View style={{ flex: 1, justifyContent: 'center' }}>
      {permission && <Empty icon={Camera} title="Let PayOn use the camera" body="It reads the bill’s QR code. Nothing is recorded or saved." action={<Button title={permission.canAskAgain ? 'Allow camera' : 'Open phone settings'} onPress={() => void (permission.canAskAgain ? requestPermission() : Linking.openSettings())} style={{ marginTop: space.md }} />} />}
    </View>
    <Button kind="secondary" title="Paste a bill link" onPress={() => void paste()} />
    {hint !== 'Point at the seller’s QR code' && <Text variant="callout" tone="negative" style={{ textAlign: 'center', marginTop: space.md }}>{hint}</Text>}
  </View>

  return <View style={{ flex: 1, backgroundColor: '#000' }}>
    <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => read(data)} />
    <View style={{ flex: 1, justifyContent: 'space-between', paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.xl }}>
      <TopBar />
      <View style={{ alignSelf: 'center', width: 264, height: 264, borderRadius: 36, borderWidth: 3, borderColor: '#fff' }} />
      <View style={{ gap: space.lg }}>
        <View accessibilityLiveRegion="polite" style={{ alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.66)', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 }}><Text variant="bodyStrong" style={{ color: '#fff' }}>{hint}</Text></View>
        <Button kind="secondary" title="Paste a bill link" onPress={() => void paste()} />
      </View>
    </View>
  </View>
}
