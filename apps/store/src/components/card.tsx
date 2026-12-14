import Link from "next/link";
import { sized } from "@/lib/photo";
import type { Product } from "@/server/catalog";
/* eslint-disable @next/next/no-img-element */
export function Card({ product: p, price, eager }: { product: Product; price: string; eager?: boolean }) {
  return <li><Link href={"/p/" + p.id} className="block">
    <div className="photo aspect-[4/5]"><img src={sized(p.images[0], 700)} alt={p.title} loading={eager ? "eager" : "lazy"} width={700} height={875} /></div>
    <p className="mt-3 text-[13px] text-[var(--color-muted)]">{p.brand}</p>
    <h3 className="text-[15px] font-medium leading-snug">{p.title}</h3>
    {p.colour && <p className="text-[13px] text-[var(--color-muted)]">{p.colour}</p>}
    <p className="mt-1 text-[15px] font-semibold tabular-nums">{price}</p>
  </Link></li>;
}
