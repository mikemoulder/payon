"use client";

import {
  analyticsSchema, anyTokenSalesSchema, createPaymentResultSchema, formatAsset, formatSol, formatUsdc, devnetUsdcMint, merchantSchema, parseUsdc, paymentViewSchema, saleLabel, workspaceSchema,
  type Analytics, type AnyTokenSales, type Workspace,
} from "@devpack/contracts";
import { rampOrderReceive, type RampOrder } from "@pollar/core";
import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { checkoutApi, DemoSignIn, demoStore, SignIn, signOut, useSolanaWallet, useVerifiedSession, WalletProvider } from "./auth";
import { ThemeToggle } from "./theme-toggle";

import { DevnetChip, PollarMark, SolanaMark, TokenIcon } from "./brand";
import { Icon } from "./icons";
type View = "overview" | "payments" | "withdraw" | "sign" | "developers";
type Channel = "counter" | "online" | "sign";
type Row = {
  key: string; label: string; sub: string; channel: Channel; amount: string; asset: "USDC" | "SOL";
  status: string; at: string | null; signature: string | null; paymentId?: string; network?: "mainnet" | "devnet";
};

const channelName: Record<Channel, string> = { counter: "Counter", online: "Online", sign: "Store sign" };
const channelColor: Record<Channel, string> = { counter: "var(--series-counter)", online: "var(--series-online)", sign: "var(--series-sign)" };
const statusName: Record<string, string> = { paid: "Paid", open: "Open", confirming: "Confirming", expired: "Expired", review: "Needs review" };
const explorer = (signature: string, network = "devnet") => `https://explorer.solana.com/tx/${signature}${network === "mainnet" ? "" : "?cluster=devnet"}`;
const localMoney = (minor: string, currency: string) => (Number(minor) / 100).toLocaleString("en", { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: Number(minor) % 100 ? 2 : 0 });
const short = (value: string) => value.length > 12 ? value.slice(0, 4) + "…" + value.slice(-4) : value;
const usdcNumber = (baseUnits: string) => Number(baseUnits) / 1e6;

/** Exported for the chart QA render only; the dashboard uses it through Overview. */
export { DailyChart, ChannelSplit };

export function Dashboard() {
  return <WalletProvider><DashboardGate /></WalletProvider>;
}

function DashboardGate() {
  const session = useVerifiedSession();
  const [workspace, setWorkspace] = useState<Workspace>();
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [sales, setSales] = useState<AnyTokenSales | null>(null);
  const [error, setError] = useState("");
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (!session || busy.current) return;
    busy.current = true;
    try {
      const next = workspaceSchema.parse(await checkoutApi("/api/v1/merchant/activity", session));
      setWorkspace(next);
      setError("");
      if (next.merchant) setAnalytics(analyticsSchema.parse(await checkoutApi("/api/v1/merchant/analytics", session)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The dashboard could not load.");
    } finally { busy.current = false; }
  }, [session]);

  // Fresh on load, on focus and every 15 seconds while the tab is visible.
  useEffect(() => {
    void refresh();
    const tick = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 15_000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(tick); window.removeEventListener("focus", onFocus); };
  }, [refresh]);

  // A sale paid with the PayOn app should show while the customer is still at the till, so these are read every 4 seconds.
  useEffect(() => {
    if (!session) return;
    const signedIn = session;
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (document.visibilityState === "visible") {
        try { const next = anyTokenSalesSchema.parse(await checkoutApi("/api/v1/merchant/sales", signedIn)); if (!stopped) setSales(next); } catch { /* The rest of the dashboard works without them; ask again. */ }
      }
      if (!stopped) timer = setTimeout(poll, 4000);
    }
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [session]);

  if (session === undefined) return <Gate><p role="status" className="hint">Checking your session…</p></Gate>;
  if (!session) return <SignInPage />;
  if (!workspace) return <Gate title="Loading your store">
    {error ? <><p role="alert" className="notice error">{error}</p><button className="button secondary" onClick={() => void refresh()}>Try again</button></>
      : <p role="status" className="hint">Reading payments from your store…</p>}
  </Gate>;
  if (!workspace.merchant) return <Setup session={session} onCreated={refresh} />;
  return <App session={session} workspace={workspace} analytics={analytics} sales={sales} error={error} refresh={refresh} />;
}

/**
 * The sign-in page: the photograph on one half, the form on the other (one column on a phone).
 * Merchants sign in with Pollar; anyone may open the shared demo store instead.
 */
function SignInPage() {
  return <main className="auth">
    <aside className="auth__visual">
      <img src="/img/counter-1280.jpg" srcSet="/img/counter-500.jpg 500w, /img/counter-1280.jpg 1280w" sizes="50vw" width={1280} height={1707}
        alt="A long café bar with bottles on high shelves and people at the counter" />
      <div className="auth__claim">
        <p>Counter, online and agent payments in USDC, each one checked on Solana before it shows as paid.</p>
        <a className="auth__credit" href="https://commons.wikimedia.org/wiki/File:Bar_bij_het_Jaarbeursplein_Urecht.jpg" target="_blank" rel="noreferrer">Photograph: Smiley.toerist, CC BY-SA 4.0</a>
      </div>
    </aside>
    <section className="auth__panel">
      <div className="gate-brand"><Link href="/business" className="wordmark">PayOn</Link><span className="sitebar__end"><DevnetChip /><ThemeToggle /></span></div>
      <div className="auth__form">
        <div style={{ display: "grid", gap: 8 }}><h1>Sign in to PayOn</h1><p className="hint">Your store, its payments and its sign, in one place.</p></div>
        <SignIn />
        {demoStore && <>
          <div className="auth__or" role="separator"><span>or</span></div>
          <DemoSignIn />
        </>}
      </div>
    </section>
  </main>;
}

function Gate({ title, lead, children }: { title?: string; lead?: string; children: React.ReactNode }) {
  return <main className="gate"><section className="panel">
    <div className="gate-brand"><Link href="/business" className="wordmark">PayOn</Link><span className="sitebar__end"><DevnetChip /><ThemeToggle /></span></div>
    {title && <div style={{ display: "grid", gap: 8 }}><h1>{title}</h1>{lead && <p className="hint">{lead}</p>}</div>}
    {children}
  </section></main>;
}

/** "Rex Coffee & Co." -> "rex-coffee-co", matching the server's slug rule. */
function slugFrom(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63);
}

