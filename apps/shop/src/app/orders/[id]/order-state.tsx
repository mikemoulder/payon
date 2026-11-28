"use client";
import { useEffect, useState } from "react";
import type { OrderStatus } from "@/server/order-status";

const settled = (status?: string) => status === "paid" || status === "review" || status === "expired";

/** The order's state, read again every five seconds from the shop's server until it settles. */
export function OrderState({ id, amount, checkoutUrl, initial }: { id: string; amount: string; checkoutUrl: string; initial: OrderStatus | null }) {
  const [state, setState] = useState<OrderStatus | null>(initial);
  useEffect(() => {
    if (settled(state?.status)) return;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/orders/${id}`, { cache: "no-store" });
        if (response.ok) setState(await response.json());
        else setState((previous) => previous ? { ...previous } : null);
      } catch { setState((previous) => previous ? { ...previous } : null); }
    }, 5000);
    return () => clearTimeout(timer);
  }, [id, state]);

  if (state?.status === "paid") return <div className="order__state stack-4" role="status">
    <p className="order__head">Paid. We are packing your order.</p>
    <p>PayOn checked the payment on Solana before we packed anything{state.packedAt ? `, at ${new Date(state.packedAt).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" })}` : ""}.</p>
    {state.signature && <a className="link" href={`https://explorer.solana.com/tx/${state.signature}?cluster=devnet`} target="_blank" rel="noreferrer">See the payment on Solana Explorer</a>}
    <a className="link" href={new URL("/wallet", checkoutUrl).href} target="_blank" rel="noreferrer">Paid with Pollar? Manage your Pollar wallet</a>
  </div>;
  if (state?.status === "review") return <div className="order__state stack-4" role="status">
    <p className="order__head">Your payment is with the shop for a check.</p>
    <p>The amount that arrived does not match this order. We pack nothing until it is sorted out.</p>
  </div>;
  if (state?.status === "expired") return <div className="order__state stack-4" role="status">
    <p className="order__head">This checkout expired unpaid.</p>
    <p>Nothing was charged. Buy again from the range for a new checkout.</p>
    <div><a className="btn btn--secondary" href="/#range">Back to the range</a></div>
  </div>;
  return <div className="order__state stack-4" role="status">
    <p className="order__head">{state?.status === "confirming" ? "Payment sent. Waiting for Solana to make it final." : "Waiting for your payment."}</p>
    <div className="btn-row">
      <a className="btn btn--primary" href={checkoutUrl} target="_blank" rel="noreferrer">Pay {amount} USDC with PayOn</a>
    </div>
    <p className="t-small muted">Pay with Pollar or any Solana wallet. This page updates by itself once the payment is final.</p>
  </div>;
}
