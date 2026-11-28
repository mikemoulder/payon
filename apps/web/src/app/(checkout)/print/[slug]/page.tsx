import QRCode from "qrcode";
import { PrintButton } from "@/components/print-button";
import { env, publicStore } from "@/server/checkout";
export const dynamic = "force-dynamic";

const initials = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase() || "P";
};

/** The PayOn "P", drawn on a 24-unit grid (the same mark as the favicon and the app icon). */
const mark = (color: string) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18V6h5.2a3.8 3.8 0 0 1 0 7.6H9.6" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/**
 * The store's printable counter sign, an A4 poster. The big QR holds only the store's wallet
 * address, so any Solana wallet's scanner reads it and the customer picks USDC or SOL and the
 * amount. The small QR opens the hosted payment page for customers without a wallet app, who pay
 * by email through Pollar. The preview on screen is the printed page, scaled.
 */
export default async function PrintStoreSign({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ label?: string; message?: string; style?: string }>;
}) {
  try {
    const { name, slug, recipient } = await publicStore((await params).slug);
    const fields = await searchParams;
    const label = typeof fields.label === "string" ? fields.label.trim().slice(0, 60) : "";
    const message = typeof fields.message === "string" ? fields.message.trim().slice(0, 140) : "";
    const dark = fields.style === "dark";
    const page = new URL("/s/" + slug, env("APP_ORIGIN"));
    // High error correction leaves room for the mark in the middle of the wallet QR.
    const walletQr = await QRCode.toDataURL(recipient, { width: 720, margin: 1, errorCorrectionLevel: "H", color: { dark: "#0B0B0C", light: "#FFFFFF" } });
    const pageQr = await QRCode.toDataURL(page.href, { width: 360, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0B0B0C", light: "#FFFFFF" } });
    const heading = label || name;

    return <main className="poster-shell">
      <div className="poster-stage">
        <article className={"poster" + (dark ? " poster--dark" : "")} aria-label={"Payment sign for " + heading}>
          <header className="poster__top">
            <span className="poster__store"><span className="poster__avatar">{initials(name)}</span>{name}</span>
            <span className="poster__chip">Solana devnet · test funds</span>
          </header>

          <section className="poster__hero">
            <p className="poster__kicker">{heading === name ? "Pay here" : name}</p>
            <h1>{heading}</h1>
            <p className="poster__lede">{message || "Scan with any Solana wallet and send USDC or SOL."}</p>
          </section>

          <figure className="poster__qr">
            <span className="poster__corner poster__corner--tl" /><span className="poster__corner poster__corner--tr" />
            <span className="poster__corner poster__corner--bl" /><span className="poster__corner poster__corner--br" />
            <img src={walletQr} alt="QR code with this store’s Solana wallet address" />
            <span className="poster__qrmark">{mark("#FFFFFF")}</span>
          </figure>

          <p className="poster__accepts">
            <span><img src="/brand/token-usdc.svg" alt="" />USDC</span>
            <span><img src="/brand/token-sol.svg" alt="" />SOL</span>
            <span><img src="/brand/network-solana.svg" alt="" />on Solana</span>
          </p>

          <ol className="poster__steps">
            <li><b>1</b><span>Open your wallet</span><span className="poster__wallets"><img src="/brand/wallet-phantom.svg" alt="Phantom" /><img src="/brand/wallet-solflare.svg" alt="Solflare" /><img src="/brand/wallet-backpack.svg" alt="Backpack" /></span></li>
            <li><b>2</b><span>Scan the code above</span><small>With the wallet’s main scanner</small></li>
            <li><b>3</b><span>Enter the amount</span><small>Confirm in your wallet</small></li>
          </ol>

          <section className="poster__alt">
            <img src={pageQr} alt={"QR code for " + page.host + page.pathname} />
            <div>
              <p className="poster__alt-title">No wallet app?</p>
              <p>Scan this code to pay with just your email. Pollar sets up a wallet for you in seconds.</p>
              <p className="poster__url">{page.host + page.pathname}</p>
            </div>
          </section>

          <footer className="poster__foot">
            <span className="poster__address">{recipient}</span>
            <span className="poster__powered"><span className="poster__pmark">{mark(dark ? "#0B0B0C" : "#FFFFFF")}</span>Powered by PayOn</span>
          </footer>
        </article>
      </div>

      <aside className="poster-controls">
        <h2>Customize your sign</h2>
        <p className="hint">The preview is the printed page. Print it on A4 or US Letter; it fits both.</p>
        <form className="form-stack" method="get">
          <label>Heading<input name="label" maxLength={60} defaultValue={label} placeholder={name} /></label>
          <label>Instructions<input name="message" maxLength={140} defaultValue={message} placeholder="Scan with any Solana wallet and send USDC or SOL." /></label>
          <fieldset className="poster-style">
            <legend>Style</legend>
            <label><input type="radio" name="style" value="light" defaultChecked={!dark} />Light</label>
            <label><input type="radio" name="style" value="dark" defaultChecked={dark} />Black</label>
          </fieldset>
          <button className="button secondary">Update preview</button>
        </form>
        <PrintButton />
      </aside>
    </main>;
  } catch {
    return <main className="shell checkout-shell"><section className="checkout-card"><h1>Sign unavailable</h1><p>Check your merchant payment link.</p></section></main>;
  }
}
