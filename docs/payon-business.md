# PayOn

PayOn is one merchant account for taking Solana payments at the counter, online and from AI agents. A shop prints a QR sign or charges from its Android phone, an online store creates checkouts with an npm package, and an agent sells a service through an MCP server. Every one of those payments lands in the same ledger, and none of them counts as paid until PayOn has found a finalized Solana transfer that matches it exactly. Buyers pay with a Pollar wallet they get from their email, or with any Solana wallet. Merchants cash out to a bank through Pollar.

It runs on Solana devnet with test USDC, and Pollar's test environment simulates the bank payout.

| | |
| --- | --- |
| **Website and merchant dashboard** | https://getpayon.vercel.app (choose **Open the demo store** on the sign-in page) |
| **Android merchant app** | [Download the APK](https://github.com/mikemoulder/payon/releases/download/v0.1.0/payon-0.1.0.apk) ([release notes](https://github.com/mikemoulder/payon/releases/tag/v0.1.0)) |
| **Demo online store (Tollmark)** | https://tollmark-shop.vercel.app |
| **Checkout SDK** | [`payon-checkout`](https://www.npmjs.com/package/payon-checkout) on npm |
| **Printable counter sign** | https://getpayon.vercel.app/print/tollmark |
| **AI agent endpoint** | `https://getpayon.vercel.app/mcp` |

## How we used the stack

### Pollar

Pollar is PayOn's identity, wallet and cash-out layer. Every account, every merchant wallet, the buyer wallet flow, the withdrawal flow and the customer wallet page run on it.

**Accounts and sign-in** (`apps/web/src/components/auth.tsx`, `apps/merchant/app/sign-in.tsx`, `apps/web/src/server/pollar-session.ts`)
- Pollar is the only sign-in, on the web and on Android. PayOn drives Pollar's headless email flow with `@pollar/core`: `beginEmailLogin()`, `sendEmailCode()`, `verifyEmailCode()`, `cancelLogin()`, and `getAuthState()` / `onAuthStateChange()` to follow it. Pollar's error codes (wrong code, expired, origin not allowed) are shown in plain words.
- Only a session Pollar has revalidated (`verified: true`) is used. Its access token goes to PayOn's server, which checks it with Pollar's Server API, `POST /v3/tokens/verify`, before creating or opening the PayOn account for that verified email. Pollar sign-in is the sign-up.
- Signing out also calls Pollar's `logout()`, so the next person at the counter starts fresh.

**Merchant wallets** (`apps/web/src/server/checkout.ts`)
- Pollar creates each merchant's Solana wallet on first sign-in; that wallet is the store's settlement wallet.
- Before a store is created or a buyer's wallet is trusted, the server looks the user up with Pollar's Server API, `GET /v3/users?q=<email>`, and requires exactly one Pollar user with that email who owns exactly that Solana wallet. A wallet address sent by a browser is never trusted alone.

**Paying a checkout with Pollar** (`apps/web/src/components/checkout.tsx`)
- The buyer signs in with an email and sees their Pollar wallet and USDC balance. When the balance covers the order, **Pay** calls `sendPayment({ chain: "SOLANA", destination, mint, amount })` with the recipient, devnet USDC mint and exact amount the server reserved. The returned signature is stored before verification, so an interrupted page can recover the payment.
- When the balance is short, the page offers Pollar's on-ramp (`openRampModal()`, "Buy USDC with Pollar"), the wallet's receive screen (`openReceiveModal()`) and the Circle devnet faucet.

**The customer's wallet** (`apps/web/src/components/customer-wallet.tsx`, `/wallet`)
- Pollar is an embedded wallet with no app of its own, so PayOn gives customers a page to manage it outside any checkout: balance, address, `openRampModal()` (add USDC), `openReceiveModal()`, `openSendModal()`, `openTxHistoryModal()`, and `openRecoveryModal()` to add a passkey or recovery email or export the recovery phrase for Phantom or Solflare.

**Withdrawals** (`apps/web/src/components/dashboard.tsx`, Withdraw)
- **To bank:** Pollar's ramp widget (`openRampModal()`). PayOn first lists Pollar's sell routes with `getRampRoutes("OFFRAMP")` and offers only those that sell the devnet USDC customers pay in (Argentina, Colombia, Peru and the United States on this app); the rate, fees, identity check and bank details are Pollar's screens.
- **To an address:** Pollar's send screen (`openSendModal()`).
- **History:** Pollar's ramp orders (`listRampOrders()`, with `rampOrderReceive()` for the payout amount), next to the sales they came from.
- Funds leave only the store's own Pollar wallet: Withdraw refuses when the signed-in Pollar wallet is not the store's settlement wallet.

**The shared demo store** (`apps/web/src/components/auth.tsx`, `apps/web/src/server/demo-wallet.ts`)
- So that anyone can try a real withdrawal, the demo store's wallet is connected to Pollar as an **external Solana wallet** through a custom `WalletAdapter` (`connect`, `signIn` with Sign In With Solana, `signMessage`, `signSolanaTransaction`). Its key stays on PayOn's server, which signs only a Sign In With Solana message for PayOn's or Pollar's domain and transfers of up to 5 devnet USDC from its own USDC account, 20 USDC an hour.
- Building this, we found that `@pollar/core` 0.12.0 decoded the ramp leg's hex transaction as base64 before handing it to an external wallet. We reported it; Pollar fixed it in 0.12.1-rc.30 (`signSolanaTransaction` now takes hex or base64 and answers in kind), and PayOn moved to that release and dropped its workaround.

**Feature discovery** (dashboard → Developers)
- A probe of what this Pollar app offers in a country: `getRampRoutes()` both ways with their token addresses, `getKycProviders()`, `getCardProviders()` and `getEarnProviders()`. We used it to pick the corridors to turn on in Pollar's dashboard.

**Android** (`apps/merchant/features/merchant/pollar.ts`, `pollar-fetch.ts`)
- One `PollarClient` per app with Pollar's Expo SecureStore adapter (`@pollar/core/adapters/expo`) for the session and DPoP key, and the runtime polyfills Pollar's DPoP proofs need on Hermes.
- Two fixes for Pollar on React Native, both on requests to Pollar's API only: Expo's own `fetch` returns responses that fail the SDK's `instanceof Response` check, so each response is rebuilt as a global `Response`; and a native request carries no `Origin`, which Pollar refuses (`ORIGIN_NOT_ALLOWED`), so the app sends PayOn's own origin.

**Configuration**
- Publishable `pub_testnet_` keys on clients, the `sec_testnet_` key only on the server. Allowed origins: the live site. Ramp corridors turned on in Pollar's dashboard for Solana USDC bank transfers. Pollar paid the network fee on the ramp transfers.

### Solana

- **Verification** (`apps/web/src/server/verify-transfer.ts`, `checkout.ts`): a checkout is paid only for a finalized, successful transaction with exactly one top-level `transferChecked` of the devnet USDC mint, for the exact amount, into the merchant's canonical associated token account, signed by the reserved payer, with matching token balance changes. A signature maps to one checkout. Anything that does not match goes to review, never to paid.
- **Solana Pay** (`apps/web/src/server/solana-pay.ts`): every any-wallet checkout reserves a fresh reference key and shows a `solana:` transfer request (recipient, amount, USDC mint, reference) as a QR and a link. PayOn finds the payment with `getSignaturesForAddress` on the reference, so Phantom, Solflare and Backpack work without a sign-in.
- **Store sign deposits** (`apps/web/src/server/deposits.ts`): payments sent straight to the settlement wallet from the printed sign are found by scanning the wallet and its USDC account and recorded once, with the amount Solana actually credited.
- **Demo wallet signing**: versioned transactions are decompiled (with address lookup tables) and checked instruction by instruction before the server signs.
- **Android**: `@solana/kit` and `@solana-program/token` build the top-up transfer (idempotent associated token account creation and one `transferChecked`).
- **RPC care**: reads use finalized commitment and fetch one transaction at a time, because the public devnet RPC rate-limits batches.

### Solana Mobile

- The Android app was scaffolded from the official Solana Mobile Expo template and keeps its Seeker Connect provider for Mobile Wallet Adapter.
- **Connect and sign a message**: *Link your Solana wallet* connects the phone's wallet and signs a single-use, short-lived challenge from PayOn's server, which verifies and consumes it.
- **Sign a transaction**: *Top up* builds a devnet USDC transfer from the phone's wallet to the store's Pollar wallet; the wallet signs it through Mobile Wallet Adapter and PayOn submits it to devnet. After a wallet hands back control, the app waits until it is in the foreground before going online, since phones block a background app's network.
- A native Android app for a counter: charge screen with a keypad and a live QR, haptics only on a verified payment, Realtime updates.
- Release-ready for the Solana dApp Store: an EAS `dappstore` profile builds a signed release APK, and `apps/merchant/store/` holds the 512 px icon and the 1200x600 banner. [Terms](https://getpayon.vercel.app/terms) and [privacy](https://getpayon.vercel.app/privacy) are public.

### Supabase

- **Auth**: one Supabase session per PayOn account, started on the server after the Pollar token is verified (an admin-generated, single-use sign-in token redeemed server-side, so no second email is sent). The Android app keeps its session in SecureStore, and opens the website as the same account with a one-time sign-in code in the URL fragment.
- **Postgres**: merchants, payments, payment attempts, verified transfers, wallet challenges and links, wallet deposits and scan cursors, the demo store's withdrawal ledger and the demo shop's orders ([migrations](supabase/migrations)).
- **Invariants in SQL functions**: `create_checkout`, `reserve_checkout`, `confirm_checkout`, `reserve_reference_checkout`, `confirm_reference_checkout`, `review_checkout`, `abandon_checkout_attempt`, `complete_wallet_link` and `reserve_demo_withdrawal` hold the rules (one open attempt per checkout, one checkout per signature, an unpaid attempt released only after expiry, single-use challenges, the hourly demo limit) in one transaction each.
- **Row-level security**: merchants read only their own rows; server-only tables are closed to clients.
- **Realtime**: `payments` and `wallet_deposits` are in the Realtime publication; the Android app listens for its merchant's changes and reloads the verified ledger.

## Proven on devnet

- Storefront SDK order, 7.20 USDC, packed once: [transaction](https://explorer.solana.com/tx/2T8X8kKWHtzkouTzc7SNdpoWEaTE234DpNtTHg96rJSQqgZZhDHGonQnxbn37JjDG361CgqKDYg5ufH53eof8n6N?cluster=devnet)
- Tollmark order paid with **Pay with Pollar** on the live checkout: email sign-in through Pollar Auth, the buyer's Pollar wallet, `sendPayment` and Pollar's confirmation, 7.20 USDC; the order turned paid only after finality: [transaction](https://explorer.solana.com/tx/3R7DgsU637qcNoGYoXZCXFV9tpPXTXRo31hKvRq9Kp24q9E84ecZpSzEUxdrwy3FiYYsLNacAezFp2LBxpvsKxNz?cluster=devnet)
- Phone wallet (Solflare) paying a checkout's Solana Pay QR, 9.80 USDC: [transaction](https://explorer.solana.com/tx/22KuQoKDX9ejypGmSuzQs9K9RvnQwXX4HsjdwmrXT71UM483AFEUSvW2U2x9XiNMzuJ41puiHjMqDgzsCf6jSQvc?cluster=devnet)
- Any-wallet checkout found by its Solana Pay reference, 1 USDC: [transaction](https://explorer.solana.com/tx/2Vyt7pN233BfaLfP5rVcmucKXHjAZZ7RBGC9djJNXdp7pcrmZTKfkm7WbEm6FdpyvFRYU3Smph3bJpjukXB4JCe1?cluster=devnet)
- AI agent job paid and delivered once (MCP), 0.10 USDC; rerunning the job returned the stored result with no second charge: [transaction](https://explorer.solana.com/tx/3mYjiTHwKK2LPEXyY9d2MQ1h1L7AYtXdyyaEK4v7rY9xPCkJjEG1Vi1LFUwFcvFaqYtVoJGFpiJjRSSo5MCYfCMz?cluster=devnet)
- AI agent job on the live MCP server (`getpayon.vercel.app/mcp`), paid by a Solana Pay wallet, 0.10 USDC; the agent delivered only after PayOn verified it, and a rerun returned the stored report: [transaction](https://explorer.solana.com/tx/4jdnM1jU5JfboMZzAosYaeVSANHoDCGkzZRQ96WXxp89GwpaAMrJz31mTCmQnxJfCyEc1FQSj23cgVMD42JKR98D?cluster=devnet)
- Android top up signed through Mobile Wallet Adapter (Solflare on a phone), 1 USDC: [transaction](https://explorer.solana.com/tx/2NvVK8NBMGvqGA6xumahFKLkRDWTJufLZsa3nbvvTwkhcVbwfPw2iL1AMhhLgdA53SsgpKTkUh7LA7RwBrAqarvU?cluster=devnet)
- Pollar bank withdrawal from a merchant's Pollar wallet, 2 USDC sold for a simulated 1.86 USD: [transaction](https://explorer.solana.com/tx/31sQt8vx8YyS5Bnps5Zcc5G4PFgULuEPLTjp4tE75d3iFoEKyEeaMEtpwZU1G6T81YFT6YpKioyBWt6Hs4WdBpMz?cluster=devnet)
- Pollar bank withdrawal from the demo store's external wallet, 2 USDC: [transaction](https://explorer.solana.com/tx/2jZ4yJVynEoUudUDfKAWtNUPzWWe3YNVWeTdh8VtvLsNEpKfzSehLDY2w7M3sXhhd8TQPeWZmxoozizkXm3L4xwj?cluster=devnet)
- Pollar bank withdrawal from the demo store on `@pollar/core` 0.12.1-rc.30 (after Pollar's fix for external Solana wallets), 2 USDC sold, "Transfer completed": [transaction](https://explorer.solana.com/tx/67gss8MYrJaJb4Y11oCeK8gCwwX8dyasqJDvDg7gJTFkA7pgrH2AKYyW12cs6aRFY6TghnhhPX3TuxqRBLX6D96M?cluster=devnet)
- Pollar send to an address from the demo store, 0.5 USDC: [transaction](https://explorer.solana.com/tx/4DHGTx4sCuFeo4Dnj2HFXMPvSUnnNGgFXrgFpMZxxMt8A95VojRKkbZoTpixd5LvPaTrDcmRFKkGgJdrjreqjax?cluster=devnet)

## Try it

1. Install [the APK](https://github.com/mikemoulder/payon/releases/download/v0.1.0/payon-0.1.0.apk) on an Android phone with Solflare, Phantom or Backpack set to devnet, and choose **Open the demo store** (or sign in with your email through Pollar).
2. Charge an amount and pay the QR from another wallet, or buy something at https://tollmark-shop.vercel.app; the sale turns paid in the app once Solana finalizes it.
3. **Top up** and **Link your Solana wallet** run the Mobile Wallet Adapter flows. Topping up needs devnet USDC ([faucet.circle.com](https://faucet.circle.com), Solana Devnet) and a little devnet SOL.
4. **Withdraw** opens Pollar's bank and send screens for the store.

## How customers pay

**Printed store sign.** The sign's QR code holds only the store's Solana wallet address. A customer scans it with any Solana wallet, chooses USDC or SOL, enters the amount and sends. The backend scans the merchant wallet and its USDC account for finalized incoming transfers and lists each one in the merchant app under "Paid to your wallet", with the amount actually received, the token, the sender and an explorer link. These payments have no order to match, so the merchant sees exactly what arrived. The sign also prints the store's payment page link for customers without a wallet app, which opens a checkout that can be paid with Pollar.

**Checkouts.** A fixed-amount counter QR, the store payment page and a storefront order each create a checkout for an exact USDC amount. Every checkout offers two ways to pay.

- **Pollar.** The buyer signs in once with Pollar and approves the transfer from their Pollar wallet. No wallet app is needed. The server checks that the email matches exactly one Pollar user who owns that wallet before reserving the payment.
- **Any Solana wallet.** The server reserves a unique Solana Pay reference key for the checkout. The page shows a `solana:` transfer request as a QR code and as an "Open in wallet" link. Phantom, Solflare, Backpack and other Solana Pay wallets prefill the recipient, amount and devnet USDC mint. No buyer sign-in is needed. The server finds the transaction by its reference, then checks for one exact USDC credit to the merchant's token account, signed by the paying wallet, before marking the checkout paid.

A checkout holds one payment attempt at a time, so a buyer cannot pay the same checkout through both methods at once. Transfers that carry the reference but do not match exactly, such as a wrong amount, go to review. A Pollar attempt also holds its wallet, store and amount, because recovery scans the buyer's history by amount. If the buyer closes Pollar's confirmation and sends nothing, the attempt is released two minutes after its checkout expires, once a search of every finalized transaction the wallet made since the attempt finds no matching transfer; the checkout then reads expired and that wallet can pay the same amount again.

## Demo store

Tollmark is a demo clothing store (`apps/shop`, live at https://tollmark-shop.vercel.app) that sells four garments and checks out through the storefront SDK. Its Buy button creates the checkout on the shop's server, and its order page marks an order packed once PayOn reports it paid. Tollmark is also a PayOn merchant that anyone can open: on the dashboard's sign-in page, **Open the demo store** signs in without an email code. Its withdrawals run through Pollar like any store's: the demo store's wallet signs in to Pollar as an external Solana wallet whose key stays on PayOn's server, which signs only that wallet's Sign In With Solana message and transfers of up to 5 devnet USDC from its USDC account (20 USDC an hour). So a visitor can sell USDC through Pollar's bank flow (a simulated payout on Pollar's test environment) or send USDC to an address. The server refuses to replace the demo store's key, and a wallet verified from the demo store's Android app is checked but not saved, so the next visitor starts fresh.

To set it up, set `DEMO_MERCHANT_EMAIL` and `NEXT_PUBLIC_DEMO_STORE=true` in `apps/web/.env.local`, then run `npm run seed:demo` once. It creates the demo user, a devnet settlement wallet (its key kept outside the repo) and the merchant, and writes the store key into `apps/shop/.env.local`. Start the shop with `npm run dev:shop`.

## Checkout SDK

Install it with `npm install payon-checkout` ([npm](https://www.npmjs.com/package/payon-checkout)); inside this repository it is the workspace package `@devpack/checkout-sdk`. Call it from the store server. The amount is a string in USDC base units, and the order ID should provide a stable creation key.

```ts
import { MerchantCheckout } from "payon-checkout";

const checkout = new MerchantCheckout(process.env.CHECKOUT_ORIGIN!, process.env.STORE_KEY!);
const { payment, checkoutUrl } = await checkout.createPayment({
  amount: "12500000",
  orderReference: "shop-order-104",
  idempotencyKey: "shop-order-104:create",
});

// Redirect the buyer to checkoutUrl. Read this status from your store's server.
const status = await checkout.getPayment(payment.id);
```

Fulfill an order once after its state is `paid`. A buyer redirect indicates navigation only. The full guide, with the HTTP API, statuses and errors, is served at `/docs`.

## AI agents (MCP)

An agent that sells a service charges for each job through PayOn's MCP server at `/mcp` (Streamable HTTP, stateless, protocol 2025-11-25, 2025-06-18 or 2025-03-26). It authenticates with the store key as a Bearer token and has two tools.

- `create_checkout` takes a `service_id` and the agent's own `job_id`, and returns the hosted checkout link for the buyer. The price comes from the operator's `AGENT_SERVICES` setting, never from the agent. The job ID is the creation key, so a retry returns the same checkout.
- `get_checkout_status` returns the verified status, `deliver: true` only once a finalized, exact USDC transfer is recorded, and the receipt with the transaction signature and explorer link. While a payment is unresolved, each call runs one throttled on-chain check, so the status advances without a scheduler.

```sh
claude mcp add --transport http payon https://<your PayOn origin>/mcp \
  --header "Authorization: Bearer $PAYON_STORE_KEY"
```

`apps/agent-example` is a working agent built on the official MCP TypeScript SDK. It sells a `wallet-report` service: it creates the checkout for a job, prints the link for the buyer, polls the status with backoff, and runs the report from finalized devnet state only once the payment is verified. Each job's result is stored once and returned on later runs.

```sh
PAYON_MCP_URL=http://localhost:3000/mcp PAYON_STORE_KEY=store_... npm run agent:example -- <wallet address>
```

Agent checkouts appear in the merchant ledger as "Agent job". Replacing the store key in the dashboard revokes the old key for both the SDK and agents. Status lookups only return agent checkouts of the calling store.

## Run locally

Use Node.js 22.13 or newer and install dependencies from the workspace root.

```sh
npm ci
npm run dev
```

The homepage at `/` is a static page built with the taste-skill kit (`apps/web/public/index.html`). Open `/preview` to see the checkout with example data. To accept a real devnet payment, configure the services below before opening `/dashboard`.

1. Apply [the checkout SQL migration](supabase/migrations/202611270001_verified_checkout.sql), [the Solana Pay migration](supabase/migrations/202611270002_solana_pay_reference.sql), [the wallet deposits migration](supabase/migrations/202611270003_wallet_deposits.sql) and [the hosted state migration](supabase/migrations/202611280004_hosted_state.sql), in that order, to a dev Supabase project. Set the email login template to display `{{ .Token }}` for code-based sign-in.
2. Create a **Test** Pollar app with Solana enabled and register the hosted checkout origin. Enable email sign-in and provision separate merchant and buyer wallets. Fund the buyer with devnet USDC. Configure fee sponsorship or fund the payer with devnet SOL for fees, depending on your Pollar settings. [Pollar quickstart](https://docs.pollar.xyz/docs/getting-started/quickstart) · [Solana support](https://docs.pollar.xyz/docs/core-concepts/chain-support)
3. Fill in the relevant values from [.env.example](.env.example) in `apps/web/.env.local` and `apps/merchant/.env.local`. Use the same Supabase project in both. Keep backend secrets in the web app. Use a reachable HTTPS checkout URL for Android and set `APP_ORIGIN` to that same public origin when deploying.
4. Open `/dashboard` and choose **Continue with Pollar**. Pollar is the only sign-in: the backend verifies the Pollar access token with Pollar's `POST /v3/tokens/verify`, then finds or creates the Supabase user with that verified email and starts its session without sending a second email. Create a merchant account. The store key appears once. In a separate browser profile, complete a test payment with a different buyer identity and check the verified receipt in the dashboard. The dashboard shows balances, 30 days of verified receipts per day and per channel (`GET /api/v1/merchant/analytics`), every payment, the store sign and the checkout SDK.
5. To reconcile interrupted checkouts and scan store wallets, call `/api/internal/reconcile` every few minutes with `Authorization: Bearer <CRON_SECRET>`. [scripts/reconcile.sh](scripts/reconcile.sh) does it from any scheduler; the live deployment runs it from cron every 5 minutes.

For Android setup and device checks, see [the merchant app README](apps/merchant/README.md).

## Deployment

Both sites run on Vercel's free plan from this repository: project roots `apps/web` and `apps/shop`, with the variables from [.env.example](.env.example) and [apps/shop/.env.example](apps/shop/.env.example). `APP_ORIGIN` is the public URL, which must also be in the Pollar app's allowed origins. The shop keeps its orders in Postgres when `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set. The Android APK is built with EAS (`eas build -p android --profile preview` in `apps/merchant`; `dappstore` builds the release APK for the Solana dApp Store).

## Verification

```sh
npm run typecheck
npm test
npm run build
```

The tests exercise on-chain proof matching, Postgres invariants and row security, signer challenges, the demo wallet's signing limits, the storefront client contract, and the MCP tools (protocol handling, idempotent job checkouts, scoping and the service catalog). `npm run test -w @devpack/merchant` covers the Android ledger, keypad, top-up transaction and Pollar request handling. SOL-to-USDC conversion is not built yet.

## Project documents

- [Product plan](PRODUCT_PLAN.md) covers the merchant app, printed payment QR, online checkout SDK, conversion, and cash-out.
- [Architecture](ARCHITECTURE.md) describes wallet ownership, payment reconciliation, API boundaries, failure handling, and implementation order.
- [Terms](https://getpayon.vercel.app/terms) and [privacy](https://getpayon.vercel.app/privacy).
