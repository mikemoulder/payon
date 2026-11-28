import { formatAsset, parseAgentOrderReference, saleLabel, type Workspace } from '@devpack/contracts'

export type Channel = 'counter' | 'online' | 'agent' | 'sign'
export type Status = 'paid' | 'open' | 'confirming' | 'expired' | 'review'

/** One line of the merchant's history: a checkout, or a payment straight to the store sign's wallet. */
export type LedgerItem = {
  key: string
  kind: 'payment' | 'deposit'
  /** The payment id, or the deposit's signature and asset joined by a colon. */
  id: string
  channel: Channel
  title: string
  asset: 'USDC' | 'SOL'
  amount: string
  status: Status
  signature: string | null
  at: string | null
  orderReference: string | null
  note: string | null
  agentJob: { serviceId: string; jobId: string } | null
  source: string | null
}

export const statusLabel: Record<Status, string> = {
  paid: 'Paid', open: 'Waiting', confirming: 'Confirming', expired: 'Expired', review: 'Needs review',
}

export const channelLabel: Record<Channel, string> = {
  counter: 'Counter', online: 'Online', agent: 'Agent', sign: 'Store sign',
}

/**
 * Builds the history newest first. A deposit whose signature a checkout already verified is left
 * out (the server does the same), so a sale appears once.
 */
export function ledger(workspace: Workspace): LedgerItem[] {
  const verified = new Set(workspace.activity.map(({ payment }) => payment.signature).filter(Boolean))
  const payments = workspace.activity.map(({ payment, orderReference, note, createdAt }): LedgerItem => {
    const agentJob = parseAgentOrderReference(orderReference)
    return {
      key: 'p:' + payment.id, kind: 'payment', id: payment.id,
      channel: agentJob ? 'agent' : payment.channel,
      title: agentJob ? agentJob.serviceId.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()) : saleLabel(payment.channel, orderReference),
      asset: 'USDC', amount: payment.amount, status: payment.status, signature: payment.signature,
      at: createdAt ?? null, orderReference, note, agentJob, source: null,
    }
  })
  const deposits = workspace.deposits.filter((deposit) => !verified.has(deposit.signature)).map((deposit): LedgerItem => ({
    key: 'd:' + deposit.signature + ':' + deposit.asset, kind: 'deposit', id: deposit.signature + ':' + deposit.asset,
    channel: 'sign', title: deposit.source && deposit.source === workspace.linkedWallet ? 'Top up from your wallet' : 'Store sign payment', asset: deposit.asset, amount: deposit.amount, status: 'paid',
    signature: deposit.signature, at: deposit.receivedAt, orderReference: null, note: null, agentJob: null, source: deposit.source,
  }))
  return [...payments, ...deposits].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
}

export type Filter = 'all' | Channel | 'review'

export function applyFilter(items: LedgerItem[], filter: Filter) {
  if (filter === 'all') return items
  if (filter === 'review') return items.filter((item) => item.status === 'review')
  return items.filter((item) => item.channel === filter)
}

/** Groups items under "Today", "Yesterday" or the date, keeping their order. */
export function byDay(items: LedgerItem[], now = new Date()) {
  const groups: { title: string; data: LedgerItem[] }[] = []
  for (const item of items) {
    const title = dayTitle(item.at, now)
    const last = groups[groups.length - 1]
    if (last?.title === title) last.data.push(item)
    else groups.push({ title, data: [item] })
  }
  return groups
}

export function dayTitle(at: string | null, now = new Date()) {
  if (!at) return 'Earlier'
  const date = new Date(at)
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const days = Math.round((start(now) - start(date)) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return date.toLocaleDateString(undefined, { weekday: days < 7 ? 'long' : undefined, day: 'numeric', month: 'long', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}

export function timeOf(at: string | null) {
  return at ? new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''
}

/** "1,234.50" as whole part and two-digit cents, so the balance can draw the cents smaller. */
export function splitAmount(asset: 'USDC' | 'SOL', baseUnits: string) {
  const text = formatAsset(asset, baseUnits)
  const [whole, fraction = ''] = text.split('.')
  return { whole: whole.replace(/\B(?=(\d{3})+(?!\d))/g, ','), fraction: asset === 'USDC' ? (fraction + '00').slice(0, 2) : fraction }
}

/** A short amount for lists: "12.50", "1,204.00", or SOL with its own decimals. */
export function displayAmount(asset: 'USDC' | 'SOL', baseUnits: string) {
  const { whole, fraction } = splitAmount(asset, baseUnits)
  return whole + '.' + fraction
}

export function shortAddress(address: string, size = 4) {
  return address.length > size * 2 + 1 ? address.slice(0, size) + '…' + address.slice(-size) : address
}

export function explorerUrl(signature: string) {
  return 'https://explorer.solana.com/tx/' + signature + '?cluster=devnet'
}

export function greeting(now = new Date()) {
  const hour = now.getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? words[0]?.[1] ?? '')).toUpperCase() || 'P'
}
