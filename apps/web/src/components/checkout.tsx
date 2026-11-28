"use client";

import {
  formatUsdc, paymentAttemptSchema, paymentViewSchema, solanaPayRequestSchema, type PaymentView, type SolanaPayRequest,
} from "@devpack/contracts";
import type { Session } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { checkoutApi, SignIn, useSolanaWallet, useVerifiedSession, WalletProvider } from "./auth";

import { PollarMark, SolanaMark, TokenIcon, WalletMarks } from "./brand";
import { Icon } from "./icons";
export function Checkout({ payment, token }: { payment: PaymentView; token: string }) {
  if (payment.status === "paid" || payment.status === "expired" || payment.status === "review") {
    return <CheckoutSummary payment={payment} />;
  }
  return <LiveCheckout initial={payment} token={token} />;
}

export function CheckoutSummary({ payment, children }: { payment: PaymentView; children?: React.ReactNode }) {
  const status = { open: "Awaiting payment", confirming: "Awaiting finality", paid: "Paid", expired: "Expired", review: "Needs review" }[payment.status];
  return <section className="checkout-card">
    <div className="checkout-heading">
      <span className="channel-icon">{payment.channel === "counter" ? "↙" : "↗"}</span>
      <div><p className="overline">{payment.channel === "counter" ? "Counter sale" : "Online order"}</p><h1>{payment.merchantName}</h1></div>
    </div>
    <div className="checkout-total">
      <span>Total</span><div><strong>{formatUsdc(payment.amount)}</strong> <span className="total-unit"><TokenIcon asset="USDC" size={22} />USDC</span></div>
    </div>
    <div className="status-row"><span>Payment</span><strong data-status={payment.status}>{status}</strong></div>
    {children}
    {payment.signature && <a className="text-link" target="_blank" rel="noreferrer" href={`https://explorer.solana.com/tx/${payment.signature}?cluster=devnet`}><span className="with-mark"><SolanaMark size={14} />View Solana transaction ↗</span></a>}
  </section>;
}

type Method = "detect" | "choose" | "pollar" | "wallet";

