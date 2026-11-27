"use client";

import { createPaymentResultSchema, parseUsdc } from "@devpack/contracts";
import { useRef, useState } from "react";

export function CounterCheckout({ name, slug }: { name: string; slug: string }) {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ amount: string; key: string } | null>(null);
  const submitting = useRef(false);

  async function open(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const units = parseUsdc(amount);
      if (attempt.current?.amount !== units) attempt.current = { amount: units, key: crypto.randomUUID() };
      const response = await fetch("/api/v1/store/" + encodeURIComponent(slug) + "/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": attempt.current.key },
        body: JSON.stringify({ amount: units }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Checkout unavailable.");
      location.assign(createPaymentResultSchema.parse(data).checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Checkout unavailable.");
    } finally { submitting.current = false; setBusy(false); }
  }

  return <section className="checkout-card">
    <div><p className="overline">Counter payment</p><h1>{name}</h1></div>
    <form className="form-stack" onSubmit={open}>
      <label>Amount in USDC<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required placeholder="0.00" /></label>
      {error && <p role="alert" className="notice error">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? "Opening checkout…" : "Continue to payment"}</button>
    </form>
  </section>;
}
