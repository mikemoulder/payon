"use client";
import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";
import { addLine, useCart } from "@/lib/cart";

export function AddToCart({ id, sizes }: { id: string; sizes: { size: string; stock: boolean }[] }) {
  const single = sizes.length === 1;
  const [size, setSize] = useState<string | null>(single ? sizes[0].size : null);
  const [added, setAdded] = useState(false), [missing, setMissing] = useState(false);
  const inCart = useCart().filter((l) => l.id === id).reduce((sum, l) => sum + l.qty, 0);
  return <div className="mt-6">
    {!single && <fieldset><legend className="font-medium">Size{size && <span className="font-normal text-[var(--color-muted)]">: {size}</span>}</legend>
      <div className="mt-2 flex flex-wrap gap-1.5">{sizes.map((s) => <button key={s.size} type="button" className="chip" disabled={!s.stock} aria-pressed={size === s.size} onClick={() => { setSize(s.size); setAdded(false); setMissing(false); }}>{s.size}{!s.stock && <span className="sr-only"> sold out</span>}</button>)}</div></fieldset>}
    <button type="button" className="btn mt-5 min-h-14 w-full" onClick={() => { if (!size) return setMissing(true); addLine(id, size); setAdded(true); }}>Add to cart</button>
    <p role="status" className="mt-3 min-h-6 text-[15px]">{missing ? "Choose a size first." : added ? <span className="flex items-center gap-1.5"><Check className="size-4 text-[var(--color-ok)]" aria-hidden />Added, {inCart} in your cart. <Link href="/cart" className="font-semibold underline underline-offset-4">Go to cart</Link></span> : null}</p>
  </div>;
}
