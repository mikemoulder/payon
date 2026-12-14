"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ChevronDown, Search, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cart";
import { currencies, type Currency } from "@/lib/money";

export function Header({ currency, place }: { currency: Currency; place: string | null }) {
  const count = useCart().reduce((sum, line) => sum + line.qty, 0);
  return <header className="sticky top-0 z-40 bg-white">
    <div className="flex h-16 items-center gap-3 px-[var(--margin)] sm:gap-7">
      <Link href="/" className="display shrink-0 text-lg sm:text-xl">Tollmark</Link>
      <nav aria-label="Shop" className="hidden items-center gap-6 text-[15px] md:flex">
        <Link className="link-line" href="/shop?for=women">Women</Link>
        <Link className="link-line" href="/shop?for=men">Men</Link>
        <Link className="link-line" href="/shop?cat=shoes">Shoes</Link>
        <Link className="link-line" href="/shop?cat=accessories">Accessories</Link>
      </nav>
      <form action="/shop" role="search" className="relative ml-auto hidden w-56 lg:block">
        <label htmlFor="search" className="sr-only">Search the shop</label>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--color-muted)]" aria-hidden />
        <input id="search" name="q" type="search" placeholder="Search" className="h-10 w-full bg-[var(--color-surface-2)] pl-9 pr-3 text-[15px] placeholder:text-[var(--color-muted)]" />
      </form>
      <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
        <CurrencyPicker currency={currency} place={place} />
        <Link href="/cart" className="btn min-h-10 px-4"><ShoppingBag className="size-4" aria-hidden /><span className="tabular-nums">{count}</span><span className="sr-only">items in your cart</span></Link>
      </div>
    </div>
    <nav aria-label="Shop" className="scroller flex gap-1 px-[var(--margin)] pb-2 text-[15px] md:hidden">
      {[["Women", "for=women"], ["Men", "for=men"], ["Shoes", "cat=shoes"], ["Accessories", "cat=accessories"], ["Everything", ""]].map(([label, query]) => <Link key={label} href={"/shop" + (query && "?" + query)} className="chip shrink-0">{label}</Link>)}
    </nav>
  </header>;
}

function CurrencyPicker({ currency, place }: { currency: Currency; place: string | null }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <label className="relative flex h-10 items-center bg-[var(--color-surface-2)]" title={place ? `Shown in ${currency} because you are visiting from ${place}` : undefined}>
    <span className="sr-only">Show prices in{place ? `. Chosen from your location, ${place}` : ""}</span>
    <select value={currency} disabled={busy} aria-busy={busy} className="h-10 appearance-none bg-transparent pl-3 pr-8 text-[15px] font-semibold disabled:opacity-50"
      onChange={(event) => { const next = event.target.value; start(async () => { await fetch("/api/currency", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currency: next }) }); router.refresh(); }); }}>
      {currencies.map((c) => <option key={c.code} value={c.code}>{c.symbol} {c.code}</option>)}
    </select>
    <ChevronDown className="pointer-events-none absolute right-2.5 size-4" aria-hidden />
  </label>;
}
