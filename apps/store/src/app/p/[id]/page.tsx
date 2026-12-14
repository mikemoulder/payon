import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/add";
import { Card } from "@/components/card";
import { money } from "@/lib/money";
import { sized } from "@/lib/photo";
import { byId, catalog, categories } from "@/server/catalog";
import { visitor } from "@/server/locale";
/* eslint-disable @next/next/no-img-element */

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: byId.get((await params).id)?.title ?? "Not found" }; }

export default async function ProductPage({ params }: Props) {
  const p = byId.get((await params).id);
  if (!p) notFound();
  const { currency, price } = await visitor();
  const category = categories.find((c) => c.id === p.category)!;
  const more = catalog.filter((x) => x.id !== p.id && x.people.some((w) => p.people.includes(w))).sort((a, b) => Number(b.category === p.category) - Number(a.category === p.category)).slice(0, 4);
  return <main className="px-[var(--margin)] pt-4">
    <nav aria-label="Breadcrumb" className="text-[13px] text-[var(--color-muted)]"><Link className="link-line" href="/shop">Shop</Link> / <Link className="link-line" href={"/shop?cat=" + category.id}>{category.label}</Link></nav>
    <div className="mt-5 grid gap-8 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-14">
      <div className="scroller -mx-[var(--margin)] flex snap-x snap-mandatory gap-2 px-[var(--margin)] md:mx-0 md:grid md:grid-cols-2 md:px-0">{p.images.map((src, i) => <div key={src} className="photo aspect-[4/5] w-[86%] shrink-0 snap-center md:w-auto"><img src={sized(src, 1000)} alt={i ? "" : p.title} width={1000} height={1250} loading={i ? "lazy" : "eager"} /></div>)}</div>
      <div className="md:sticky md:top-20 md:self-start">
        <p className="text-[15px] text-[var(--color-muted)]">{p.brand}</p>
        <h1 className="mt-1 text-[clamp(26px,2.6vw,38px)] font-semibold leading-tight tracking-[-0.02em]">{p.title}</h1>
        {p.colour && <p className="mt-1 text-[15px]">{p.colour}</p>}
        <p className="mt-4 text-[26px] font-semibold tabular-nums">{money(price(p.usdCents), currency)}</p>
        <AddToCart id={p.id} sizes={p.sizes} />
        {p.about && <p className="mt-8 max-w-[60ch] leading-relaxed">{p.about}</p>}
        <p className="mt-6 bg-[var(--color-surface)] p-4 text-[15px]">Demo price, and nothing is shipped. {p.store} sells the real one for {money(p.listCents, "USD")}: <a className="underline underline-offset-4" href={p.url} target="_blank" rel="noreferrer">see it there</a>.</p>
      </div>
    </div>
    <section aria-labelledby="more" className="pt-20"><h2 id="more" className="text-[22px] font-semibold">More like this</h2><ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-9 lg:grid-cols-4">{more.map((x) => <Card key={x.id} product={x} price={money(price(x.usdCents), currency)} />)}</ul></section>
  </main>;
}
