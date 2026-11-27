# Merchant for Android

This app was scaffolded with the official [Solana Mobile Expo Kit Minimal template](https://solana.com/developers/templates/expo-kit-minimal). It retains the native Seeker Connect provider for devnet.

Install dependencies from the workspace root. Fill in `EXPO_PUBLIC_APP_ORIGIN`, `EXPO_PUBLIC_SUPABASE_URL`, and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `apps/merchant/.env.local`. Use an HTTPS checkout origin reachable from the device. Follow the [Solana Mobile Android setup](https://docs.solanamobile.com/get-started/react-native/quickstart) for the Android SDK and wallet.

```sh
npm run dev:merchant
npm run android -w @devpack/merchant
```

On the device, sign in to a configured merchant account, create and share a counter QR, then link a Solana wallet. Verify that canceling the wallet prompt leaves the wallet unlinked and that signing a fresh challenge updates the linked address. Use the checkout application for Pollar wallet onboarding and to create the merchant account.

See the [workspace setup](../../README.md) for the web app, database, and integration checks.
