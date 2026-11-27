"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { PollarProvider, usePollar } from "@pollar/react";
import { useEffect, useState } from "react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const pollarKey = process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY;
export const checkoutConfigured = Boolean(supabaseUrl && supabaseKey && pollarKey?.startsWith("pub_testnet_"));

let browserClient: SupabaseClient | undefined;
function getBrowserClient() {
  if (!supabaseUrl || !supabaseKey) throw new Error("Account verification is unavailable.");
  browserClient ??= createClient(supabaseUrl, supabaseKey);
  return browserClient;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  if (!checkoutConfigured || !pollarKey) return <p className="notice">This deployment needs test account configuration before it can accept payments.</p>;
  return <PollarProvider client={{ apiKey: pollarKey }}>{children}</PollarProvider>;
}

export function useVerifiedSession() {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    const client = getBrowserClient();
    const { data } = client.auth.onAuthStateChange((_event, incoming) => setSession(incoming));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

export function useSolanaWallet() {
  const pollar = usePollar();
  const wallet = pollar.wallets.find((item) => item.chain === "SOLANA");
  return { pollar, address: pollar.verified ? wallet?.address ?? null : null };
}

export function SignIn({ emailHint }: { emailHint?: string }) {
  const [email, setEmail] = useState(emailHint ?? "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = sent
        ? await getBrowserClient().auth.verifyOtp({ email, token: code.trim(), type: "email" })
        : await getBrowserClient().auth.signInWithOtp({ email });
      if (result.error) throw result.error;
      setSent(true);
    } catch {
      setError(sent ? "The code could not be verified. Check it and try again." : "Could not send a code. Try again shortly.");
    } finally { setBusy(false); }
  }

  return <form className="form-stack" onSubmit={submit}>
    <label>Email address
      <input type="email" autoComplete="email" value={email} required readOnly={sent} onChange={(event) => setEmail(event.target.value)} />
    </label>
    {sent && <label>Verification code
      <input inputMode="numeric" autoComplete="one-time-code" value={code} required onChange={(event) => setCode(event.target.value)} />
    </label>}
    {error && <p role="alert" className="notice error">{error}</p>}
    <button className="button primary" disabled={busy}>{busy ? "Please wait…" : sent ? "Verify email" : "Send verification code"}</button>
    {sent && <button className="button secondary" type="button" onClick={() => { setSent(false); setCode(""); setError(""); }}>Use a different email</button>}
  </form>;
}

export async function checkoutApi(path: string, session: Session, options?: RequestInit): Promise<unknown> {
  const headers = new Headers(options?.headers);
  headers.set("Authorization", "Bearer " + session.access_token);
  if (options?.body) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...options, headers, cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Request failed.");
  return data;
}