function Setup({ session, onCreated }: { session: Session; onCreated: () => Promise<void> }) {
  const { pollar, address } = useSolanaWallet();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [storeKey, setStoreKey] = useState("");

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !address) return;
    setBusy(true);
    setError("");
    try {
      const result = merchantSchema.extend({ storeKey: z.string() }).parse(await checkoutApi("/api/v1/merchant", session, {
        method: "POST", body: JSON.stringify({ name, slug, wallet: address }),
      }));
      setStoreKey(result.storeKey);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The store could not be created.");
    } finally { setBusy(false); }
  }

  if (storeKey) return <Gate title="Your store is ready" lead="Save the store key now. Your store's server uses it to create checkouts, and PayOn shows it only once.">
    <div className="copy-row"><code>{storeKey}</code><CopyButton value={storeKey} /></div>
    <button className="button primary" onClick={() => void onCreated()}>Open the dashboard</button>
  </Gate>;

  return <Gate title="Create your store" lead={`Signed in as ${session.user.email}. Payments land in your Pollar Solana wallet.`}>
    {!address ? <div className="form-stack">
      <p className="hint">Your Pollar wallet is still loading. Open Pollar to finish signing in.</p>
      <button className="button primary" onClick={pollar.openLoginModal}>Open Pollar</button>
    </div> : <form className="form-stack" onSubmit={create}>
      <label>Store name<input value={name} required maxLength={100} autoComplete="organization" onChange={(event) => {
        setName(event.target.value);
        if (!slugEdited) setSlug(slugFrom(event.target.value));
      }} /></label>
      <label>Store link name
        <input value={slug} required minLength={2} maxLength={63} pattern="[a-z0-9][a-z0-9\-]{1,62}" onChange={(event) => { setSlugEdited(true); setSlug(event.target.value.toLowerCase()); }} />
        <span className="hint">Your store page will be /s/{slug || "your-store"}.</span>
      </label>
      <p className="hint">Settlement wallet <span className="mono">{short(address)}</span></p>
      {error && <p role="alert" className="notice error">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? "Creating…" : "Create store"}</button>
    </form>}
    <button className="button secondary" onClick={() => void signOut(pollar)}>Sign out</button>
  </Gate>;
}

