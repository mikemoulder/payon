import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/card";
import { money } from "@/lib/money";
import { sized } from "@/lib/photo";
import { byId, catalog, categories, find } from "@/server/catalog";
import { visitor } from "@/server/locale";
/* eslint-disable @next/next/no-img-element */

const covers: Record<string, string> = { tees: "juniper-t-shirt", shirts: "crinkled-flannel", knitwear: "moray-sweater", jackets: "field-jacket", dresses: "lila-dress", trousers: "breakwater-pant", shorts: "hudson-2-5-short", shoes: "jodhpur-boot", accessories: "seafarer-beanie" };
const photo = (id: string, at = 0) => byId.get(id)!.images[at] ?? byId.get(id)!.images[0];

export default async function Home() {
  const { currency, price } = await visitor();
  const tag = (cents: number) => money(price(cents), currency);
  const cheapest = Math.min(...catalog.map((p) => p.usdCents));
  return <main>
    <section className="grid md:min-h-[78svh] md:grid-cols-2">
      {([["women", "Women", "harwood-puffer"], ["men", "Men", "alta-jacket"]] as const).map(([id, label, cover]) =>
        <Link key={id} href={"/shop?for=" + id} className="relative block h-[58svh] overflow-hidden md:h-auto">
          <div className="photo absolute inset-0"><img src={sized(photo(cover), 1400)} alt="" fetchPriority="high" width={1400} height={1750} /></div>
          <span className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/60 to-transparent p-[var(--margin)] pt-28 text-white"><span className="display text-[clamp(40px,7vw,104px)]">{label}</span><ArrowRight className="mb-2 size-7" aria-hidden /></span>
        </Link>)}
    </section>

    <section className="px-[var(--margin)] pt-14 md:flex md:items-end md:justify-between md:gap-10">
      <h1 className="display max-w-[14ch] text-[clamp(30px,4.4vw,64px)]">Pay with any token you hold</h1>
      <p className="mt-5 max-w-md text-[17px] md:mt-0">Fifty pieces from {tag(cheapest)}. Fill a cart in your own currency, then scan one code with PayOn. It finds the cheapest token in your wallet to pay with.</p>
    </section>

    <section aria-labelledby="new" className="px-[var(--margin)] pt-16">
      <div className="flex items-baseline justify-between"><h2 id="new" className="text-[22px] font-semibold">New in</h2><Link href="/shop" className="link-line text-[15px]">See everything</Link></div>
      <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 lg:grid-cols-4">{find({}).slice(0, 12).map((p) => <Card key={p.id} product={p} price={tag(p.usdCents)} />)}</ul>
    </section>

    <section aria-labelledby="departments" className="px-[var(--margin)] pt-20">
      <h2 id="departments" className="text-[22px] font-semibold">Shop by department</h2>
      <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3">{categories.map((c) =>
        <li key={c.id}><Link href={"/shop?cat=" + c.id} className="relative block"><div className="photo aspect-square"><img src={sized(photo(covers[c.id]), 800)} alt="" loading="lazy" width={800} height={800} /></div>
          <span className="mt-2 flex justify-between text-[15px] font-medium"><span>{c.label}</span><span className="tabular-nums text-[var(--color-muted)]">{find({ category: c.id }).length}</span></span></Link></li>)}</ul>
    </section>
  </main>;
}
