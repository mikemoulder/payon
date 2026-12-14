"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { clearCart } from "@/lib/cart";

type State = { status: "open" | "confirming" | "paid" | "expired"; signature: string | null };
type Props = { link: string; qr: string; payUrl: string; android: boolean; expiresAt: number; renewAt: number; practice: boolean; total: string; usdc: string; first: State };
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export function Checkout({ link, qr, payUrl, android, expiresAt, renewAt, practice, total, usdc, first }: Props) {
  const router = useRouter();
  const [state, setState] = useState(first), [now, setNow] = useState<number | null>(null);
  const [renewing, setRenewing] = useState(false), [error, setError] = useState<string | null>(null);
  const { status, signature } = state, done = status === "paid" || status === "confirming";

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (status === "paid") { clearCart(); return; }
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try { const r = await fetch("/api/orders/" + link, { cache: "no-store" }); if (r.ok && !stopped) setState(await r.json() as State); } catch { /* Offline: keep the last answer and ask again. */ }
      if (!stopped && Date.now() < renewAt + 30_000) timer = setTimeout(poll, status === "confirming" ? 1500 : 2500);
    }
    // Coming back from the PayOn app should show the result at once.
    const onShow = () => { if (document.visibilityState === "visible") { clearTimeout(timer); void poll(); } };
    timer = setTimeout(poll, 1500);
    document.addEventListener("visibilitychange", onShow);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onShow); };
  }, [link, status, renewAt]);

  async function renew() {
    setRenewing(true); setError(null);
    try {
      const data = await (await fetch("/api/orders/" + link, { method: "POST" })).json() as { order?: string; error?: string };
      if (data.order) return router.replace("/orders/" + data.order);
      setError(data.error ?? "Try again in a moment.");
    } catch { setError("Check your connection and try again."); }
    setRenewing(false);
  }

  if (done) return <section className="flex flex-col items-start bg-[var(--color-ink)] p-7 text-[var(--color-ink-fg)]" aria-live="polite">
    <span className="grid size-14 place-items-center bg-[var(--color-ink-fg)] text-[var(--color-ink)]"><Check className="size-8" strokeWidth={3} aria-hidden /></span>
    <h1 className="display mt-8 text-[clamp(34px,5vw,56px)]">{status === "paid" ? "Paid" : "Payment received"}</h1>
    <p className="mt-4 text-[17px]">{status === "paid" ? `Tollmark received exactly ${usdc} USDC for your ${total} order.` : "Solana is finalizing it. This takes a few seconds."}</p>
    {signature && <a className="mt-4 underline underline-offset-4" target="_blank" rel="noreferrer" href={`https://explorer.solana.com/tx/${signature}${practice ? "?cluster=devnet" : ""}`}>See it on Solana</a>}
    <Link href="/shop" className="btn btn-invert mt-8">Keep shopping</Link>
  </section>;

  if (status === "expired") {
    const wait = now === null ? renewAt - expiresAt : Math.max(0, renewAt - now);
    return <section className="bg-[var(--color-surface)] p-7" aria-live="polite"><h1 className="text-[26px] font-semibold">This price ran out</h1>
      <p className="mt-3">{wait ? `Rates are held for 15 minutes. If you already approved the payment, leave this page open and it will show here. Otherwise you can get a new price in ${clock(wait)}.` : "Nothing was paid. Get a new price to finish your order."}</p>
      <button type="button" className="btn mt-6" disabled={wait > 0 || renewing} onClick={renew}>Get a new price</button>{error && <p role="alert" className="mt-3 text-[var(--color-danger)]">{error}</p>}</section>;
  }

  const button = <a className={"btn min-h-14 w-full " + (android ? "" : "btn-soft")} href={payUrl}>{android ? "Open PayOn to pay" : "Open the bill in this browser"}</a>;
  return <section className="bg-[var(--color-surface)] p-6 sm:p-7">
    {practice && <p className="mb-4 inline-block bg-[var(--color-ink)] px-3 py-1 text-[13px] text-[var(--color-ink-fg)]">Practice order: free test USDC</p>}
    <h1 className="text-[15px]">Pay Tollmark</h1><p className="text-[clamp(38px,6vw,56px)] font-semibold leading-none tracking-[-0.03em] tabular-nums">{total}</p>
    {android && <div className="mt-6">{button}<p className="mt-5 text-[15px] text-[var(--color-muted)]">Or scan this with PayOn on another phone:</p></div>}
    <div className="qr mx-auto mt-5 max-w-[320px] bg-white p-3" role="img" aria-label="QR code to pay this order" dangerouslySetInnerHTML={{ __html: qr }} />
    {!android && <p className="mt-5 text-center text-[17px]">Scan with the PayOn app. Pay with any token you hold.</p>}
    <p className="mt-2 text-center text-[15px] text-[var(--color-muted)] tabular-nums">{now === null ? "Waiting for payment" : `Waiting for payment, ${clock(Math.max(0, expiresAt - now))} left`}</p>
    {!android && <div className="mt-5">{button}</div>}
  </section>;
}