async function publicApi(path: string, payload: unknown): Promise<{ ok: boolean; status: number; data: unknown }> {
  const response = await fetch(path, {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  return { ok: response.ok, status: response.status, data: await response.json().catch(() => ({})) };
}

function errorText(data: unknown, fallback: string) {
  return data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : fallback;
}

function LiveCheckout({ initial, token }: { initial: PaymentView; token: string }) {
  const [payment, setPayment] = useState(initial);
  // An open checkout lets the buyer choose. A checkout already in progress resumes the
  // method its attempt was reserved with: Solana Pay if a reference exists, otherwise Pollar.
  const [method, setMethod] = useState<Method>(initial.status === "confirming" ? "detect" : "choose");
  const [request, setRequest] = useState<SolanaPayRequest | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const openWallet = useCallback(async (resuming: boolean) => {
    setBusy(true);
    setNotice("");
    try {
      const result = await publicApi(`/api/v1/payments/${payment.id}/solana-pay`, { token });
      if (result.ok) {
        setRequest(solanaPayRequestSchema.parse(result.data));
        setPayment((current) => current.status === "open" ? { ...current, status: "confirming" } : current);
        setMethod("wallet");
      } else if (resuming && result.status === 409) {
        setMethod("pollar");
      } else {
        setNotice(errorText(result.data, "The wallet payment could not be prepared."));
        if (resuming) setMethod("pollar");
      }
    } catch {
      setNotice("The wallet payment could not be prepared. Try again.");
      if (resuming) setMethod("pollar");
    } finally { setBusy(false); }
  }, [payment.id, token]);

  useEffect(() => { if (method === "detect") void openWallet(true); }, [method, openWallet]);

  return <CheckoutSummary payment={payment}>
    {notice && <p className="notice" role="status">{notice}</p>}
    {payment.status !== "open" && payment.status !== "confirming" ? null :
      method === "detect" ? <p role="status">Checking this payment…</p> :
      method === "choose" ? <div className="method-list">
        <button className="method-option has-mark" onClick={() => setMethod("pollar")}>
          <span className="method-icon"><PollarMark size={26} /></span>
          <strong>Pay with Pollar</strong><span>Sign in with your email. No wallet app needed.</span>
        </button>
        <button className="method-option has-mark" disabled={busy} onClick={() => void openWallet(false)}>
          <span className="method-icon"><SolanaMark size={22} /></span>
          <strong>{busy ? "Preparing wallet payment…" : "Pay with any Solana wallet"}</strong>
          <span className="with-mark"><WalletMarks size={18} /> Phantom, Solflare, Backpack or any Solana Pay wallet.</span>
        </button>
      </div> :
      method === "wallet" && request ? <WalletPayment payment={payment} request={request} token={token} onUpdate={setPayment} /> :
      method === "pollar" ? <WalletProvider>
        <PollarPayment payment={payment} token={token} onUpdate={setPayment}
          onBack={payment.status === "open" ? () => setMethod("choose") : undefined} />
      </WalletProvider> : null}
  </CheckoutSummary>;
}

function WalletPayment({ payment, request, token, onUpdate }: {
  payment: PaymentView; request: SolanaPayRequest; token: string; onUpdate: (payment: PaymentView) => void;
}) {
  const [qr, setQr] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(request.url, { width: 320, margin: 2, errorCorrectionLevel: "M" })
      .then((data) => { if (live) setQr(data); })
      .catch(() => { if (live) setNotice("The QR code could not be drawn. Use the wallet button instead."); });
    return () => { live = false; };
  }, [request.url]);

  // The server finds the transfer by its reference key, so the page only has to ask.
  // Poll every 4 seconds for three minutes, then every 10 seconds.
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    async function poll() {
      try {
        const result = await publicApi(`/api/v1/payments/${payment.id}/solana-pay/verify`, { token });
        if (!live) return;
        if (result.ok) {
          const next = paymentViewSchema.parse(result.data);
          onUpdate(next);
          if (next.status === "paid" || next.status === "review") return;
          setNotice("");
        } else if (result.status !== 404) {
          setNotice(errorText(result.data, "Payment status is temporarily unavailable. Still checking."));
        }
      } catch { if (live) setNotice("Payment status is temporarily unavailable. Still checking."); }
      if (live) timer = setTimeout(poll, Date.now() - started < 180_000 ? 4_000 : 10_000);
    }
    timer = setTimeout(poll, 4_000);
    return () => { live = false; clearTimeout(timer); };
  }, [payment.id, token, onUpdate]);

  return <div className="form-stack wallet-pay">
    <p className="hint">Scan this with your wallet's main scanner (the scan icon on Phantom's or Solflare's home screen), not the Send screen, which reads only plain addresses. Switch the wallet to devnet first; it fills in {formatUsdc(request.amount)} USDC for you.</p>
    <div className="qr-frame">
      {qr ? <img src={qr} width={240} height={240} alt="Solana Pay QR code for this checkout" /> : <span className="hint">Drawing QR code…</span>}
    </div>
    <a className="button primary" href={request.url}><WalletMarks size={20} /> Open in wallet</a>
    {notice && <p className="notice" role="status">{notice}</p>}
    <p className="hint" role="status">Waiting for a finalized transfer. This page updates on its own.</p>
  </div>;
}

function PollarPayment({ payment, token, onUpdate, onBack }: {
  payment: PaymentView; token: string; onUpdate: (payment: PaymentView) => void; onBack?: () => void;
}) {
  const { pollar, address } = useSolanaWallet();
  const session = useVerifiedSession();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const signature = useRef<string | undefined>(undefined);

  async function complete(send: boolean) {
    if (!session || (send && !address) || locked.current) return;
    locked.current = true;
    setBusy(true);
    setNotice("");
    const key = "checkout-signature:" + payment.id;
    try {
      if (send) {
        const attempt = paymentAttemptSchema.parse(await checkoutApi(`/api/v1/payments/${payment.id}/attempts`, session, {
          method: "POST", body: JSON.stringify({ token, wallet: address }),
        }));
        onUpdate({ ...payment, status: "confirming" });
        const outcome = await pollar.getClient().sendPayment({
          chain: "SOLANA", destination: attempt.recipient, mint: attempt.mint, amount: attempt.amount,
        });
        if (outcome.status === "pending" || outcome.status === "success") {
          signature.current = outcome.hash;
          try { sessionStorage.setItem(key, outcome.hash); } catch { /* The backend can also recover the submitted transfer. */ }
        } else {
          setNotice("Check payment status before trying again. The checkout will recover a matching finalized transfer.");
          return;
        }
      } else if (!signature.current) {
        try { signature.current = sessionStorage.getItem(key) ?? undefined; } catch { /* Recovery can scan the wallet. */ }
      }
      const after = paymentViewSchema.parse(await checkoutApi(`/api/v1/payments/${payment.id}/verify`, session, {
        method: "POST", body: JSON.stringify({ token, signature: signature.current }),
      }));
      onUpdate(after);
      if (after.status === "confirming") setNotice("Waiting for a finalized Solana transfer. Check again in a moment.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The payment could not be checked.");
      if (send) {
        try {
          const response = await fetch(`/api/v1/payments/${payment.id}?t=${encodeURIComponent(token)}`, { cache: "no-store" });
          if (response.ok) onUpdate(paymentViewSchema.parse(await response.json()));
        } catch { /* Leave a held attempt in the confirming state. */ }
      }
    } finally { locked.current = false; setBusy(false); }
  }

  return <div className="form-stack">
    {notice && <p className="notice" role="status">{notice}</p>}
    {session === undefined ? <p role="status">Checking your session…</p> :
      !session ? <SignIn audience="buyer" /> :
      payment.status === "confirming" ? <button className="button primary" disabled={busy} onClick={() => void complete(false)}>Check payment status</button> :
      !address ? <div className="form-stack">
        <p className="hint">Use {session.user.email} in Pollar to connect or create your Solana wallet.</p>
        <button className="button primary" onClick={pollar.openLoginModal}>{pollar.isAuthenticated ? "Open Pollar wallet" : "Continue with Pollar"}</button>
      </div> :
      <BuyerWallet address={address} amount={payment.amount} session={session} pollar={pollar}>
        <button className="button primary" disabled={busy} onClick={() => void complete(true)}>{busy ? "Checking payment…" : `Pay ${formatUsdc(payment.amount)} USDC`}</button>
      </BuyerWallet>}
    {onBack && <button className="button secondary" type="button" onClick={onBack}>Choose another way to pay</button>}
    {session && <a className="text-link" href="/wallet" target="_blank" rel="noreferrer">Manage your Pollar wallet ↗</a>}
  </div>;
}

