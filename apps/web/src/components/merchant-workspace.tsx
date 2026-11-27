"use client";

import {
  createPaymentResultSchema, formatAsset, formatSol, formatUsdc, merchantSchema, parseUsdc, workspaceSchema,
  type Activity, type Deposit, type Workspace,
} from "@devpack/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { checkoutApi, SignIn, signOut, useSolanaWallet, useVerifiedSession, WalletProvider } from "./auth";

/** "Rex Coffee & Co." -> "rex-coffee-co", matching the server's slug rule. */
function slugFrom(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63);
}

export function MerchantWorkspace() {
  return <WalletProvider><WorkspaceContent /></WalletProvider>;
}

function WorkspaceContent() {
  const session = useVerifiedSession();
  const { pollar, address } = useSolanaWallet();
  const [workspace, setWorkspace] = useState<Workspace>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [storeKey, setStoreKey] = useState("");
  const requestKey = useRef<{ body: string; id: string } | null>(null);
  const [storeName, setStoreName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const refresh = useCallback(async () => {
    if (!session) return;
    try { setWorkspace(workspaceSchema.parse(await checkoutApi("/api/v1/merchant/activity", session))); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load merchant activity."); }
  }, [session]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !workspace || busy) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (workspace.merchant) {
        const amount = parseUsdc(String(fields.get("amount") ?? ""));
        const orderReference = String(fields.get("reference") ?? "").trim() || undefined;
        const body = JSON.stringify({ amount, orderReference });
        if (requestKey.current?.body !== body) requestKey.current = { body, id: crypto.randomUUID() };
        const created = createPaymentResultSchema.parse(await checkoutApi("/api/v1/payments", session, {
          method: "POST", body, headers: { "Idempotency-Key": requestKey.current.id },
        }));
        requestKey.current = null;
        setUrl(created.checkoutUrl);
      } else {
        const result = merchantSchema.extend({ storeKey: z.string() }).parse(await checkoutApi("/api/v1/merchant", session, {
          method: "POST", body: JSON.stringify({ name: fields.get("name"), slug: fields.get("slug"), wallet: address }),
        }));
        setStoreKey(result.storeKey);
      }
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save.");
    } finally { setBusy(false); }
  }

  if (session === undefined) return <p role="status">Checking your session…</p>;
  if (!session) return <section className="panel"><h2>Sign in as a merchant</h2><SignIn /></section>;
  if (!workspace) return <section className="panel">
    {error ? <><p role="alert" className="notice error">{error}</p><button className="button secondary" onClick={() => { setError(""); void refresh(); }}>Try again</button></> : <p role="status">Loading merchant workspace…</p>}
  </section>;
  return <>
    <section className="panel">
      <h2>{workspace.merchant ? "Create a counter checkout" : "Set up your store"}</h2>
      {workspace.merchant ? <form className="form-stack" onSubmit={save}>
        <label>Amount in USDC <input name="amount" inputMode="decimal" placeholder="0.00" required /></label>
        <label>Order reference <input name="reference" maxLength={100} /></label>
        <button className="button primary" disabled={busy}>{busy ? "Creating…" : "Create checkout link"}</button>
      </form> : !address ? <div className="form-stack">
        <p className="hint">Connect a Pollar Solana wallet using {session.user.email}.</p>
        <button className="button primary" onClick={pollar.openLoginModal}>Continue with Pollar</button>
      </div> : <form className="form-stack" onSubmit={save}>
        <label>Store name <input name="name" required maxLength={100} value={storeName} onChange={(event) => {
          setStoreName(event.target.value);
          if (!slugEdited) setSlug(slugFrom(event.target.value));
        }} /></label>
        <label>Store link name
          {/* Escaped hyphen: browsers compile pattern with the v flag, where a bare "-" in a class is invalid. */}
          <input name="slug" required minLength={2} maxLength={63} pattern="[a-z0-9][a-z0-9\-]{1,62}" value={slug}
            onChange={(event) => { setSlugEdited(true); setSlug(event.target.value.toLowerCase()); }} />
          <span className="hint">Your store page will be /s/{slug || "your-store"}. Lowercase letters, numbers and hyphens.</span>
        </label>
        <button className="button primary" disabled={busy}>{busy ? "Creating…" : "Create merchant account"}</button>
      </form>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {url && <a href={url} className="text-link checkout-link" target="_blank" rel="noreferrer">Open customer checkout ↗</a>}
      {storeKey && <div className="notice checkout-link">Save this server-only store key. It is shown once.<br /><code>{storeKey}</code></div>}
      <button className="button secondary" type="button" onClick={() => void signOut(pollar)}>Sign out</button>
    </section>
    {workspace.merchant && <section className="panel">
      <h2>Balances</h2>
      <div className="receipt"><span>USDC</span><strong>{workspace.usdcBalance === null ? "Unavailable" : formatUsdc(workspace.usdcBalance)}</strong></div>
      <div className="receipt"><span>SOL</span><strong>{workspace.solBalance === null ? "Unavailable" : formatSol(workspace.solBalance)}</strong></div>
      <a className="text-link" href={"/print/" + workspace.merchant.slug} target="_blank" rel="noreferrer">Print store sign ↗</a>
    </section>}
    {workspace.merchant && <section className="panel">
      <h2>Paid to your wallet</h2>
      <p className="hint">USDC and SOL sent straight to your address, for example from the store sign.</p>
      <DepositList items={workspace.deposits} />
    </section>}
    {workspace.merchant && <section className="panel">
      <h2>Recent activity</h2>
      <ReceiptList items={workspace.activity} />
      <button className="button secondary" onClick={() => void refresh()}>Refresh activity</button>
    </section>}
  </>;
}

function DepositList({ items }: { items: Deposit[] }) {
  if (!items.length) return <p className="hint">Payments to your store sign will appear here once they are finalized.</p>;
  return <div>{items.map((deposit) => <article className="receipt" key={deposit.signature + deposit.asset}>
    <div><strong>Store sign payment</strong>
      <p className="deposit-meta">{deposit.receivedAt ? new Date(deposit.receivedAt).toLocaleString() : "Finalized"}
        {deposit.source ? " · from " + deposit.source.slice(0, 4) + "…" + deposit.source.slice(-4) : ""} · <a className="text-link" target="_blank" rel="noreferrer"
          href={"https://explorer.solana.com/tx/" + deposit.signature + "?cluster=devnet"}>View transaction ↗</a></p>
    </div><strong>{formatAsset(deposit.asset, deposit.amount)} {deposit.asset}</strong>
  </article>)}</div>;
}

function ReceiptList({ items }: { items: Activity }) {
  if (!items.length) return <p className="hint">Your first checkout will appear here.</p>;
  return <div>{items.map(({ payment, orderReference }) => <article className="receipt" key={payment.id}>
    <div><strong>{orderReference || (payment.channel === "counter" ? "Counter sale" : "Online order")}</strong>
      <p>{payment.status === "paid" ? "Paid" : payment.status === "confirming" ? "Awaiting finality" : payment.status === "review" ? "Needs review" : payment.status === "expired" ? "Expired" : "Open"}</p>
    </div><strong>{formatUsdc(payment.amount)} USDC</strong>
  </article>)}</div>;
}
