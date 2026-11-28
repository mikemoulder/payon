# PayOn

Accept Solana payments at the counter and online, then manage both channels from one Android merchant account. Customers pay with a Pollar wallet created from their email, or from any Solana wallet through Solana Pay. The product is designed to offer bank withdrawals where an eligible Pollar route is available.

The first implementation supports USDC on Solana devnet. It includes hosted checkout, the Android merchant ledger, fixed-amount QR codes, printable store signs, and a server-side storefront SDK. A checkout becomes paid after the backend verifies a finalized transfer and records it once.

## How customers pay

**Printed store sign.** The sign's QR code holds only the store's Solana wallet address. A customer scans it with any Solana wallet, chooses USDC or SOL, enters the amount and sends. The backend scans the merchant wallet and its USDC account for finalized incoming transfers and lists each one in the merchant app under "Paid to your wallet", with the amount actually received, the token, the sender and an explorer link. These payments have no order to match, so the merchant sees exactly what arrived. The sign also prints the store's payment page link for customers without a wallet app, which opens a checkout that can be paid with Pollar.

**Checkouts.** A fixed-amount counter QR, the store payment page and a storefront order each create a checkout for an exact USDC amount. Every checkout offers two ways to pay.

- **Pollar.** The buyer signs in once with Pollar and approves the transfer from their Pollar wallet. No wallet app is needed. The server checks that the email matches exactly one Pollar user who owns that wallet before reserving the payment.
- **Any Solana wallet.** The server reserves a unique Solana Pay reference key for the checkout. The page shows a `solana:` transfer request as a QR code and as an "Open in wallet" link. Phantom, Solflare, Backpack and other Solana Pay wallets prefill the recipient, amount and devnet USDC mint. No buyer sign-in is needed. The server finds the transaction by its reference, then checks for one exact USDC credit to the merchant's token account, signed by the paying wallet, before marking the checkout paid.

A checkout holds one payment attempt at a time, so a buyer cannot pay the same checkout through both methods at once. Transfers that carry the reference but do not match exactly, such as a wrong amount, go to review.

## Demo store

Tollmark is a demo clothing store (`apps/shop`, port 3002) that sells four garments and checks out through the storefront SDK. Its Buy button creates the checkout on the shop's server, and its order page marks an order packed once PayOn reports it paid. Tollmark is also a PayOn merchant that anyone can open: on the dashboard's sign-in page, **Open the demo store** signs in without an email code. Its withdrawals run through Pollar like any store's: the demo store's wallet signs in to Pollar as an external Solana wallet whose key stays on PayOn's server, which signs only that wallet's Sign In With Solana message and transfers of up to 5 devnet USDC from its USDC account (20 USDC an hour). So a visitor can sell USDC through Pollar's bank flow (a simulated payout on Pollar's test environment) or send USDC to an address. The server refuses to replace the demo store's key or link another wallet.

To set it up, set `DEMO_MERCHANT_EMAIL` and `NEXT_PUBLIC_DEMO_STORE=true` in `apps/web/.env.local`, then run `npm run seed:demo` once. It creates the demo user, a devnet settlement wallet (its key kept outside the repo) and the merchant, and writes the store key into `apps/shop/.env.local`. Start the shop with `npm run dev:shop`.

## Run locally

Use Node.js 22.13 or newer and install dependencies from the workspace root.

```sh
npm ci
npm run dev
```

The homepage at `/` is a static page built with the taste-skill kit (`apps/web/public/index.html`). Open `/preview` to see the checkout with example data. To accept a real devnet payment, configure the services below before opening `/dashboard`.

1. Apply [the checkout SQL migration](supabase/migrations/202611270001_verified_checkout.sql) , [the Solana Pay migration](supabase/migrations/202611270002_solana_pay_reference.sql) and [the wallet deposits migration](supabase/migrations/202611270003_wallet_deposits.sql), in that order, to a dev Supabase project. Set the email login template to display `{{ .Token }}` for code-based sign-in.
2. Create a **Test** Pollar app with Solana enabled and register the hosted checkout origin. Enable email sign-in and provision separate merchant and buyer wallets. Fund the buyer with devnet USDC. Configure fee sponsorship or fund the payer with devnet SOL for fees, depending on your Pollar settings. [Pollar quickstart](https://docs.pollar.xyz/docs/getting-started/quickstart) · [Solana support](https://docs.pollar.xyz/docs/core-concepts/chain-support)
3. Fill in the relevant values from [.env.example](.env.example) in `apps/web/.env.local` and `apps/merchant/.env.local`. Use the same Supabase project in both. Keep backend secrets in the web app. Use a reachable HTTPS checkout URL for Android and set `APP_ORIGIN` to that same public origin when deploying.
4. Open `/dashboard` and choose **Continue with Pollar**. Pollar is the only sign-in: the backend verifies the Pollar access token with Pollar's `POST /v1/tokens/verify`, then finds or creates the Supabase user with that verified email and starts its session without sending a second email. Create a merchant account. The store key appears once. In a separate browser profile, complete a test payment with a different buyer identity and check the verified receipt in the dashboard. The dashboard shows balances, 30 days of verified receipts per day and per channel (`GET /api/v1/merchant/analytics`), every payment, the store sign and the checkout SDK.
5. To reconcile a closed checkout, periodically call `/api/internal/reconcile` with `Authorization: Bearer <CRON_SECRET>` from the host’s scheduler. The code includes bounded reconciliation and no scheduler is provisioned by default.

For Android setup and device checks, see [the merchant app README](apps/merchant/README.md).

## Storefront SDK

Call the SDK from the store server. The amount is a string in USDC base units, and the order ID should provide a stable creation key.

```ts
import { MerchantCheckout } from "@devpack/checkout-sdk";

const checkout = new MerchantCheckout(process.env.CHECKOUT_ORIGIN!, process.env.STORE_KEY!);
const { payment, checkoutUrl } = await checkout.createPayment({
  amount: "12500000",
  orderReference: "shop-order-104",
  idempotencyKey: "shop-order-104:create",
});

// Redirect the buyer to checkoutUrl. Read this status from your store's server.
const status = await checkout.getPayment(payment.id);
```

Fulfill an order once after its state is `paid`. A buyer redirect indicates navigation only. The package is available in this workspace for integration development. The full guide, with the HTTP API, statuses and errors, is served at `/docs`.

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

## Verification

```sh
npm run typecheck
npm test
npm run build
```

The tests exercise on-chain proof matching, Postgres invariants and row security, signer challenges, the storefront client contract, and the MCP tools (protocol handling, idempotent job checkouts, scoping and the service catalog). Bank withdrawals, SOL conversion, and an authenticated Pollar transfer in a configured app remain separate integration milestones.

## Project documents

- [Product plan](PRODUCT_PLAN.md) covers the merchant app, printed payment QR, online checkout SDK, conversion, and cash-out.
- [Architecture](ARCHITECTURE.md) describes wallet ownership, payment reconciliation, API boundaries, failure handling, and implementation order.