const icons: Record<View, React.ReactNode> = {
  overview: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 16V9m5 7V4m5 12v-6m4 6H2" strokeLinecap="round" /></svg>,
  payments: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M3 8h14M7 12h3" strokeLinecap="round" /></svg>,
  withdraw: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M10 16V5m0 0L6.5 8.5M10 5l3.5 3.5M4 3.5h12" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  sign: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h2v2h-2zM16 16h1v1h-1z" /></svg>,
  developers: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m7 6-4 4 4 4m6-8 4 4-4 4" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};
const viewName: Record<View, string> = { overview: "Overview", payments: "Payments", withdraw: "Withdraw", sign: "Store sign", developers: "Developers" };

function App({ session, workspace, analytics, sales, error, refresh }: {
  session: Session; workspace: Workspace; analytics: Analytics | null; sales: AnyTokenSales | null; error: string; refresh: () => Promise<void>;
}) {
  const { pollar } = useSolanaWallet();
  // "?view=withdraw" opens a view directly; the Android app links to Withdraw this way.
  const [view, setView] = useState<View>(() => {
    const asked = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("view");
    return asked && asked in viewName ? asked as View : "overview";
  });
  const merchant = workspace.merchant!;
  const rows = useMemo<Row[]>(() => {
    const checkouts: Row[] = workspace.activity.map(({ payment, orderReference, createdAt }) => ({
      key: payment.id, label: saleLabel(payment.channel, orderReference),
      sub: "Checkout " + payment.id.slice(0, 8), channel: payment.channel,
      amount: payment.amount, asset: "USDC", status: payment.status, at: createdAt ?? null, signature: payment.signature,
      paymentId: payment.id,
    }));
    const anyToken: Row[] = (sales?.sales ?? []).map((sale) => ({
      key: sale.id, label: sale.orderReference ?? "Online sale", channel: "online", amount: sale.usdc, asset: "USDC", status: sale.status, at: sale.at, signature: sale.signature, network: sale.network,
      sub: localMoney(sale.fiatMinor, sale.currency) + (sale.paidSymbol && sale.paidAmount !== null ? ` · paid with ${sale.paidAmount.toLocaleString("en", { maximumSignificantDigits: 6 })} ${sale.paidSymbol}` : ""),
    }));
    // A practice sale is also a devnet transfer to the wallet, which the deposit scan finds. It is shown once, as the sale.
    const sold = new Set(anyToken.map((row) => row.signature));
    const deposits: Row[] = workspace.deposits.filter((deposit) => !sold.has(deposit.signature)).map((deposit) => ({
      key: deposit.signature + deposit.asset, label: "Store sign payment", sub: deposit.source ? "From " + short(deposit.source) : "Direct to your wallet",
      channel: "sign", amount: deposit.amount, asset: deposit.asset, status: "paid", at: deposit.receivedAt, signature: deposit.signature,
    }));
    return [...checkouts, ...anyToken, ...deposits].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  }, [workspace, sales]);
  const review = rows.filter((row) => row.status === "review").length;

  const nav = (Object.keys(viewName) as View[]).map((id) => <button key={id} type="button" aria-current={view === id ? "page" : undefined} onClick={() => setView(id)}>
    {icons[id]}{viewName[id]}{id === "payments" && review > 0 && <span className="count">{review}</span>}
  </button>);

  return <div className="dash">
    <aside className="dash-side">
      <Link href="/business" className="wordmark">PayOn</Link>
      <div className="store-chip"><strong>{merchant.name}</strong><span><i aria-hidden="true" />Solana devnet · /s/{merchant.slug}</span></div>
      <nav className="dash-nav" aria-label="Dashboard">{nav}</nav>
      <div className="dash-side__foot">
        <div className="dash-side__theme"><span className="hint">Theme</span><ThemeToggle /></div>
        <p className="hint">{session.user.email}</p>
        <button className="button secondary small" onClick={() => void signOut(pollar)}>Sign out</button>
      </div>
    </aside>
    <main className="dash-main">
      {workspace.demo && <p className="notice demo-note">You are in Tollmark, the shared demo store: anyone can open it, so withdrawals are capped at 5 USDC and the store key and wallet links are locked.</p>}
      <nav className="dash-mobilebar" aria-label="Dashboard">{nav}</nav>
      {error && <p role="alert" className="notice error">{error} The figures below are from the last successful refresh.</p>}
      {view === "overview" && <Overview session={session} workspace={workspace} analytics={analytics} sales={sales} rows={rows} review={review} refresh={refresh} openPayments={() => setView("payments")} openWithdraw={() => setView("withdraw")} />}
      {view === "payments" && <Payments rows={rows} session={session} refresh={refresh} />}
      {view === "withdraw" && <WithdrawView workspace={workspace} refresh={refresh} />}
      {view === "sign" && <StoreSign workspace={workspace} />}
      {view === "developers" && <Developers session={session} demo={workspace.demo} />}
    </main>
  </div>;
}

function Head({ title, lead, children }: { title: string; lead: string; children?: React.ReactNode }) {
  return <header className="dash-head"><div><h1>{title}</h1><p>{lead}</p></div>{children}</header>;
}

function Overview({ session, workspace, analytics, sales: anyToken, rows, review, refresh, openPayments, openWithdraw }: {
  session: Session; workspace: Workspace; analytics: Analytics | null; sales: AnyTokenSales | null; rows: Row[]; review: number;
  refresh: () => Promise<void>; openPayments: () => void; openWithdraw: () => void;
}) {
  const sales = analytics ? analytics.counts.paid + analytics.counts.deposits : null;
  return <>
    <Head title="Overview" lead="Verified payments to your store over the last 30 days. Every figure comes from a finalized Solana transaction.">
      <button type="button" className="button primary" onClick={openWithdraw}><Icon name="withdraw" />Withdraw</button>
    </Head>
    {anyToken && anyToken.mainnet.count > 0 && <section className="card" aria-labelledby="any-h">
      <div className="card-head"><h2 id="any-h">Paid with any token</h2><p>Real USDC on Solana mainnet</p></div>
      <p className="with-mark" style={{ fontSize: 32, fontWeight: 600 }}><TokenIcon asset="USDC" size={26} />{formatUsdc(anyToken.mainnet.usdc)} USDC</p>
      <p className="hint">{anyToken.mainnet.count} {anyToken.mainnet.count === 1 ? "sale" : "sales"} received. Customers pay with any token in their wallet through the PayOn app, and you always receive USDC. The figures below are devnet test money.</p>
    </section>}
    <section className="grid-kpi" aria-label="Key figures">
      <Kpi mark={<TokenIcon asset="USDC" size={18} />} label="Available USDC" value={workspace.usdcBalance === null ? "Unavailable" : formatUsdc(workspace.usdcBalance)} unit={workspace.usdcBalance === null ? "" : "USDC"} sub="In your settlement wallet" />
      <Kpi mark={<TokenIcon asset="SOL" size={18} />} label="SOL balance" value={workspace.solBalance === null ? "Unavailable" : formatSol(workspace.solBalance)} unit={workspace.solBalance === null ? "" : "SOL"} sub="Kept as SOL, not converted" />
      <Kpi label="Received in 30 days" value={analytics ? formatUsdc(analytics.usdcReceived) : "…"} unit="USDC" sub={sales === null ? "Loading" : `${sales} ${sales === 1 ? "payment" : "payments"}${analytics && analytics.solReceived !== "0" ? ` · ${formatSol(analytics.solReceived)} SOL` : ""}`} />
      <Kpi label="Needs review" value={String(review)} sub={review ? "Wrong amount or a second payment" : "Nothing waiting for you"} warn={review > 0} />
    </section>
    <div className="grid-2">
      <section className="card" aria-labelledby="daily-h">
        <div className="card-head"><h2 id="daily-h">USDC received per day</h2><p>Last 30 days</p></div>
        {analytics ? <DailyChart analytics={analytics} /> : <div className="chart-empty">Loading figures…</div>}
      </section>
      <section className="card" aria-labelledby="channel-h">
        <div className="card-head"><h2 id="channel-h">By channel</h2><p>USDC, 30 days</p></div>
        {analytics ? <ChannelSplit analytics={analytics} /> : <div className="chart-empty">Loading figures…</div>}
      </section>
    </div>
    <div className="grid-2">
      <section className="card recent" aria-labelledby="recent-h">
        <div className="card-head"><h2 id="recent-h">Recent payments</h2><button className="button secondary small" onClick={openPayments}>See all payments</button></div>
        <Ledger rows={rows.slice(0, 6)} session={session} refresh={refresh} />
      </section>
      <NewCheckout session={session} refresh={refresh} />
    </div>
  </>;
}

function Kpi({ label, value, unit, sub, warn, mark }: { label: string; value: string; unit?: string; sub: string; warn?: boolean; mark?: React.ReactNode }) {
  return <article className={"card kpi" + (warn ? " kpi--warn" : "")}>
    <span className="label">{warn && <svg className="status-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M8 2.5 14 13H2z" /><path d="M8 6.5v3M8 11.2v.1" strokeLinecap="round" /></svg>}{mark}{label}</span>
    <span className="value">{value}{unit && <small>{unit}</small>}</span>
    <span className="sub">{sub}</span>
  </article>;
}

/** Round an axis maximum up to 1, 2 or 5 times a power of ten. */
function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((m) => m * power >= value) ?? 10;
  return step * power;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function DailyChart({ analytics }: { analytics: Analytics }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const values = analytics.days.map((day) => usdcNumber(day.usdc));
  if (values.every((value) => value === 0)) {
    return <div className="chart-empty">No verified USDC yet. Paid checkouts and store sign payments appear here once they are final.</div>;
  }
  const height = 220, left = 44, bottom = 24, top = 8;
  const plotW = width - left, plotH = height - bottom - top;
  const max = niceMax(Math.max(...values));
  const band = plotW / values.length;
  const barW = Math.min(24, Math.max(3, band - 2));
  const y = (value: number) => top + plotH - (value / max) * plotH;
  const fmt = (value: number) => value >= 10_000 ? `${Math.round(value / 1000)}K` : value.toLocaleString("en", { maximumFractionDigits: 2 });
  const day = (index: number) => new Date(analytics.days[index].date + "T00:00:00Z").toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
  return <div className="chart" ref={ref}>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`USDC received per day over 30 days, up to ${fmt(Math.max(...values))} USDC on one day`}>
      <g className="grid">{[0, .5, 1].map((t) => <line key={t} x1={left} x2={width} y1={y(max * t)} y2={y(max * t)} />)}</g>
      {[0, .5, 1].map((t) => <text key={t} className="tick" x={left - 8} y={y(max * t) + 4} textAnchor="end">{fmt(max * t)}</text>)}
      {values.map((value, index) => {
        if (value <= 0) return null;
        const x = left + index * band + (band - barW) / 2, yTop = y(value), h = top + plotH - yTop, r = Math.min(4, h, barW / 2);
        return <path key={index} className={"col" + (hover === index ? " is-hot" : "")} style={{ animationDelay: `${index * 12}ms` }}
          d={`M${x} ${top + plotH}V${yTop + r}Q${x} ${yTop} ${x + r} ${yTop}H${x + barW - r}Q${x + barW} ${yTop} ${x + barW} ${yTop + r}V${top + plotH}Z`} />;
      })}
      {values.map((_, index) => <rect key={index} className="hit" x={left + index * band} y={top} width={band} height={plotH}
        onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} />)}
      {[0, Math.floor(values.length / 2), values.length - 1].map((index) => <text key={index} className="tick" x={left + index * band + band / 2} y={height - 4}
        textAnchor={index === 0 ? "start" : index === values.length - 1 ? "end" : "middle"}>{day(index)}</text>)}
    </svg>
    {hover !== null && <div className="chart-tip" style={{ left: left + hover * band + band / 2, top: y(values[hover]) }}>
      <strong>{formatUsdc(analytics.days[hover].usdc)} USDC</strong>
      <span>{day(hover)} · {analytics.days[hover].sales} {analytics.days[hover].sales === 1 ? "payment" : "payments"}</span>
    </div>}
  </div>;
}

