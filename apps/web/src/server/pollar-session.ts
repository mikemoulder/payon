import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { CheckoutError, env, requireUser } from "./checkout";

/**
 * Pollar is the only sign-in a person sees. Supabase still owns application
 * identity, row security and Realtime, so the backend turns a verified Pollar
 * login into a Supabase session without asking for a second email code.
 *
 * 1. The browser forwards the Pollar SDK access token.
 * 2. Pollar's Server API (v3; v1 is frozen) verifies it was issued for this app and returns the
 *    verified profile. Only the email comes from Pollar, never from the browser.
 * 3. The backend finds or creates the Supabase user with that confirmed email and
 *    redeems a one-time sign-in token for it server side, so no email is sent.
 *
 * The same Supabase user is reached by email, so merchant accounts created through
 * the earlier email-code sign-in keep working.
 */

const exchangeSchema = z.strictObject({ token: z.string().min(16).max(8192) });

const verifiedSchema = z.object({
  success: z.literal(true),
  content: z.object({
    userId: z.string().min(1),
    network: z.string(),
    profile: z.object({ email: z.string().nullable().optional() }).loose(),
  }).loose(),
});

const emailSchema = z.email();

async function verifiedPollarEmail(token: string) {
  const key = env("POLLAR_SECRET_KEY");
  if (!key.startsWith("sec_testnet_")) throw new CheckoutError(503, "Use a Pollar test application.");
  let response: Response;
  try {
    response = await fetch("https://server.api.pollar.xyz/v3/tokens/verify", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(8_000),
      headers: { "x-pollar-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
  } catch { throw new CheckoutError(503, "Pollar sign-in verification is unavailable. Try again."); }
  if (response.status === 401 || response.status === 403) {
    throw new CheckoutError(401, "Your Pollar sign-in expired or belongs to another app. Sign in with Pollar again.");
  }
  const parsed = verifiedSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success) throw new CheckoutError(503, "Pollar sign-in verification is unavailable. Try again.");
  if (parsed.data.content.network !== "testnet") throw new CheckoutError(409, "Use a Pollar test account on this devnet deployment.");
  const email = emailSchema.safeParse(parsed.data.content.profile.email?.trim().toLowerCase());
  if (!email.success) throw new CheckoutError(409, "Sign in to Pollar with an email address to continue.");
  return { email: email.data, pollarUserId: parsed.data.content.userId };
}

export async function pollarSession(input: unknown) {
  const parsed = exchangeSchema.safeParse(input);
  if (!parsed.success) throw new CheckoutError(400, "The Pollar sign-in is invalid.");
  const { email, pollarUserId } = await verifiedPollarEmail(parsed.data.token);

  const admin = adminClient();
  const created = await admin.auth.admin.createUser({ email, email_confirm: true, app_metadata: { pollar_user_id: pollarUserId } });
  if (created.error && created.error.code !== "email_exists") {
    throw new CheckoutError(503, "Your PayOn account could not be prepared. Try again.");
  }
  return sessionForEmail(email);
}

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const adminClient = () => createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), options);

/** Redeems a one-time sign-in token for an existing, confirmed user on the server, so no email is sent. */
async function sessionForEmail(email: string) {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const admin = adminClient();
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) throw new CheckoutError(503, "Your PayOn session could not be started. Try again.");

  const publicClient = createClient(url, env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), options);
  const { data, error } = await publicClient.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
  if (error || !data.session || data.user?.email?.toLowerCase() !== email) {
    throw new CheckoutError(503, "Your PayOn session could not be started. Try again.");
  }
  return { accessToken: data.session.access_token, refreshToken: data.session.refresh_token, email };
}

/** The shared demo store's account, when this deployment has one (`DEMO_MERCHANT_EMAIL`). */
export function demoEmail() {
  const email = process.env.DEMO_MERCHANT_EMAIL?.trim().toLowerCase();
  return email && emailSchema.safeParse(email).success ? email : null;
}

/**
 * "Open the demo store": a session for the one shared demo merchant, so a judge or visitor sees a
 * working store without an email code. The account has no Pollar wallet, so nothing can be
 * withdrawn, and the server refuses its store-key and wallet changes (`refuseDemo`).
 */
export async function demoSession() {
  const email = demoEmail();
  if (!email) throw new CheckoutError(404, "This deployment has no demo store.");
  return sessionForEmail(email);
}

/**
 * A one-time sign-in code for the Android app's own account, so the website opened from the app
 * (Withdraw, the dashboard) acts for that account and not for whoever is signed in to the phone's
 * browser. It is a Supabase magic-link token: single use and short-lived. The app puts it in the
 * URL fragment, which never reaches a server, and /handoff redeems it in the browser.
 */
export async function handoffToken(request: Request) {
  const user = await requireUser(request);
  const link = await adminClient().auth.admin.generateLink({ type: "magiclink", email: user.email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) throw new CheckoutError(503, "The website could not be opened for this account. Try again.");
  return { tokenHash };
}
