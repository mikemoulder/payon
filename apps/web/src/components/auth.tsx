"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { createLocalStorageAdapter, PollarClient, type PollarPersistedSession } from "@pollar/core";
import { PollarProvider, usePollar } from "@pollar/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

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

/**
 * Pollar persists its session through a pluggable storage adapter. Wrapping the
 * default adapter lets the page see the access token Pollar saved, so it can be
 * forwarded once to the backend for verification. Nothing is stored twice.
 */
let pollarToken: string | null = null;
const tokenListeners = new Set<() => void>();
function capture(key: string, value: string | null) {
  if (!key.endsWith(":session")) return;
  let next: string | null = null;
  try { next = value ? (JSON.parse(value) as PollarPersistedSession).token?.accessToken ?? null : null; } catch { next = null; }
  if (next === pollarToken) return;
  pollarToken = next;
  tokenListeners.forEach((listener) => listener());
}
let capturingStorage: ReturnType<typeof createLocalStorageAdapter> | undefined;
function pollarStorage() {
  if (capturingStorage) return capturingStorage;
  const base = createLocalStorageAdapter();
  capturingStorage = {
    get: async (key) => { const value = await base.get(key); capture(key, value); return value; },
    set: async (key, value) => { capture(key, value); await base.set(key, value); },
    remove: async (key) => { capture(key, null); await base.remove(key); },
  };
  return capturingStorage;
}
function usePollarToken() {
  return useSyncExternalStore(
    (listener) => { tokenListeners.add(listener); return () => { tokenListeners.delete(listener); }; },
    () => pollarToken, () => null,
  );
}

/**
 * One Pollar client per page, created in the browser only. Pollar warns that two
 * clients sharing a session run separate refresh loops, and its single-use refresh
 * token rotation then signs every one of them out. A provider given a pre-built
 * client never destroys it, so React's development double mount and switching
 * payment methods reuse this same instance.
 */
let sharedPollar: PollarClient | undefined;
function pollarClient(apiKey: string) {
  sharedPollar ??= new PollarClient({ apiKey, storage: pollarStorage() });
  return sharedPollar;
}

const noSubscribe = () => () => {};
function useInBrowser() {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const inBrowser = useInBrowser();
  if (!checkoutConfigured || !pollarKey) return <p className="notice">This deployment needs test account configuration before it can accept payments.</p>;
  if (!inBrowser) return <p role="status">Loading sign-in…</p>;
  return <PollarProvider client={pollarClient(pollarKey)}>{children}</PollarProvider>;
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

/**
 * The only sign-in. Pollar verifies the email and provisions the wallet; once
 * Pollar reports a session, the backend verifies its token and returns the
 * matching PayOn session.
 */
export function SignIn() {
  const pollar = usePollar();
  const token = usePollarToken();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const tried = useRef<string | null>(null);

  // Runs once per Pollar token, and again when the person asks to retry.
  useEffect(() => {
    const key = attempt + ":" + token;
    if (!pollar.isAuthenticated || !token || tried.current === key) return;
    tried.current = key;
    setBusy(true);
    setError("");
    void (async () => {
      try {
        const response = await fetch("/api/v1/auth/pollar", {
          method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Sign-in failed.");
        const result = await getBrowserClient().auth.setSession({ access_token: data.accessToken, refresh_token: data.refreshToken });
        if (result.error) throw result.error;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Sign-in failed. Try again.");
      } finally { setBusy(false); }
    })();
  }, [pollar.isAuthenticated, token, attempt]);

  return <div className="form-stack">
    <p className="hint">Sign in with your email through Pollar. Your Solana wallet is created or reconnected in the same step.</p>
    {error && <p role="alert" className="notice error">{error}</p>}
    <button className="button primary" disabled={busy} onClick={() => {
      setError("");
      // Already signed in to Pollar: retry the PayOn session instead of reopening the login.
      if (pollar.isAuthenticated && token) setAttempt((value) => value + 1);
      else pollar.openLoginModal();
    }}>{busy ? "Signing you in…" : "Continue with Pollar"}</button>
  </div>;
}

/** Ends both sessions so the next person on this device starts clean. */
export async function signOut(pollar: ReturnType<typeof usePollar>) {
  await getBrowserClient().auth.signOut();
  try { pollar.logout(); } catch { /* The PayOn session is already closed. */ }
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