function ChannelSplit({ analytics }: { analytics: Analytics }) {
  const parts = (["counter", "online", "sign"] as Channel[]).map((channel) => ({ channel, value: usdcNumber(analytics.channels[channel]) }));
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return <div style={{ display: "grid", gap: 16 }}>
    {total > 0 ? <div className="segbar" role="img" aria-label={parts.map((part) => `${channelName[part.channel]} ${part.value.toFixed(2)} USDC`).join(", ")}>
      {parts.filter((part) => part.value > 0).map((part, index) => {
        const share = part.value / total;
        return <span key={part.channel} style={{ flexGrow: share, background: channelColor[part.channel], animationDelay: `${index * 80}ms` }}>
          {share >= .16 ? `${Math.round(share * 100)}%` : ""}
        </span>;
      })}
    </div> : <div className="chart-empty" style={{ height: 56, padding: 12 }}>No USDC in the last 30 days</div>}
    <ul className="legend">
      {parts.map((part) => <li key={part.channel}><i style={{ background: channelColor[part.channel] }} aria-hidden="true" />{channelName[part.channel]}<b>{formatUsdc(analytics.channels[part.channel])} USDC</b></li>)}
    </ul>
  </div>;
}

/**
 * "Check again" on a checkout in review: PayOn re-reads the chain and applies the same exact-match
 * rules as checkout. It can clear a review only with a matching final transfer.
 */
function Recheck({ paymentId, session, refresh }: { paymentId: string; session: Session; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  async function check() {
    setBusy(true);
    setMessage(null);
    try {
      const result = paymentViewSchema.parse(await checkoutApi(`/api/v1/merchant/payments/${paymentId}/recheck`, session, { method: "POST" }));
      setMessage(result.status === "paid"
        ? { text: "Verified on-chain. Marked paid.", error: false }
        : { text: "Still needs review. The transfer on-chain does not match this checkout exactly.", error: true });
      await refresh();
    } catch (cause) {
      setMessage({ text: cause instanceof Error ? cause.message : "The payment could not be checked.", error: true });
    } finally {
      setBusy(false);
    }
  }
  return <span className="recheck">
    <button type="button" className="button secondary small" disabled={busy} onClick={() => void check()}>{busy ? "Checking…" : "Check again"}</button>
    {message && <small role="status" className={message.error ? "recheck-note is-warn" : "recheck-note"}>{message.text}</small>}
  </span>;
}

function Ledger({ rows, session, refresh }: { rows: Row[]; session: Session; refresh: () => Promise<void> }) {
  if (!rows.length) return <p className="empty">No payments yet. Create a checkout, or scan your store sign with a devnet wallet.</p>;
  return <div className="table-wrap"><table className="ledger">
    <thead><tr><th>Sale</th><th>Status</th><th>When</th><th className="amount">Amount</th><th><span className="label">Transaction</span></th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.key}>
      <td><span className="sale"><i style={{ background: channelColor[row.channel] }} aria-hidden="true" /><span>{row.label}<small>{channelName[row.channel]}{row.network && (row.network === "mainnet" ? " · Mainnet" : " · Practice")} · {row.sub}</small></span></span></td>
      <td><span className="pill" data-status={row.status}>{statusName[row.status] ?? row.status}</span>
        {row.status === "review" && row.paymentId && <Recheck paymentId={row.paymentId} session={session} refresh={refresh} />}</td>
      <td className="hint" style={{ whiteSpace: "nowrap" }}>{row.at ? new Date(row.at).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Finalized"}</td>
      <td className="amount"><span className="with-mark"><TokenIcon asset={row.asset} size={16} />{formatAsset(row.asset, row.amount)} {row.asset}</span></td>
      <td>{row.signature ? <a className="text-link" href={explorer(row.signature, row.network)} target="_blank" rel="noreferrer"><span className="with-mark"><SolanaMark size={13} />{short(row.signature)} ↗</span></a> : <span className="hint">Not paid</span>}</td>
    </tr>)}</tbody>
  </table></div>;
}

function Payments({ rows, session, refresh }: { rows: Row[]; session: Session; refresh: () => Promise<void> }) {
  const [filter, setFilter] = useState<"all" | Channel | "review">("all");
  const shown = rows.filter((row) => filter === "all" || (filter === "review" ? row.status === "review" : row.channel === filter));
  const filters: [typeof filter, string][] = [["all", "All"], ["counter", "Counter"], ["online", "Online"], ["sign", "Store sign"], ["review", "Needs review"]];
  return <>
    <Head title="Payments" lead="Checkouts and payments to your store sign. Store sign payments show exactly what arrived; they have no order to match." />
    <section className="card" aria-label="Payments">
      <div className="filters" role="group" aria-label="Show">
        {filters.map(([id, name]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{name}</button>)}
      </div>
      <Ledger rows={shown} session={session} refresh={refresh} />
    </section>
  </>;
}

function useQr(value: string, size = 440) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { width: size, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0a0d14", light: "#ffffff" } })
      .then((data) => { if (live) setSrc(data); }).catch(() => undefined);
    return () => { live = false; };
  }, [value, size]);
  return src;
}

