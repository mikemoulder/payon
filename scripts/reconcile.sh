#!/bin/sh
# Calls PayOn's reconciler once: it rechecks open payment attempts against Solana and scans store
# wallets for deposits. Run it from any scheduler (cron, systemd timer, CI) every few minutes.
# Reads RECONCILE_URL and CRON_SECRET from the file in $PAYON_RECONCILE_ENV
# (default ~/.config/payon/reconcile.env), which should be readable only by its owner.
set -eu
env_file="${PAYON_RECONCILE_ENV:-$HOME/.config/payon/reconcile.env}"
[ -r "$env_file" ] || { echo "missing $env_file" >&2; exit 1; }
. "$env_file"
: "${RECONCILE_URL:?set RECONCILE_URL in $env_file}" "${CRON_SECRET:?set CRON_SECRET in $env_file}"
printf 'Authorization: Bearer %s\n' "$CRON_SECRET" | curl -fsS --max-time 60 -X POST -H @- "$RECONCILE_URL"
echo
