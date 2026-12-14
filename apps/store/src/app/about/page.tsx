import type { Metadata } from "next";
import { catalog } from "@/server/catalog";
export const metadata: Metadata = { title: "About this demo" };
export default function About() {
  const shops = [...new Set(catalog.map((p) => p.store))].sort();
  return <main className="px-[var(--margin)] pt-8"><h1 className="display text-[clamp(28px,4vw,56px)]">About this demo</h1>
    <div className="mt-6 max-w-[65ch] space-y-4 text-[17px]"><p>Tollmark is not a real shop. It exists to show PayOn at a checkout, so nothing you buy here is shipped. Payments on mainnet are real and go to Tollmark&rsquo;s PayOn Business account; practice orders use free test USDC.</p>
      <p>Tollmark is not connected to the brands shown. Product names, descriptions and photographs belong to them and to the shops that sell the real pieces: {shops.join(", ")}. Every piece links to its real listing, and its demo price is 1% of the price there on 23 October 2026.</p>
      <p>Your currency is chosen from the country of your connection, or from the menu at the top. Exchange rates come from the CoinGecko API.</p></div>
    <h2 className="mt-12 text-[22px] font-semibold">Photographs and products</h2>
    <ul className="mt-4 grid gap-x-8 gap-y-1 text-[15px] sm:grid-cols-2 lg:grid-cols-3">{catalog.map((p) => <li key={p.id}><a className="link-line" href={p.url} target="_blank" rel="noreferrer">{p.brand}, {p.title}</a> <span className="text-[var(--color-muted)]">at {p.store}</span></li>)}</ul></main>;
}
