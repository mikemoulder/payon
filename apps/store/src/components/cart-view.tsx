"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { MAX_QTY, setQty, useCart } from "@/lib/cart";
import { money, type Currency } from "@/lib/money";
import { sized } from "@/lib/photo";
/* eslint-disable @next/next/no-img-element */

type Quote = { currency: Currency; total: number; lines: { id: string; size: string; qty: number; title: string; brand: string; image: string; gone: boolean; total: number }[] };
const post = (path: string, body: unknown) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function CartView({ currency }: { currency: Currency }) {
  const router = useRouter(), lines = useCart();
  const [quote, setQuote] = useState<Quote | null>(null), [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [practice, setPractice] = useState(false), [again, setAgain] = useState(0);

  // The server prices every change. The browser never works out money.
  useEffect(() => {
    if (!lines.length) return;
    let current = true;
    post("/api/cart", { lines }).then((r) => (r.ok ? r.json() : Promise.reject())).then((next: Quote) => { if (current) setQuote(next); }).catch(() => { if (current) setError("Your cart could not be priced. Check your connection and refresh."); });
    return () => { current = false; };
  }, [lines, again]);

  if (!lines.length) return <div className="mt-8 bg-[var(--color-surface)] px-6 py-20 text-center"><p className="text-[19px] font-medium">Your cart is empty</p><Link href="/shop" className="btn mt-6">Start shopping</Link></div>;
  if (!quote) return <p className="mt-8 text-[var(--color-muted)]" aria-busy>{error ?? "Pricing your cart"}</p>;

  const settled = quote.currency === currency && quote.lines.length === lines.length && quote.lines.every((q, i) => q.id === lines[i].id && q.size === lines[i].size && q.qty === lines[i].qty);
  async function pay() {
    if (!quote) return;
    setBusy(true); setError(null);
    try {
      const response = await post("/api/checkout", { lines, currency: quote.currency, expected: quote.total, network: practice ? "devnet" : "mainnet" });
      const data = await response.json() as { order?: string; error?: string };
      if (data.order) return router.push("/orders/" + data.order);
      setError(data.error ?? "The checkout could not be opened. Try again."); setAgain((n) => n + 1);
    } catch { setError("The checkout could not be opened. Check your connection and try again."); }
    setBusy(false);
  }
  return <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
    <ul className="space-y-2">{quote.lines.map((l) => {
      const qty = lines.find((x) => x.id === l.id && x.size === l.size)?.qty ?? l.qty;
      return <li key={l.id + l.size} className="flex gap-4 bg-[var(--color-surface)] p-3 sm:p-4">
        <Link href={"/p/" + l.id} className="shrink-0">{l.image && <img src={sized(l.image, 240)} alt="" width={96} height={120} className="h-[120px] w-24 object-cover" />}</Link>
        <div className="flex min-w-0 flex-1 flex-col"><p className="text-[13px] text-[var(--color-muted)]">{l.brand}</p><Link href={"/p/" + l.id} className="link-line font-medium">{l.title}</Link><p className="text-[13px] text-[var(--color-muted)]">{l.size === "One size" ? l.size : "Size " + l.size}</p>
          {l.gone && <p className="text-[13px] font-medium text-[var(--color-danger)]">No longer for sale. Remove it to continue.</p>}
          <div className="mt-auto flex items-center gap-3 pt-3"><div className="flex items-center bg-[var(--color-surface-2)]">
            <button type="button" aria-label={`One less ${l.title}`} className="grid size-11 place-items-center" onClick={() => setQty(l.id, l.size, qty - 1)}><Minus className="size-4" aria-hidden /></button><span className="w-6 text-center tabular-nums">{qty}</span>
            <button type="button" aria-label={`One more ${l.title}`} disabled={qty >= MAX_QTY} className="grid size-11 place-items-center disabled:opacity-40" onClick={() => setQty(l.id, l.size, qty + 1)}><Plus className="size-4" aria-hidden /></button></div>
            <button type="button" className="text-[13px] underline underline-offset-4" onClick={() => setQty(l.id, l.size, 0)}>Remove</button></div></div>
        <p className="shrink-0 font-semibold tabular-nums">{l.gone ? "" : money(l.total, quote.currency)}</p>
      </li>;
    })}</ul>
    <aside aria-label="Order total" className="h-fit bg-[var(--color-ink)] p-6 text-[var(--color-ink-fg)] lg:sticky lg:top-20">
      <p className="flex items-baseline justify-between"><span className="text-[17px]">Total</span><span className="text-[28px] font-semibold tabular-nums" aria-live="polite">{settled ? money(quote.total, quote.currency) : "…"}</span></p>
      <label className="mt-5 flex cursor-pointer items-start gap-3 text-[15px]"><input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} className="mt-0.5 size-5 accent-[var(--color-ink-fg)]" /><span>Practice with free test USDC on devnet. Any-token payments need real tokens.</span></label>
      <button type="button" className="btn btn-invert mt-5 min-h-14 w-full" disabled={busy || !settled || quote.lines.some((l) => l.gone)} onClick={pay}>{busy ? "Opening PayOn" : "Pay with PayOn"}</button>
      {error && <p role="alert" className="mt-4 text-[15px] font-medium">{error}</p>}
      <p className="mt-4 text-[13px]">Demo store: nothing is shipped.{practice ? "" : " This payment is real and cannot be undone."}</p>
    </aside>
  </div>;
}
