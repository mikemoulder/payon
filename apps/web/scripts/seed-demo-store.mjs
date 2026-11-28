// Creates, or finds, the shared demo merchant "Tollmark" that the demo clothing shop (apps/shop) checks out to,
// and that anyone can open from the dashboard's sign-in with "Open the demo store".
//
//   node --env-file=apps/web/.env.local apps/web/scripts/seed-demo-store.mjs [--new-key]
//
// It needs SUPABASE_SECRET_KEY and DEMO_MERCHANT_EMAIL. On first run it creates the confirmed demo user, a fresh
// devnet settlement wallet (its key saved outside the repo in ~/.config/payon/tollmark-settlement.json) and the
// merchant. It prints nothing secret: a new store key goes straight into apps/shop/.env.local, and only on
// first run or with --new-key (which retires the old key).
import { createClient } from "@supabase/supabase-js";
import { Keypair } from "@solana/web3.js";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const email = process.env.DEMO_MERCHANT_EMAIL?.trim().toLowerCase();
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret } = process.env;
if (!email || !url || !secret) {
  console.error("Set DEMO_MERCHANT_EMAIL, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (apps/web/.env.local).");
  process.exit(2);
}
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

async function demoUser() {
  const created = await db.auth.admin.createUser({ email, email_confirm: true, app_metadata: { demo: true } });
  if (!created.error) return created.data.user;
  if (created.error.code !== "email_exists") throw created.error;
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((user) => user.email?.toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 200) break;
  }
  throw new Error("The demo user exists but could not be found.");
}

function settlementWallet() {
  const file = join(homedir(), ".config", "payon", "tollmark-settlement.json");
  if (existsSync(file)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file, "utf8")))).publicKey.toBase58();
  mkdirSync(dirname(file), { recursive: true });
  const pair = Keypair.generate();
  writeFileSync(file, JSON.stringify(Array.from(pair.secretKey)), { mode: 0o600 });
  return pair.publicKey.toBase58();
}

/** The demo wallet's key goes into PayOn's own server env (never committed), which signs its Pollar withdrawals. */
function saveWalletSecret() {
  const file = join(root, "apps", "web", ".env.local");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (/^DEMO_SETTLEMENT_SECRET=/m.test(text)) return;
  const secretFile = join(homedir(), ".config", "payon", "tollmark-settlement.json");
  writeFileSync(file, text.replace(/\n?$/, "\n") + "DEMO_SETTLEMENT_SECRET=" + readFileSync(secretFile, "utf8").trim() + "\n", { mode: 0o600 });
  console.log("Demo wallet key written to " + file);
}

function saveShopKey(storeKey) {
  const file = join(root, "apps", "shop", ".env.local");
  const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n").filter((line) => line && !line.startsWith("PAYON_STORE_KEY=")) : [];
  if (!lines.some((line) => line.startsWith("PAYON_ORIGIN="))) lines.unshift("PAYON_ORIGIN=" + (process.env.APP_ORIGIN ?? "http://localhost:3000"));
  writeFileSync(file, [...lines, "PAYON_STORE_KEY=" + storeKey, ""].join("\n"), { mode: 0o600 });
  return file;
}

const user = await demoUser();
settlementWallet();
saveWalletSecret();
const { data: existing, error } = await db.from("merchants").select("id, slug, recipient").eq("owner_id", user.id).maybeSingle();
if (error) throw error;
const storeKey = "store_" + randomBytes(32).toString("base64url");
const digest = createHash("sha256").update(storeKey).digest("hex");

if (!existing) {
  const recipient = settlementWallet();
  const { data, error: insertError } = await db.from("merchants").insert({
    owner_id: user.id, name: "Tollmark", slug: "tollmark", recipient, store_key_hash: digest,
  }).select("id, slug, recipient").single();
  if (insertError) throw insertError;
  console.log(`Created the demo store /s/${data.slug}, settling to ${data.recipient}.`);
  console.log("Store key written to " + saveShopKey(storeKey));
} else if (process.argv.includes("--new-key")) {
  const { error: updateError } = await db.from("merchants").update({ store_key_hash: digest }).eq("id", existing.id);
  if (updateError) throw updateError;
  console.log(`Replaced the key of /s/${existing.slug}. New key written to ` + saveShopKey(storeKey));
} else {
  console.log(`The demo store /s/${existing.slug} exists, settling to ${existing.recipient}. Pass --new-key for a new store key.`);
}
