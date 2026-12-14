"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { currencies, type Currency } from "@/server/currencies";

type Rates = { perUsdc: Record<Currency, number>; updatedAt: number };

export function Till({ initial }: { initial: Rates | null }) {
  const router = useRouter();
  const [rates, setRates] = useState(initial);
  const [network, setNetwork] = useState<"mainnet" | "devnet">("mainnet");
  const [currency, setCurrency] = useState<Currency>("NGN");
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("payon-till");
    if (saved) try { const s = JSON.parse(saved); setRecipient(s.recipient ?? ""); setLabel(s.label ?? ""); if (currencies.some((c) => c.code === s.currency)) setCurrency(s.currency); } catch { /* an old or edited entry */ }
    const timer = setInterval(() => void fetch("/api/rates").then(async (r) => { if (r.ok) setRates(await r.json()); }).catch(() => undefined), 30_000);
    return () => clearInterval(timer);
  }, []);

  const value = Number(amount);
  const symbol = currencies.find((c) => c.code === currency)!.symbol;

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/bills", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ network, currency, amount, recipient: recipient.trim(), label }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      localStorage.setItem("payon-till", JSON.stringify({ recipient: recipient.trim(), label, currency }));
      router.push("/b/" + result.token);
    } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : "Check your connection and try again."); setBusy(false); }
  }

  return <main className="till">
    <section>
      <h1>Price it in naira. Get paid in dollars.</h1>
      <p className="lede">Your customer pays with whatever Solana token they hold. The exact USDC lands in your wallet, in the same transaction.</p>
      {rates && <div className="ticker" aria-label="Live rates for one USDC">
        {currencies.filter((c) => c.code !== "USD").map((c) => <div key={c.code}><span>{c.name}</span><b>{c.symbol}{rates.perUsdc[c.code].toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: rates.perUsdc[c.code] < 10 ? 4 : 2 })}</b></div>)}
        <p className="credit">One USDC, live. Data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a></p>
      </div>}
    </section>
    <form className="slip" onSubmit={create}>
      <div className="modes" role="group" aria-label="Kind of money">
        <button type="button" aria-pressed={network === "mainnet"} onClick={() => setNetwork("mainnet")}>Real money</button>
        <button type="button" aria-pressed={network === "devnet"} onClick={() => setNetwork("devnet")}>Practice</button>
      </div>
      <label htmlFor="amount">Amount</label>
      <div className="amount">
        <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0" value={amount} required pattern="\d{1,10}(\.\d{1,2})?" onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
        <select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>{currencies.map((c) => <option key={c.code} value={c.code}>{c.symbol} {c.code}</option>)}</select>
      </div>
      <p className="converts">{rates && value > 0 ? `You receive about ${(value / rates.perUsdc[currency]).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${network === "devnet" ? "test " : ""}USDC for ${symbol}${value.toLocaleString("en-US")}` : ""}</p>
      <div className="field"><label htmlFor="recipient">Your Solana address</label><input id="recipient" spellCheck={false} autoComplete="off" required minLength={32} maxLength={44} value={recipient} onChange={(e) => setRecipient(e.target.value)} /><small>The USDC goes straight here. PayOn never holds it.</small></div>
      <div className="field"><label htmlFor="label">Shop name</label><input id="label" required maxLength={24} value={label} onChange={(e) => setLabel(e.target.value)} /></div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="cta" disabled={busy || !(value > 0)}>{busy ? "Creating the bill…" : "Show the QR code"}</button>
    </form>
  </main>;
}
