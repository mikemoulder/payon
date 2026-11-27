import { stdin, stderr } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { createClient } from '@supabase/supabase-js';

async function issueTestLogin() {
  const {
    APP_ORIGIN,
    NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY,
  } = process.env;
  if (!NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY?.startsWith('pub_testnet_')) {
    throw new Error('Configure a Pollar Test app before issuing a test login.');
  }
  if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SECRET_KEY || !APP_ORIGIN) {
    throw new Error('Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, and APP_ORIGIN in the web environment.');
  }

  const app = new URL(APP_ORIGIN);
  const supabase = new URL(NEXT_PUBLIC_SUPABASE_URL);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(app.hostname);
  if ((!loopback && app.protocol !== 'https:') || !['http:', 'https:'].includes(app.protocol) || app.username || app.password) {
    throw new Error('APP_ORIGIN must be a loopback URL or a reachable HTTPS origin.');
  }
  if (supabase.protocol !== 'https:' || supabase.username || supabase.password) {
    throw new Error('Use the HTTPS URL of the Supabase dev project.');
  }

  const prompt = createInterface({ input: stdin, output: stderr });
  let email;
  try {
    email = (await prompt.question('Email for a Pollar Test account you control: ')).trim().toLowerCase();
  } finally {
    prompt.close();
  }
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('Enter the test account email address.');

  const admin = createClient(supabase.origin, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) },
  });
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { redirectTo: new URL('/merchant', app).href },
  });
  if (error) throw new Error(`Supabase could not issue a sign-in link (HTTP ${error.status ?? 'unknown'}).`);

  const link = new URL(data.properties.action_link);
  if (link.origin !== supabase.origin || link.pathname !== '/auth/v1/verify') {
    throw new Error('Supabase returned an unexpected verification URL.');
  }
  stderr.write('Open this one-time link in the test account’s browser profile. Keep it private.\n');
  console.log(link.href);
}

try {
  await issueTestLogin();
} catch (error) {
  console.error(error instanceof TypeError ? 'Check the configured URLs and try again.' : error.message);
  process.exitCode = 1;
}
