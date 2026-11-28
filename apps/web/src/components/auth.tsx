"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { createLocalStorageAdapter, PollarClient, type AuthState, type SolanaSignInInput, type WalletAdapter } from "@pollar/core";
import { PublicKey } from "@solana/web3.js";
import { PollarProvider, usePollar } from "@pollar/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { PollarMark } from "./brand";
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
 * The Pollar access token, read through the SDK's supported auth state (Pollar's guidance:
 * getAuthState() gives { step: "authenticated", session } and the token is
 * session.token.accessToken). It is forwarded only once Pollar has revalidated the session
 * (verified), never from an optimistic restore.
 */
function usePollarToken(client: PollarClient | null) {
  const read = () => {
    const state = client?.getAuthState();
    return state?.step === "authenticated" && state.verified ? state.session.token?.accessToken ?? null : null;
  };
  const [token, setToken] = useState<string | null>(read);
  useEffect(() => {
    if (!client) return;
    setToken(read());
    return client.onAuthStateChange(() => setToken(read()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);
  return token;
}

/**
 * One Pollar client per page, created in the browser only. Pollar warns that two
 * clients sharing a session run separate refresh loops, and its single-use refresh
 * token rotation then signs every one of them out. A provider given a pre-built
 * client never destroys it, so React's development double mount and switching
 * payment methods reuse this same instance.
 */
let sharedPollar: PollarClient | undefined;

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

/** Calls the demo wallet's signer with the signed-in demo store's session. */
async function demoWallet(path: string, init?: RequestInit) {
  const { data } = await getBrowserClient().auth.getSession();
  if (!data.session) throw new Error("Open the demo store first.");
  const response = await fetch(path, { ...init, cache: "no-store", headers: { ...init?.headers, Authorization: "Bearer " + data.session.access_token, ...(init?.body ? { "Content-Type": "application/json" } : {}) } });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The demo wallet did not answer.");
  return result as Record<string, string>;
}

/** The Sign In With Solana message text, as the Wallet Standard writes it from its input. */
function signInMessage(input: SolanaSignInInput, address: string) {
  let message = `${input.domain} wants you to sign in with your Solana account:\n${address}`;
  if (input.statement) message += `\n\n${input.statement}`;
  const fields: string[] = [];
  if (input.uri) fields.push(`URI: ${input.uri}`);
  if (input.version) fields.push(`Version: ${input.version}`);
  if (input.chainId) fields.push(`Chain ID: ${input.chainId}`);
  if (input.nonce) fields.push(`Nonce: ${input.nonce}`);
  if (input.issuedAt) fields.push(`Issued At: ${input.issuedAt}`);
  if (input.expirationTime) fields.push(`Expiration Time: ${input.expirationTime}`);
  if (input.notBefore) fields.push(`Not Before: ${input.notBefore}`);
  if (input.requestId) fields.push(`Request ID: ${input.requestId}`);
  if (input.resources) { fields.push("Resources:"); for (const resource of input.resources) fields.push(`- ${resource}`); }
  if (fields.length) message += `\n\n${fields.join("\n")}`;
  return message;
}

/**
 * The demo store's own Solana wallet as an external Pollar wallet. Its key stays on PayOn's server
 * (src/server/demo-wallet.ts), which signs Pollar's Sign In With Solana message and each withdrawal
 * Pollar builds, within the demo store's limits; the browser only passes the bytes along.
 */
const demoWalletAdapter: WalletAdapter = {
  type: "payon-demo",
  meta: { label: "PayOn demo store" },
  chain: "SOLANA",
  custody: "external",
  isAvailable: async () => demoStoreEnabled,
  connect: async () => ({ address: (await demoWallet("/api/v1/demo/wallet")).address }),
  disconnect: async () => {},
  getPublicKey: async () => (await demoWallet("/api/v1/demo/wallet").catch(() => null))?.address ?? null,
  signIn: async (input) => {
    const { address } = await demoWallet("/api/v1/demo/wallet");
    const signedMessage = new TextEncoder().encode(signInMessage({ ...input, domain: input.domain ?? window.location.host }, address));
    const { signature } = await demoWallet("/api/v1/demo/wallet/sign", { method: "POST", body: JSON.stringify({ kind: "message", value: toBase64(signedMessage) }) });
    return { account: { address, publicKey: new PublicKey(address).toBytes() }, signedMessage, signature: fromBase64(signature), signatureType: "ed25519" };
  },
  signMessage: async (message) => {
    const { signature } = await demoWallet("/api/v1/demo/wallet/sign", { method: "POST", body: JSON.stringify({ kind: "message", value: toBase64(message) }) });
    return { signature: fromBase64(signature), signedMessage: message };
  },
  signSolanaTransaction: async (transaction) => {
    const signed = await demoWallet("/api/v1/demo/wallet/sign", { method: "POST", body: JSON.stringify({ kind: "transaction", value: toBase64(transaction) }) });
    return fromBase64(signed.transaction);
  },
};
function pollarClient(apiKey: string) {
  sharedPollar ??= new PollarClient({ apiKey, storage: createLocalStorageAdapter(), walletAdapters: [demoWalletAdapter] });
  return sharedPollar;
}

const demoStoreEnabled = process.env.NEXT_PUBLIC_DEMO_STORE === "true";
const noSubscribe = () => () => {};
function useInBrowser() {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const inBrowser = useInBrowser();
  if (!checkoutConfigured || !pollarKey) return <p className="notice">This deployment needs test account configuration before it can accept payments.</p>;
  if (!inBrowser) return <p role="status" className="auth-loading"><span className="spinner" aria-hidden="true" />Loading sign-in…</p>;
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

/** Pollar's sign-in state, kept current from the SDK. */
function useAuthState(client: PollarClient) {
  const [state, setState] = useState<AuthState>(() => client.getAuthState());
  useEffect(() => {
    setState(client.getAuthState());
    return client.onAuthStateChange(setState);
  }, [client]);
  return state;
}

/** Pollar's error codes in the merchant's words; anything else keeps Pollar's own message. */
function signInError(state: Extract<AuthState, { step: "error" }>) {
  const code = String(state.errorCode ?? "");
  if (/CODE|OTP/i.test(code) || /verify code/i.test(state.message ?? "")) return "That code did not work. Send a new code and use the newest email.";
  if (/EXPIRED|TIMEOUT/i.test(code)) return "The sign-in timed out. Send a new code to try again.";
  if (/ORIGIN/i.test(code)) return "This address is not allowed to sign in yet. Add it under the Pollar app's allowed origins.";
  return state.message || "Sign-in failed. Try again.";
}

/**
 * The only sign-in, in PayOn's own form (Pollar's recommended headless flow): the email,
 * then the one-time code, through @pollar/core. Pollar verifies the email and creates or
 * reconnects the Solana wallet on the device; once its session is verified, the backend
 * checks the token and returns the matching PayOn session.
 */
export function SignIn({ audience = "merchant" }: { audience?: "merchant" | "buyer" }) {
  const pollar = usePollar();
  const client = pollar.getClient();
  const auth = useAuthState(client);
  const token = usePollarToken(client);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pendingEmail = useRef<string | null>(null);
  const tried = useRef<string | null>(null);

  // A send waits for the client session that beginEmailLogin() opens.
  useEffect(() => {
    if (auth.step === "entering_email" && pendingEmail.current) {
      const next = pendingEmail.current;
      pendingEmail.current = null;
      client.sendEmailCode(next);
    }
    if (auth.step === "entering_code") setCode("");
    if (auth.step === "error") {
      pendingEmail.current = null;
      // A failed code ends Pollar's attempt: keep the address so one click sends a new code.
      if (auth.email) setEmail(auth.email);
      setError(signInError(auth));
    }
  }, [auth, client]);

  // Runs once per verified Pollar token, and again when the person asks to retry.
  useEffect(() => {
    const key = attempt + ":" + token;
    if (!token || tried.current === key) return;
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
  }, [token, attempt]);

  function sendCode(event?: React.FormEvent) {
    event?.preventDefault();
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setError("Write an email address with an @, like you@shop.com."); return; }
    setError("");
    if (auth.step === "entering_email") client.sendEmailCode(address);
    else { pendingEmail.current = address; client.beginEmailLogin(); }
  }

  function verify(event: React.FormEvent) {
    event.preventDefault();
    const digits = code.replace(/\s/g, "");
    if (!/^[0-9]{4,8}$/.test(digits)) { setError("Write the code from the email, digits only."); return; }
    setError("");
    client.verifyEmailCode(digits);
  }

  function restart() {
    setError(""); setCode(""); pendingEmail.current = null;
    client.cancelLogin();
  }

  const step = auth.step;
  const sending = step === "creating_session" || step === "sending_email" || (step === "entering_email" && pendingEmail.current !== null);
  const checking = step === "verifying_email_code" || step === "authenticating";
  const sentTo = step === "entering_code" || step === "verifying_email_code" ? auth.email : null;

  if (token) return <div className="form-stack">
    {error ? <>
      <p role="alert" className="notice error">{error}</p>
      <button className="button primary" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
      <button className="button secondary" onClick={() => pollar.logout()}>Use a different email</button>
    </> : <p role="status" className="hint">{busy ? (audience === "buyer" ? "Connecting your Pollar wallet…" : "Opening your store…") : "Signed in."}</p>}
  </div>;

  if (step === "authenticated" || checking) return <p role="status" className="hint">Signing you in and preparing your Solana wallet…</p>;

  if (sentTo) return <form className="form-stack" onSubmit={verify} noValidate>
    <p className="hint">We sent a code to <strong>{sentTo}</strong>. It comes from Pollar, which holds your Solana wallet.</p>
    <label>Code from the email
      <input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={10} autoFocus required aria-invalid={Boolean(error)} aria-describedby={error ? "signin-error" : undefined} />
    </label>
    {error && <p role="alert" id="signin-error" className="notice error">{error}</p>}
    <button className="button primary" disabled={checking}>{checking ? "Checking the code…" : "Sign in"}</button>
    <div className="signin-links">
      <button type="button" className="text-link" onClick={() => { setError(""); client.sendEmailCode(sentTo); }}>Send a new code</button>
      <button type="button" className="text-link" onClick={restart}>Use a different email</button>
    </div>
  </form>;

  return <form className="form-stack" onSubmit={sendCode} noValidate>
    <label>Email
      <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" inputMode="email" required autoFocus aria-invalid={Boolean(error)} aria-describedby={error ? "signin-error" : undefined} />
    </label>
    {error && <p role="alert" id="signin-error" className="notice error">{error}</p>}
    <button className="button primary" disabled={sending}>{sending ? "Sending the code…" : "Email me a code"}</button>
    <p className="hint">{audience === "buyer" ? "New to Pollar? This step creates your Pollar wallet. You can add USDC to it before paying." : "New here? The same step creates your account and your Solana wallet."}</p>
    <p className="powered"><PollarMark size={16} /> Secured by Pollar Auth</p>
  </form>;
}

/** Whether this deployment offers the shared demo store on its sign-in page. */
export const demoStore = demoStoreEnabled;
const demoShop = process.env.NEXT_PUBLIC_DEMO_SHOP_URL;

/**
 * "Open the demo store": the server starts a session for the shared Tollmark merchant, so a
 * visitor sees a working store without an email code. No Pollar wallet comes with it.
 */
export function DemoSignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function open() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/auth/demo", { method: "POST", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "The demo store could not be opened.");
      const result = await getBrowserClient().auth.setSession({ access_token: data.accessToken, refresh_token: data.refreshToken });
      if (result.error) throw result.error;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The demo store could not be opened.");
      setBusy(false);
    }
  }
  return <div className="form-stack">
    <button type="button" className="button secondary" disabled={busy} onClick={() => void open()}>{busy ? "Opening the demo store…" : "Open the demo store"}</button>
    <p className="hint">Tollmark, a demo clothing store with real devnet orders. Anyone can use it; no email needed.{demoShop && <> <a className="text-link" href={demoShop} target="_blank" rel="noreferrer">Visit the Tollmark shop</a></>}</p>
    {error && <p role="alert" className="notice error">{error}</p>}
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

/**
 * Redeems the Android app's one-time code (from the URL fragment): signs this browser out of any
 * other PayOn account, signs in to the app's, and returns the page to open next.
 */
export async function adoptHandoff(fragment: string) {
  const params = new URLSearchParams(fragment.replace(/^#/, ""));
  const tokenHash = params.get("token");
  const next = params.get("next") ?? "/dashboard";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  if (!tokenHash) throw new Error("This link has no sign-in code. Open it again from the app.");
  const client = getBrowserClient();
  await client.auth.signOut({ scope: "local" });
  const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
  if (error || !data.session) throw new Error("This link has expired or was already used. Open it again from the app.");
  return { next: safeNext, email: data.session.user.email ?? "" };
}
