import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { Checkout } from "@/components/checkout";
import { money } from "@/lib/money";
import { sized } from "@/lib/photo";
import { byId } from "@/server/catalog";
import { graceMs, unseal } from "@/server/orders";
import { payon } from "@/server/payon";
/* eslint-disable @next/next/no-img-element */
export const metadata: Metadata = { title: "Your order", robots: { index: false }, referrer: "no-referrer" };

export default async function OrderPage({ params }: { params: Promise<{ order: string }> }) {
  const link = (await params).order, order = unseal(link);
  if (!order) return <main className="px-[var(--margin)] pt-10"><h1 className="text-2xl font-semibold">This order link is not valid</h1><Link href="/shop" className="btn mt-6">Back to the shop</Link></main>;
  const { checkoutUrl, androidUrl } = payon().links(order.checkout);
  const { bill, status, receipt } = await payon().getCheckout(order.checkout);
  const qr = await QRCode.toString(checkoutUrl, { type: "svg", margin: 1, errorCorrectionLevel: "L", color: { dark: "#17251d", light: "#ffffff" } });
  const android = /android/i.test((await headers()).get("user-agent") ?? "");
  return <main className="mx-auto grid max-w-5xl gap-8 px-[var(--margin)] pt-8 md:grid-cols-2">
    <Checkout key={link} link={link} qr={qr} payUrl={android ? androidUrl : checkoutUrl} android={android} expiresAt={bill.expiresAt} renewAt={bill.expiresAt + graceMs} practice={order.network === "devnet"}
      total={money(order.total, order.currency)} usdc={(Number(bill.usdc) / 1e6).toFixed(2)} first={{ status, signature: receipt?.signature ?? null }} />
    <section aria-labelledby="items" className="md:pt-2"><h2 id="items" className="text-[19px] font-semibold">In this order</h2>
      <ul className="mt-4 space-y-2">{order.lines.map((l) => { const p = byId.get(l.id); return <li key={l.id + l.size} className="flex items-center gap-4 bg-[var(--color-surface)] p-3">{p && <img src={sized(p.images[0], 160)} alt="" width={64} height={80} className="h-20 w-16 object-cover" />}<div><p className="font-medium">{p?.title ?? l.id}</p><p className="text-[13px] text-[var(--color-muted)]">{l.size === "One size" ? l.size : "Size " + l.size}, {l.qty} {l.qty === 1 ? "piece" : "pieces"}</p></div></li>; })}</ul>
      <dl className="mt-5 space-y-2 text-[15px]"><div className="flex justify-between"><dt>Total</dt><dd className="font-semibold tabular-nums">{money(order.total, order.currency)}</dd></div><div className="flex justify-between"><dt>Tollmark receives</dt><dd className="tabular-nums">{(Number(bill.usdc) / 1e6).toFixed(6)} USDC</dd></div><div className="flex justify-between"><dt>Rate</dt><dd className="tabular-nums">1 USDC = {money(Math.round(bill.rate * 100), order.currency)}</dd></div></dl>
      <p className="mt-4 text-[13px] text-[var(--color-muted)]">Rate by <a className="underline" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a>. Demo store: nothing is shipped.</p></section>
  </main>;
}
