import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/card";
import { money } from "@/lib/money";
import { categories, facets, find, readQuery } from "@/server/catalog";
import { visitor } from "@/server/locale";

type Params = Record<string, string | string[] | undefined>;
type Props = { searchParams: Promise<Params> };
const peopleNames = { women: "Women", men: "Men" };
const heading = (q: ReturnType<typeof readQuery>) => {
  const category = categories.find((c) => c.id === q.category)?.label;
  if (q.q) return `Results for “${q.q}”`;
  return q.people && category ? `${peopleNames[q.people]}: ${category}` : category ?? (q.people ? peopleNames[q.people] : "Everything");
};
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> { return { title: heading(readQuery(await searchParams)) }; }

export default async function Shop({ searchParams }: Props) {
  const params = await searchParams, query = readQuery(params);
  const { currency, price } = await visitor();
  const found = find(query), { categories: kinds, sizes, brands } = facets(query);
  const to = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    return "/shop" + (next.size ? "?" + next : "");
  };
  const filtered = query.size || query.brand || query.q;
  return <main className="px-[var(--margin)] pt-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="display text-[clamp(28px,4vw,56px)]">{heading(query)}</h1><p className="mt-2 text-[15px] text-[var(--color-muted)]">{found.length} {found.length === 1 ? "piece" : "pieces"}</p></div>
      <div className="flex gap-1" role="group" aria-label="Show">{([[undefined, "All"], ["women", "Women"], ["men", "Men"]] as const).map(([id, label]) => <Link key={label} scroll={false} href={to({ for: id, size: undefined, brand: undefined })} aria-current={query.people === id ? "true" : undefined} className="chip">{label}</Link>)}</div>
    </div>
    <nav aria-label="Departments" className="scroller -mx-[var(--margin)] mt-6 flex gap-1 px-[var(--margin)]">
      <Link href={to({ cat: undefined, size: undefined, brand: undefined })} scroll={false} aria-current={!query.category ? "page" : undefined} className="chip shrink-0">All</Link>
      {kinds.map((c) => <Link key={c.id} scroll={false} href={to({ cat: c.id, size: undefined, brand: undefined })} aria-current={query.category === c.id ? "page" : undefined} className="chip shrink-0">{c.label}</Link>)}
    </nav>
    <div className="mt-8 grid gap-10 lg:grid-cols-[210px_minmax(0,1fr)]">
      <aside aria-label="Filters">
        <details className="group lg:hidden"><summary className="btn btn-soft w-full list-none">Filter and sort{filtered || query.sort ? " (on)" : ""}</summary><div className="pt-5"><Filters /></div></details>
        <div className="sticky top-20 hidden max-h-[calc(100svh-96px)] overflow-y-auto lg:block"><Filters /></div>
      </aside>
      <section aria-label="Products">
        {found.length ? <ul className="grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 xl:grid-cols-4">{found.map((p, i) => <Card key={p.id} product={p} price={money(price(p.usdCents), currency)} eager={i < 4} />)}</ul>
          : <div className="bg-[var(--color-surface)] px-6 py-16 text-center"><p className="text-[17px] font-medium">Nothing matches that</p><Link href="/shop" className="btn mt-5">Show everything</Link></div>}
      </section>
    </div>
  </main>;

  function Filters() {
    const row = "flex min-h-9 items-center justify-between px-2 text-[15px] hover:bg-[var(--color-surface-2)] aria-[current=true]:bg-[var(--color-ink)] aria-[current=true]:text-[var(--color-ink-fg)]";
    return <div className="space-y-7">
      <div><h2 className="mb-2 font-semibold">Sort</h2>{([[undefined, "Featured"], ["low", "Price, low to high"], ["high", "Price, high to low"]] as const).map(([id, label]) => <Link key={label} scroll={false} href={to({ sort: id })} aria-current={query.sort === id ? "true" : undefined} className={row}>{label}</Link>)}</div>
      {sizes.length > 0 && <div><h2 className="mb-2 font-semibold">Size</h2><div className="flex flex-wrap gap-1">{sizes.map((size) => <Link key={size} scroll={false} href={to({ size: query.size === size ? undefined : size })} aria-current={query.size === size ? "true" : undefined} className="chip min-h-9 min-w-10 px-2">{size}</Link>)}</div></div>}
      <div><h2 className="mb-2 font-semibold">Brand</h2>{brands.map(([brand, count]) => <Link key={brand} scroll={false} href={to({ brand: query.brand === brand ? undefined : brand })} aria-current={query.brand === brand ? "true" : undefined} className={row}><span>{brand}</span><span className="text-[13px] tabular-nums opacity-70">{count}</span></Link>)}</div>
      {filtered && <Link href={to({ size: undefined, brand: undefined, q: undefined })} className="btn btn-soft w-full">Clear filters</Link>}
    </div>;
  }
}
