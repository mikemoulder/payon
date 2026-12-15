import { useLocalSearchParams } from 'expo-router'
import { Receipt } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { type Paid, readHistory } from '@/features/pay/history'
import { ReceiptCard } from '@/features/pay/receipt-card'
import { Empty, Screen } from '@/features/ui/primitives'
import { TopBar } from '@/features/ui/top-bar'

export default function ReceiptScreen() {
  const { signature } = useLocalSearchParams<{ signature: string }>()
  const [paid, setPaid] = useState<Paid | null>()
  useEffect(() => { void readHistory().then((all) => setPaid(all.find((item) => item.signature === signature) ?? null)) }, [signature])
  return <Screen style={{ flexGrow: 1 }}>
    <TopBar title="Receipt" />
    {paid && <View style={{ flex: 1, justifyContent: 'center', paddingBottom: 48 }}><ReceiptCard paid={paid} /></View>}
    {paid === null && <Empty icon={Receipt} title="Receipt not found" body="Receipts are kept on the phone that paid." />}
  </Screen>
}
