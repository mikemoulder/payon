# PayOn for Android

This app was scaffolded with the official [Solana Mobile Expo Kit Minimal template](https://solana.com/developers/templates/expo-kit-minimal) and keeps its Seeker Connect provider (Mobile Wallet Adapter) for devnet.

## What it does

- **Sign in** with a Pollar email code (`@pollar/core`), or open the shared demo store.
- **Home**: USDC and SOL balance, a seven-day chart, recent verified sales, and quick actions.
- **Charge**: a keypad that creates a checkout and shows its QR; the screen turns *Paid* only after PayOn verifies the transfer on Solana.
- **Activity and receipts**: every sale grouped by day and filtered by channel, each traced to its transaction signature.
- **Top up**: a devnet USDC transfer from the wallet on the phone into the store's Pollar settlement wallet. The wallet signs it through Mobile Wallet Adapter and the app submits it to devnet.
- **Link your Solana wallet**: signs a single-use challenge from PayOn's server to prove the wallet is yours. The shared demo store verifies the signature without saving the wallet.
- **Withdraw**: opens the website's Withdraw view as this account through a one-time sign-in code, since Pollar's ramp screens run on the web.

## Configuration

Set these in `apps/merchant/.env.local` for development, or as EAS environment variables for builds:

```sh
EXPO_PUBLIC_APP_ORIGIN=https://getpayon.vercel.app
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
EXPO_PUBLIC_POLLAR_PUBLISHABLE_KEY=   # a pub_testnet_ key only
EXPO_PUBLIC_DEMO_STORE=true
```

Pollar refuses requests without an allowed origin, so the app sends `EXPO_PUBLIC_APP_ORIGIN` on its Pollar requests; that origin must be in the Pollar app's allowed origins.

## Build and run

```sh
npm run dev:merchant                                        # Metro for a development build
npx eas-cli build -p android --profile development           # dev client APK
npx eas-cli build -p android --profile preview               # standalone APK
npx eas-cli build -p android --profile dappstore             # release APK for the Solana dApp Store
npm run test -w @devpack/merchant
```

`store/` holds the dApp Store icon and banner, rendered by `scripts/brand-assets.mjs`.

See the [workspace README](../../README.md) for the web app, database and deployment.