/**
 * The buyer's Pollar wallet at checkout: Pollar created it at sign-in, empty. It shows the address and
 * the USDC balance; the Pay button only once the balance covers the order, and otherwise the ways to
 * add USDC: buy it through Pollar, receive it from another wallet, or (devnet) Circle's faucet.
 */
function BuyerWallet({ address, amount, session, pollar, children }: {
  address: string; amount: string; session: Session; pollar: ReturnType<typeof useSolanaWallet>["pollar"]; children: React.ReactNode;
}) {
  const [usdc, setUsdc] = useState<string | null | undefined>(undefined);
  const [checking, setChecking] = useState(false);
  const read = useCallback(async () => {
    setChecking(true);
    try {
      const data = await checkoutApi(`/api/v1/wallet/usdc?address=${encodeURIComponent(address)}`, session) as { usdc: string | null };
      setUsdc(data.usdc);
    } catch { setUsdc(null); } finally { setChecking(false); }
  }, [address, session]);
  useEffect(() => { void read(); }, [read]);
  // Coming back from Pollar's buy or receive screen, or from another wallet, reads the balance again.
  useEffect(() => {
    const again = () => void read();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [read]);

  const short = address.slice(0, 4) + "…" + address.slice(-4);
  const enough = usdc != null && BigInt(usdc) >= BigInt(amount);
  return <div className="form-stack">
    <div className="buyer-wallet">
      <span className="with-mark"><PollarMark size={18} /> Your Pollar wallet <code>{short}</code></span>
      <span className="with-mark"><TokenIcon asset="USDC" size={16} />{usdc === undefined ? "Reading balance…" : usdc === null ? "Balance unavailable" : `${formatUsdc(usdc)} USDC`}</span>
    </div>
    {usdc === undefined ? null : enough || usdc === null ? children : <>
      <p className="notice" role="status">This order needs {formatUsdc(amount)} USDC and your Pollar wallet has {formatUsdc(usdc)}. Add {formatUsdc((BigInt(amount) - BigInt(usdc)).toString())} USDC, then pay.</p>
      <div className="fund-options">
        <button type="button" className="button primary" onClick={() => pollar.openRampModal({ direction: "buy", asset: "USDC" })}><Icon name="deposit" />Buy USDC with Pollar</button>
        <button type="button" className="button secondary" onClick={() => pollar.openReceiveModal()}><Icon name="receive" />Show my wallet address</button>
      </div>
      <p className="hint">Buy pays by bank or card where Pollar has a route for your country. Or send USDC on Solana to your wallet address from another wallet or an exchange. Testing on devnet: <a className="text-link" href="https://faucet.circle.com" target="_blank" rel="noreferrer">Circle&apos;s faucet</a> gives free test USDC; choose Solana Devnet and paste your address.</p>
      <button type="button" className="button secondary" disabled={checking} onClick={() => void read()}>{checking ? "Checking…" : "Check my balance again"}</button>
    </>}
  </div>;
}
