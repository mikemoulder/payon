#!/usr/bin/env bash
# Pays real bills on a private Solana validator, then tries to cheat: unsigned, wrong wallet, wrong bill,
# underpaid, paid twice, and two phones racing for one bill. Needs solana-test-validator and .env.local.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); mkdir -p "$here/.run"; cd "$here/.run"
accounts=$(node --no-deprecation ../accounts.cjs)
# shellcheck disable=SC2086
solana-test-validator --reset --ledger ledger --rpc-port 8999 --faucet-port 9911 --quiet $accounts >validator.log 2>&1 & validator=$!
(cd "$here/../.." && SUPABASE_URL= SUPABASE_SECRET_KEY= SOLANA_RPC_DEVNET=http://localhost:8999 exec ../../node_modules/.bin/next dev -p 3010) >api.log 2>&1 & api=$!
# The ledger holds a socket that breaks `vercel deploy`, so it goes when the run ends.
trap 'kill $validator $api 2>/dev/null || true; wait $validator 2>/dev/null || true; rm -rf "$here/.run/ledger"' EXIT
for _ in $(seq 60); do curl -sf localhost:3010/api/rates >/dev/null && curl -sf localhost:8999/health >/dev/null && break; sleep 1; done
sleep 8
node --no-deprecation ../payments.cjs
