import Link from "next/link";

export default function Home() {
  return <main className="shell intro">
    <section>
      <p className="overline">Merchant payments</p>
      <h1>One place for<br />every sale.</h1>
      <p className="lede">Take USDC at the counter and online. Follow each payment from checkout to verified receipt.</p>
      <div className="actions">
        <Link className="button primary" href="/merchant">Open merchant workspace</Link>
        <Link className="text-link" href="/preview">Preview checkout <span aria-hidden="true">↗</span></Link>
      </div>
    </section>
    <aside className="intro-aside">
      <div><span className="channel-icon">↙</span><div><strong>Counter sales</strong><p>Create an amount-specific checkout to share with a customer.</p></div></div>
      <div><span className="channel-icon">↗</span><div><strong>Online orders</strong><p>Use the same checkout and read the verified result from your store.</p></div></div>
    </aside>
  </main>;
}