function CopyButton({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="button secondary small" onClick={() => {
    void navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1600); });
  }}>{done ? "Copied" : "Copy"}</button>;
}

function StoreSign({ workspace }: { workspace: Workspace }) {
  const merchant = workspace.merchant!;
  const qr = useQr(merchant.recipient);
  const storePage = typeof window === "undefined" ? "/s/" + merchant.slug : `${window.location.origin}/s/${merchant.slug}`;
  return <>
    <Head title="Store sign" lead="Customers scan the sign with any Solana wallet and send USDC or SOL straight to your settlement wallet.">
      <a className="button primary" href={`/print/${merchant.slug}`} target="_blank" rel="noreferrer">Print the sign</a>
    </Head>
    <div className="grid-2">
      <section className="card" aria-labelledby="sign-h">
        <h2 id="sign-h">What customers scan</h2>
        <div className="sign-preview">
          <p className="with-mark"><TokenIcon asset="USDC" size={16} /><TokenIcon asset="SOL" size={16} />Pay with USDC or SOL</p>
          <h3>{merchant.name}</h3>
          {qr ? <img src={qr} alt={`QR code holding ${merchant.name}'s wallet address`} /> : <div style={{ width: 220, height: 220 }} />}
          <p className="mono">{short(merchant.recipient)}</p>
        </div>
      </section>
      <section className="card" aria-labelledby="sign-details-h">
        <h2 id="sign-details-h">Sign details</h2>
        <div className="field">Wallet address<div className="copy-row"><code>{merchant.recipient}</code><CopyButton value={merchant.recipient} /></div></div>
        <div className="field">Store page for customers without a wallet<div className="copy-row"><code>{storePage}</code><CopyButton value={storePage} /></div></div>
        <ol className="steps">
          <li>Print the sign and place it by the till.</li>
          <li>The customer scans it, picks USDC or SOL and types the amount.</li>
          <li>The payment appears under Payments once it is final.</li>
        </ol>
      </section>
    </div>
  </>;
}

function NewCheckout({ session, refresh }: { session: Session; refresh: () => Promise<void> }) {
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef<{ body: string; id: string } | null>(null);
  const qr = useQr(url || "payon", 264);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const body = JSON.stringify({ amount: parseUsdc(amount), orderReference: reference.trim() || undefined });
      if (key.current?.body !== body) key.current = { body, id: crypto.randomUUID() };
      const created = createPaymentResultSchema.parse(await checkoutApi("/api/v1/payments", session, {
        method: "POST", body, headers: { "Idempotency-Key": key.current.id },
      }));
      key.current = null;
      setUrl(created.checkoutUrl);
      setAmount("");
      setReference("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The checkout could not be created.");
    } finally { setBusy(false); }
  }

  return <section className="card" aria-labelledby="new-h">
    <div className="card-head"><h2 id="new-h">New counter checkout</h2><p>Exact amount</p></div>
    <form className="form-stack" onSubmit={create}>
      <label>Amount in USDC<input inputMode="decimal" placeholder="0.00" value={amount} required onChange={(event) => setAmount(event.target.value)} /></label>
      <label>Order reference<input maxLength={100} value={reference} onChange={(event) => setReference(event.target.value)} /></label>
      {error && <p role="alert" className="notice error">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? "Creating…" : "Create checkout"}</button>
    </form>
    {url && <div className="qr-out">
      {qr && <img src={qr} alt="QR code for the new checkout" />}
      <div className="form-stack"><p className="hint">Show this to the customer, or send the link. It stays open for 15 minutes.</p>
        <div className="copy-row"><a className="text-link" href={url} target="_blank" rel="noreferrer">Open checkout ↗</a><CopyButton value={url} /></div></div>
    </div>}
  </section>;
}

const withdrawalState: Record<string, { label: string; pill: string }> = {
  created: { label: "Started", pill: "open" }, awaiting_payment: { label: "Waiting for you", pill: "confirming" },
  processing: { label: "Processing", pill: "confirming" }, settling_onchain: { label: "Settling", pill: "confirming" },
  completed: { label: "Paid out", pill: "paid" }, failed: { label: "Failed", pill: "review" }, refunded: { label: "Refunded", pill: "expired" },
};

/**
 * Bank withdrawals, read from Pollar's sell orders for the signed-in Pollar user. Pollar owns the
 * order and its payout status; PayOn stores none of it. "Paid out" is shown only when Pollar
 * reports the order completed, never when the USDC has merely left the wallet.
 */
