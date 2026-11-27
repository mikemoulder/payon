"use client";

import { formatUsdc, paymentAttemptSchema, paymentViewSchema, type PaymentView } from "@devpack/contracts";
import { useRef, useState } from "react";
import { checkoutApi, SignIn, useSolanaWallet, useVerifiedSession, WalletProvider } from "./auth";

export function Checkout({ payment, token }: { payment: PaymentView; token: string }) {
  if (payment.status === "paid" || payment.status === "expired" || payment.status === "review") {
    return <CheckoutSummary payment={payment} />;
  }
  return <WalletProvider><LiveCheckout initial={payment} token={token} /></WalletProvider>;
}

export function CheckoutSummary({ payment, children }: { payment: PaymentView; children?: React.ReactNode }) {
  const status = { open: "Awaiting payment", confirming: "Awaiting finality", paid: "Paid", expired: "Expired", review: "Needs review" }[payment.status];
  return <section className="checkout-card">
    <div className="checkout-heading">
      <span className="channel-icon">{payment.channel === "counter" ? "↙" : "↗"}</span>
      <div><p className="overline">{payment.channel === "counter" ? "Counter sale" : "Online order"}</p><h1>{payment.merchantName}</h1></div>
    </div>
    <div className="checkout-total">
      <span>Total</span><div><strong>{formatUsdc(payment.amount)}</strong> <span>USDC</span></div>
    </div>
    <div className="status-row"><span>Payment</span><strong data-status={payment.status}>{status}</strong></div>
    {children}
    {payment.signature && <a className="text-link" target="_blank" rel="noreferrer" href={`https://explorer.solana.com/tx/${payment.signature}?cluster=devnet`}>View Solana transaction ↗</a>}
  </section>;
}

function LiveCheckout({ initial, token }: { initial: PaymentView; token: string }) {
  const { pollar, address } = useSolanaWallet();
  const session = useVerifiedSession();
  const [payment, setPayment] = useState(initial);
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
        setPayment((current) => ({ ...current, status: "confirming" }));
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
      setPayment(after);
      if (after.status === "confirming") setNotice("Waiting for a finalized Solana transfer. Check again in a moment.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The payment could not be checked.");
      if (send) {
        try {
          const response = await fetch(`/api/v1/payments/${payment.id}?t=${encodeURIComponent(token)}`, { cache: "no-store" });
          if (response.ok) setPayment(paymentViewSchema.parse(await response.json()));
        } catch { /* Leave a held attempt in the confirming state. */ }
      }
    } finally { locked.current = false; setBusy(false); }
  }

  return <CheckoutSummary payment={payment}>
    {notice && <p className="notice" role="status">{notice}</p>}
    {payment.status === "open" || payment.status === "confirming" ? (
      session === undefined ? <p role="status">Checking your session…</p> :
      !session ? <SignIn /> :
      payment.status === "confirming" ? <button className="button primary" disabled={busy} onClick={() => void complete(false)}>Check payment status</button> :
      !address ? <div className="form-stack">
        <p className="hint">Use {session.user.email} in Pollar to connect or create your Solana wallet.</p>
        <button className="button primary" onClick={pollar.openLoginModal}>{pollar.isAuthenticated ? "Open Pollar wallet" : "Continue with Pollar"}</button>
      </div> :
      <button className="button primary" disabled={busy} onClick={() => void complete(true)}>{busy ? "Checking payment…" : `Pay ${formatUsdc(payment.amount)} USDC`}</button>
    ) : null}
  </CheckoutSummary>;
}
