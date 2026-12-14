import Link from "next/link";
export function Footer() {
  return <footer className="mt-28 grid gap-12 bg-[var(--color-ink)] px-[var(--margin)] py-14 text-[var(--color-ink-fg)] md:grid-cols-[1.4fr_1fr_1fr]">
    <div><p className="display text-2xl">Tollmark</p><p className="mt-4 max-w-sm text-[15px]">A demo store showing PayOn at a checkout: priced in your currency, paid with any Solana token, settled to the shop in USDC.</p></div>
    <ul className="space-y-2 text-[15px]"><li><Link className="link-line" href="/shop?for=women">Women</Link></li><li><Link className="link-line" href="/shop?for=men">Men</Link></li><li><Link className="link-line" href="/shop">Everything</Link></li><li><Link className="link-line" href="/cart">Cart</Link></li></ul>
    <ul className="space-y-2 text-[15px]"><li><Link className="link-line" href="/about">About this demo and photo credits</Link></li><li><a className="link-line" href="https://paywithpayon.vercel.app">PayOn</a></li><li><a className="link-line" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Exchange rates by CoinGecko API</a></li></ul>
  </footer>;
}
