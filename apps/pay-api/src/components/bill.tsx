"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { money, short, usdc } from "./format";
import type { Currency } from "@/server/currencies";

type Info = { network: "mainnet" | "devnet"; currency: Currency; fiatMinor: string; usdc: string; recipient: string; label: string; expiresAt: number; rate: number };
type State = { status: "open" | "confirming" | "paid" | "expired"; receipt: { signature: string; payer: string } | null };

export function BillView({ token, bill, qr, appLink }: { token: string; bill: Info; qr: string; appLink: string }) {
  const [state, setState] = useState<State>({ status: "open", receipt: null });
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, stopped = false;
    async function poll() {
      let next: State | null = null;
      try { const r = await fetch("/api/bills/" + token); if (r.ok) next = await r.json(); } catch { /* offline: keep the last answer and ask again */ }
      if (stopped) return;
      if (next) setState(next);
      // A payment sent in the last moment can land just after the bill expires.
      if (next?.status !== "paid" && Date.now() < bill.expiresAt + 180_000) timer = setTimeout(poll, next?.status === "confirming" ? 1500 : 3000);
    }
    void poll();
    const clock = setInterval(() => setLeft(Math.max(0, bill.expiresAt - Date.now())), 500);
    return () => { stopped = true; clearTimeout(timer); clearInterval(clock); };
  }, [token, bill.expiresAt]);

  const { status, receipt } = state;
  const cluster = bill.network === "devnet" ? "?cluster=devnet" : "";
  return <main className="bill">
    {bill.network === "devnet" && <span className="practice">Practice bill: test money on devnet</span>}
    <div className="slip">
      <p className="shop">{bill.label}</p>
      <p className="price">{money(bill.fiatMinor, bill.currency)}</p>
      <p className="usdc">{usdc(bill.usdc)}</p>
      {status === "paid" ? <div className="tick"><svg viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
        : status === "expired" ? null : <div className="qr" role="img" aria-label="QR code for this bill" dangerouslySetInnerHTML={{ __html: qr }} />}
      <div aria-live="polite"><span className={"state " + status}>{status === "paid" ? "Paid" : status === "confirming" ? "Payment received, finalizing" : status === "expired" ? "This bill has expired" : left === null ? "Waiting for payment" : `Waiting for payment, ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")} left`}</span></div>
      <div className="rows">
        <div><span>Rate</span><b>1 USDC = {money(bill.rate * 100, bill.currency)}</b></div>
        <div><span>Paid to</span><b title={bill.recipient}>{short(bill.recipient)}</b></div>
        {receipt && <div><span>Transaction</span><a href={`https://explorer.solana.com/tx/${receipt.signature}${cluster}`} target="_blank" rel="noreferrer">{short(receipt.signature)}</a></div>}
      </div>
      {status === "open" && <a className="cta" href={appLink}>Pay with the PayOn app</a>}
      {status !== "confirming" && <Link className="cta soft" href="/">New bill</Link>}
    </div>
    <p className="credit" style={{ textAlign: "center" }}>Data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a></p>
  </main>;
}