function Withdrawals({ settlement }: { settlement: string }) {
  const { pollar, address } = useSolanaWallet();
  const [orders, setOrders] = useState<RampOrder[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ownWallet = address === settlement;

  const load = useCallback(async (after?: string) => {
    setBusy(true);
    setError("");
    try {
      const page = await pollar.getClient().listRampOrders({ limit: 20, ...(after ? { cursor: after } : {}) });
      const sells = page.orders.filter((order) => order.direction === "OFFRAMP") as RampOrder[];
      setOrders((previous) => after && previous ? [...previous, ...sells] : sells);
      setCursor(page.nextCursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pollar did not answer.");
    } finally {
      setBusy(false);
    }
  }, [pollar]);

  useEffect(() => { if (ownWallet) void load(); }, [ownWallet, load]);

  return <section className="card" aria-labelledby="withdrawals-h">
    <div className="card-head">
      <h2 id="withdrawals-h">Bank withdrawals</h2>
      {ownWallet && <button type="button" className="button secondary small" disabled={busy} onClick={() => void load()}>{busy ? "Loading…" : "Refresh"}</button>}
    </div>
    {!ownWallet ? <p className="hint">Sign in with the store's Pollar account to see its withdrawals.</p>
      : error ? <p role="alert" className="notice error">{error}</p>
      : orders === null ? <p className="hint">Loading withdrawals from Pollar…</p>
      : orders.length === 0 ? <p className="empty">No bank withdrawals yet. Start one under New withdrawal above.</p>
      : <div className="table-wrap"><table className="ledger">
        <thead><tr><th>Withdrawal</th><th>Status</th><th>When</th><th className="amount">Sent</th><th className="amount">Payout</th><th><span className="label">Transaction</span></th></tr></thead>
        <tbody>{orders.map((order) => {
          const first = order.legs[0];
          const last = order.legs[order.legs.length - 1];
          const bank = last?.to.kind === "fiat" ? last.to : null;
          const sent = first?.from.kind === "asset" ? `${first.amountInActual ?? first.amountInPlanned} ${first.from.code}` : "—";
          const payout = rampOrderReceive(order);
          const state = withdrawalState[order.state] ?? { label: order.state, pill: "open" };
          const tx = order.legs.find((leg) => leg.onchainTxHash && leg.from.kind === "asset" && leg.from.chain === "SOLANA")?.onchainTxHash;
          return <tr key={order.id}>
            <td><span className="sale"><span>{bank ? `${countryName(bank.country)} · ${railName(bank.rail)}` : "Bank withdrawal"}<small>Order {order.id.slice(0, 8)}</small></span></span></td>
            <td><span className="pill" data-status={state.pill}>{state.label}</span></td>
            <td className="hint" style={{ whiteSpace: "nowrap" }}>{new Date(order.createdAt).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
            <td className="amount">{sent}</td>
            <td className="amount">{payout ? `${payout.estimated ? "≈ " : ""}${payout.amount} ${payout.unit}` : "—"}</td>
            <td>{tx ? <a className="text-link" href={explorer(tx)} target="_blank" rel="noreferrer"><span className="with-mark"><SolanaMark size={13} />{short(tx)} ↗</span></a> : <span className="hint">Not sent</span>}</td>
          </tr>;
        })}</tbody>
      </table></div>}
    {ownWallet && cursor && <div><button type="button" className="button secondary small" disabled={busy} onClick={() => void load(cursor)}>Show older</button></div>}
    {ownWallet && <p className="hint">On Pollar's test environment the bank payout is simulated. Withdrawals to an address are ordinary Solana transfers and are not listed here.</p>}
  </section>;
}

type WithdrawMode = "bank" | "address";
type SolanaRoute = { country: string; currency: string; rail: string; token: string | null };

/**
 * Withdraw from the store's settlement wallet, either to a bank (a Pollar sell order) or to a
 * Solana address (a Pollar send). Pollar runs both flows: bank details, identity checks and
 * signing stay with Pollar and never reach PayOn. The panel only opens them once the signed-in
 * Pollar wallet is this store's settlement wallet, so funds can only leave the wallet the
 * dashboard reports.
 */
function WithdrawView({ workspace, refresh }: { workspace: Workspace; refresh: () => Promise<void> }) {
  return <>
    <Head title="Withdraw" lead="Move money out of your settlement wallet: to your bank through Pollar, or to another Solana address." />
    <Withdraw workspace={workspace} refresh={refresh} />
    <Withdrawals settlement={workspace.merchant!.recipient} />
  </>;
}

function Withdraw({ workspace, refresh }: { workspace: Workspace; refresh: () => Promise<void> }) {
  const { pollar, address } = useSolanaWallet();
  const [mode, setMode] = useState<WithdrawMode>("bank");
  const [routes, setRoutes] = useState<SolanaRoute[] | null>(null);
  const [routeError, setRouteError] = useState("");
  const settlement = workspace.merchant!.recipient;
  const ownWallet = address === settlement;

  useEffect(() => {
    if (!ownWallet) return;
    let live = true;
    pollar.getClient().getRampRoutes("OFFRAMP").then((answer) => {
      if (!live) return;
      setRoutes(answer.routes.filter((route) => route.asset.chain === "SOLANA" && route.asset.code === "USDC")
        .map((route) => ({ country: route.fiat.country, currency: route.fiat.currency, rail: route.fiat.rail, token: route.asset.identifier })));
    }).catch((cause) => { if (live) setRouteError(cause instanceof Error ? cause.message : "Pollar did not answer."); });
    return () => { live = false; };
  }, [pollar, ownWallet]);

  // Pollar's modals have no close callback: refresh the balances when the person comes back.
  useEffect(() => {
    const again = () => void refresh();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [refresh]);

  // Only routes that sell the USDC customers pay in can withdraw this balance.
  const usable = (routes ?? []).filter((route) => route.token === devnetUsdcMint);
  // Pollar's widget opens on "buy" in its default country unless told otherwise; start it on selling
  // USDC on a route that sells the devnet USDC this store holds (the United States when offered).
  const route = usable.find((item) => item.country === "US") ?? usable[0];
  const other = (routes ?? []).filter((route) => route.token !== devnetUsdcMint);
  const usdc = workspace.usdcBalance === null ? "unavailable" : formatUsdc(workspace.usdcBalance) + " USDC";
  const sol = workspace.solBalance === null ? "unavailable" : formatSol(workspace.solBalance) + " SOL";
  return <section className="card withdraw" aria-labelledby="withdraw-h">
    <h2 id="withdraw-h">New withdrawal</h2>
    <p className="hint">Available: {usdc} and {sol} in your settlement wallet <code>{short(settlement)}</code>.</p>
    <div className="filters" role="group" aria-label="Withdraw to">
      <button type="button" aria-pressed={mode === "bank"} onClick={() => setMode("bank")}><span className="with-mark"><Icon name="bank" size={15} />To bank</span></button>
      <button type="button" aria-pressed={mode === "address"} onClick={() => setMode("address")}><span className="with-mark"><Icon name="send" size={15} />To address</span></button>
    </div>
    {workspace.demo && !ownWallet ? <DemoWalletConnect settlement={settlement} />
    : !ownWallet ? <p role="alert" className="notice error">
      {address ? `You are signed in to Pollar with ${short(address)}, which is not this store's settlement wallet. ` : "Your Pollar wallet is not ready. "}
      Sign in with the store's Pollar account to withdraw.
      {address && <button type="button" className="button secondary small" style={{ marginLeft: 10 }} onClick={() => pollar.logout()}>Sign out of this Pollar account</button>}
    </p> : mode === "bank" ? <div className="form-stack">
      <p className="hint">Sell USDC for your local currency, paid to your bank account. Pollar shows the rate, fees and payout before you approve, and asks for an identity check and your bank details the first time.</p>
      {routeError ? <p className="notice error">{routeError}</p>
        : routes === null ? <p className="hint">Finding bank routes…</p>
        : usable.length === 0 ? <p className="notice">No bank route for the USDC your customers pay in is turned on for this app.</p>
        : <p className="hint">Pick one of these countries in the next step: {usable.map((route) => `${countryName(route.country)} (${route.currency}, ${railName(route.rail)})`).join(", ")}.</p>}
      {other.length > 0 && <p className="hint">
        {[...new Set(other.map((route) => countryName(route.country)))].join(", ")} sells a different USDC token, so your balance shows as 0 there.
      </p>}
      <div><button type="button" className="button primary" disabled={!usable.length} onClick={() => pollar.openRampModal({ direction: "sell", asset: "USDC", ...(route ? { country: route.country, fiat: route.currency, rail: route.rail } : {}) })}>Continue to bank withdrawal</button></div>
      <p className="hint">The withdrawal is complete only when Pollar reports the payout, not when the USDC leaves your wallet.</p>
    </div> : <div className="form-stack">
      <p className="hint">{workspace.demo ? "Send USDC from the demo store to any Solana address, up to 5 USDC at a time." : "Send USDC or SOL to another Solana address, such as your own wallet or an exchange deposit address."} Check the address: transfers on Solana cannot be reversed.</p>
      <div><button type="button" className="button primary" onClick={() => pollar.openSendModal()}>Continue to send</button></div>
    </div>}
  </section>;
}

function countryName(code: string) {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; }
}

/**
 * The demo store's wallet signs in to Pollar as an external Solana wallet, its key held by PayOn's
 * server, so a visitor can run Pollar's real withdrawal flows with it (up to the demo's limit).
 */
function DemoWalletConnect({ settlement }: { settlement: string }) {
  const { pollar } = useSolanaWallet();
  const [busy, setBusy] = useState(false);
  return <div className="form-stack">
    <p className="hint">The demo store's wallet <code>{short(settlement)}</code> withdraws through Pollar like any store. Connect it once; PayOn's server signs for it, up to 5 USDC a withdrawal.</p>
    <div><button type="button" className="button primary" disabled={busy} onClick={() => { setBusy(true); pollar.login({ provider: "payon-demo" }); }}>{busy ? "Connecting…" : "Connect the demo wallet to Pollar"}</button></div>
  </div>;
}

function railName(rail: string) {
  return ({ BANK_TRANSFER: "bank transfer", PIX: "PIX", SPEI: "SPEI", PSE: "PSE", ACH: "ACH", BREB: "Bre-B", QR: "QR", CASH: "cash", CARD: "card", HOSTED: "hosted" } as Record<string, string>)[rail] ?? rail;
}

type ProbeResult = { ok: true; value: unknown } | { ok: false; error: string };
type Probe = { offramp: ProbeResult; onramp: ProbeResult; kyc: ProbeResult; cards: ProbeResult; earn: ProbeResult };
type RouteRow = { fiat: { currency: string; rail: string; country: string }; asset: { code: string; chain: string; identifier: string | null } };

async function settle(call: () => Promise<unknown>): Promise<ProbeResult> {
  try {
    return { ok: true, value: await call() };
  } catch (cause) {
    const code = (cause as { code?: unknown })?.code;
    const message = cause instanceof Error ? cause.message : "Request failed.";
    return { ok: false, error: typeof code === "string" && !message.includes(code) ? `${code}: ${message}` : message };
  }
}

function defaultCountry() {
  if (typeof navigator === "undefined") return "US";
  const region = navigator.language.split("-")[1];
  return region && /^[A-Za-z]{2}$/.test(region) ? region.toUpperCase() : "US";
}

/**
 * Read-only check of which Pollar features this app has enabled, asked with the merchant's own
 * Pollar session: ramp routes both ways, identity-check providers for a country, card providers
 * and Earn providers. Nothing is quoted, started or signed.
 */
function PollarFeatures() {
  const { pollar } = useSolanaWallet();
  const [country, setCountry] = useState(defaultCountry);
  const [busy, setBusy] = useState(false);
  const [probe, setProbe] = useState<Probe | null>(null);
  const signedIn = pollar.verified;

  async function run() {
    setBusy(true);
    const client = pollar.getClient();
    const [offramp, onramp, kyc, cards, earn] = await Promise.all([
      settle(() => client.getRampRoutes("OFFRAMP")),
      settle(() => client.getRampRoutes("ONRAMP")),
      settle(() => client.getKycProviders(country)),
      settle(() => client.getCardProviders()),
      settle(() => client.getEarnProviders()),
    ]);
    setProbe({ offramp, onramp, kyc, cards, earn });
    setBusy(false);
  }

  return <section className="card" aria-labelledby="pollar-h">
    <h2 id="pollar-h" className="with-mark"><PollarMark size={22} />Pollar features</h2>
    <p className="hint">Asks Pollar what this app can offer, using your Pollar sign-in. Read-only: nothing is quoted, started or signed.</p>
    <div className="copy-row">
      <label className="probe-country">Country <input value={country} maxLength={2} aria-label="Country code for identity checks"
        onChange={(event) => setCountry(event.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} /></label>
      <button type="button" className="button secondary small" disabled={busy || !signedIn || country.length !== 2} onClick={() => void run()}>
        {busy ? "Checking…" : "Check features"}
      </button>
    </div>
    {!signedIn && <p className="hint">Sign in again with Pollar to run the check.</p>}
    {probe && <div className="probe">
      <ProbeRoutes title="Cash out (bank withdrawal)" result={probe.offramp} />
      <ProbeRoutes title="Cash in (buy with bank or card)" result={probe.onramp} />
      <ProbeList title={`Identity checks in ${country}`} result={probe.kyc} pick={(value) => (value as { providers?: unknown[] })?.providers ?? value} />
      <ProbeList title="Card providers" result={probe.cards} />
      <ProbeList title="Savings (Earn) providers" result={probe.earn} />
    </div>}
  </section>;
}

function ProbeRaw({ value }: { value: unknown }) {
  return <details className="probe-raw"><summary>Raw answer</summary><pre className="code"><code>{JSON.stringify(value, null, 2)}</code></pre></details>;
}

function ProbeRoutes({ title, result }: { title: string; result: ProbeResult }) {
  if (!result.ok) return <div><h3>{title}</h3><p className="notice error">{result.error}</p></div>;
  const routes = ((result.value as { routes?: RouteRow[] })?.routes ?? []);
  const solana = routes.filter((route) => route.asset.chain === "SOLANA");
  return <div>
    <h3>{title}</h3>
    <p className="hint">{routes.length} {routes.length === 1 ? "route" : "routes"}, {solana.length} on Solana.</p>
    {routes.length > 0 && <div className="table-wrap"><table className="doc-table">
      <thead><tr><th>Country</th><th>Currency</th><th>Rail</th><th>Asset</th><th>Chain</th><th>Token address</th></tr></thead>
      <tbody>{routes.map((route, index) => <tr key={index} className={route.asset.chain === "SOLANA" ? "is-solana" : undefined}>
        <td>{route.fiat.country}</td><td>{route.fiat.currency}</td><td>{route.fiat.rail}</td><td>{route.asset.code}</td><td>{route.asset.chain}</td>
        <td className="mono">{route.asset.identifier ? <>{short(route.asset.identifier)}{route.asset.chain === "SOLANA" && route.asset.code === "USDC" &&
          (route.asset.identifier === devnetUsdcMint ? " · PayOn's USDC" : " · not PayOn's USDC")}</> : "—"}</td>
      </tr>)}</tbody>
    </table></div>}
    <ProbeRaw value={result.value} />
  </div>;
}

function ProbeList({ title, result, pick = (value) => value }: { title: string; result: ProbeResult; pick?: (value: unknown) => unknown }) {
  if (!result.ok) return <div><h3>{title}</h3><p className="notice error">{result.error}</p></div>;
  const picked = pick(result.value);
  const items = Array.isArray(picked) ? picked : [];
  const name = (item: unknown) => typeof item === "string" ? item
    : String((item as { name?: unknown; id?: unknown; providerId?: unknown })?.name ?? (item as { id?: unknown })?.id ?? (item as { providerId?: unknown })?.providerId ?? "Unnamed");
  return <div>
    <h3>{title}</h3>
    <p className="hint">{items.length ? items.map(name).join(", ") : "None enabled."}</p>
    <ProbeRaw value={result.value} />
  </div>;
}

function Developers({ session, demo }: { session: Session; demo: boolean }) {
  return <>
    <Head title="Developers" lead="Take payments in an online store with the checkout SDK. Your server holds the store key; the browser only sees the hosted checkout link." />
    <div className="grid-2">
      <section className="card" aria-labelledby="sdk-h">
        <h2 id="sdk-h" className="with-mark"><img className="brand-mark" src="/brand/typescript.svg" width={22} height={22} alt="" />Checkout SDK</h2>
        <pre className="code"><code>
<span className="k">import</span> {"{ MerchantCheckout }"} <span className="k">from</span> <span className="s">&quot;@devpack/checkout-sdk&quot;</span>;{"\n\n"}
<span className="k">const</span> payon = <span className="k">new</span> MerchantCheckout(origin, process.env.STORE_KEY);{"\n"}
<span className="k">const</span> {"{ payment, checkoutUrl }"} = <span className="k">await</span> payon.createPayment({"{"}{"\n"}
{"  "}amount: <span className="s">&quot;12000000&quot;</span>, <span className="c">{"// 12.00 USDC in base units"}</span>{"\n"}
{"  "}orderReference: <span className="s">&quot;shop-1042&quot;</span>,{"\n"}
{"  "}idempotencyKey: <span className="s">&quot;shop-1042:create&quot;</span>,{"\n"}
{"}"});{"\n\n"}
<span className="c">{"// Send the buyer to checkoutUrl. Ship once this reads \"paid\"."}</span>{"\n"}
<span className="k">const</span> status = <span className="k">await</span> payon.getPayment(payment.id);
        </code></pre>
        <ol className="steps">
          <li>Create the checkout on your server with the order reference.</li>
          <li>Redirect the buyer to the hosted checkout. They pay from any Solana wallet or with Pollar.</li>
          <li>Read the status from your server and fulfil the order once it is paid.</li>
        </ol>
      </section>
      <section className="card" aria-labelledby="keys-h">
        <h2 id="keys-h">Store key</h2>
        <p className="hint">The key was shown once when the store was created. Keep it on your server only; it can create checkouts for this store.</p>
        {demo ? <p className="hint">The demo store's key runs the Tollmark demo shop, so it cannot be replaced here.</p> : <StoreKey session={session} />}
        <h2 style={{ marginTop: 8 }} className="with-mark"><img className="brand-mark brand-ink" src="/brand/mcp.svg" width={20} height={22} alt="" />AI agents</h2>
        <p className="hint">Agents that sell a service connect to the MCP server at <code>/mcp</code> with this key. They create a checkout for each job and deliver once PayOn reports it paid. Prices come from the services set for your store.</p>
        <a className="text-link" href="/docs">Read the docs</a>
      </section>
    </div>
    <PollarFeatures />
  </>;
}

/** Replaces the store key. The old key stops working at once, so it is a two-step action. */
function StoreKey({ session }: { session: Session }) {
  const [step, setStep] = useState<"idle" | "confirm" | "busy">("idle");
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  async function replace() {
    setStep("busy");
    setError("");
    try {
      setKey(z.object({ storeKey: z.string() }).parse(await checkoutApi("/api/v1/merchant/store-key", session, { method: "POST" })).storeKey);
      setStep("idle");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The key could not be replaced.");
      setStep("idle");
    }
  }
  if (key) return <div className="form-stack">
    <p className="hint">Your new key. Save it now: PayOn shows it only once. The old key no longer works.</p>
    <div className="copy-row"><code>{key}</code><CopyButton value={key} /></div>
  </div>;
  return <div className="form-stack">
    {step === "confirm" ? <>
      <p className="hint">Servers and agents using the current key will stop working until you give them the new one.</p>
      <div className="copy-row">
        <button className="button primary small" onClick={() => void replace()}>Replace key</button>
        <button className="button secondary small" onClick={() => setStep("idle")}>Cancel</button>
      </div>
    </> : <button className="button secondary small" disabled={step === "busy"} onClick={() => setStep("confirm")}>{step === "busy" ? "Replacing…" : "Replace store key"}</button>}
    {error && <p role="alert" className="notice error">{error}</p>}
  </div>;
}
