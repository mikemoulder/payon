import { useLocalSearchParams } from 'expo-router'
import { Receipt } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { type Paid, readHistory } from '@/features/pay/history'
import { fiat } from '@/features/pay/money'
import { ReceiptCard } from '@/features/pay/receipt-card'
import { Empty, Screen, Text } from '@/features/ui/primitives'
import { TopBar } from '@/features/ui/top-bar'

export default function ReceiptScreen() {
  const { signature } = useLocalSearchParams<{ signature: string }>()
  const [paid, setPaid] = useState<Paid | null>()
  useEffect(() => { void readHistory().then((all) => setPaid(all.find((item) => item.signature === signature) ?? null)) }, [signature])
  return <Screen tabs={false}>
    <TopBar title="Receipt" />
    {paid && <><View style={{ alignItems: 'center', gap: 4 }}><Text variant="bodyStrong" tone="secondary">{paid.label}</Text><Text variant="display" numeric adjustsFontSizeToFit numberOfLines={1}>{fiat(Number(paid.fiatMinor) / 100, paid.currency, true)}</Text></View><ReceiptCard paid={paid} /></>}
    {paid === null && <Empty icon={Receipt} title="Receipt not found" body="Receipts are kept on the phone that paid." />}
  </Screen>
}
