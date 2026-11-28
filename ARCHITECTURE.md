# PayOn architecture

**Status.** The product in [PRODUCT_PLAN.md](PRODUCT_PLAN.md) has a first devnet USDC implementation. The sections below describe the target design. Checkouts reserve an attempt, validate finalized transfers, and record paid receipts atomically. Buyers can pay through Pollar or from any Solana wallet through a Solana Pay reference. The current database is dedicated to devnet and uses signed checkout tokens, a stored store-key digest per merchant, and an external-wallet link separate from the Pollar settlement address. The agent MCP server runs at `/mcp` with two tools; provider-backed conversion and bank payouts are planned. The first authenticated Pollar payment remains unverified. See [README.md](README.md) for the running routes and setup.

**Assumptions.** One merchant owner per account to start, one Solana settlement wallet per merchant and environment, USDC-denominated sales, and one verified cash-out market for the first launch. The team size and hosting account are open.

## System layout

Use one TypeScript workspace with an Expo native Android app, a Next.js app for hosted checkout and backend routes, a small storefront SDK, and Supabase for data, application authentication, and Realtime. Deploy the checkout, APIs, and planned MCP route together. Use the official Solana Mobile Expo template. A single periodic reconciler can run inside the web deployment through an authenticated scheduled route. It is needed for pending attempts, interrupted browsers, and provider orders that finish after a request ends.

```mermaid
flowchart LR
    Store[Online store or service agent]
    Phone[Android merchant app and MWA]
    Pay[Hosted checkout from store or QR]
    API[Next.js API, MCP, and reconciliation]
    DB[Supabase Auth, Postgres, and Realtime]
    Pollar[Pollar SDK, Server API, and ramps]
    Chain[Solana RPC and on-chain transfers]

    Store -->|SDK or MCP creates and checks payment| API
    Store -->|open checkout| Pay
    Phone -->|create counter sale or QR sign| API
    Phone -->|QR opens checkout| Pay
    Pay -->|create attempt and report signature| API
    Pay -->|sign in and pay| Pollar
    Phone -->|merchant wallet and bank withdrawal| Pollar
    Pollar -->|submit transfers| Chain
    API -->|verify transactions| Chain
    API -->|wallet lookup and status reconciliation| Pollar
    API -->|authorize and persist| DB
    DB -->|merchant-scoped updates| Phone
```

| Proposed path | Owns |
| --- | --- |
| `apps/merchant` | Android onboarding, balance, activity, payment collection, PDF sharing, wallet linking, and withdrawal UI. |
| `apps/web` | Merchant payment pages, hosted checkout, sample storefront, API and MCP routes, verification, and reconciliation. Keep payment rules in server modules shared by routes and scheduled work. |
| `packages/checkout-sdk` | Server-only API client for checkout creation and status. Browser integration opens a hosted URL and uses a return URL for navigation. |
| `packages/contracts` | Runtime-validated request and response schemas, amount and asset definitions, enums, and sanitized test fixtures. Register the shared contracts before parallel work starts. |
| `supabase/migrations` | Schema, constraints, permissions, RLS policies, and Realtime publications or private channels. |

Pollar controls embedded wallet creation and signing under the configured custody model. Solana determines which transfers settled and what assets a wallet holds. Supabase records what each verified transfer means for a merchant, including order references, notes, and provider payout status. Keep merchant and buyer Pollar sessions scoped to their respective clients. [Pollar chain support](https://docs.pollar.xyz/docs/core-concepts/chain-support) · [Supabase Realtime](https://supabase.com/docs/guides/realtime)

## Identity and wallets

- **Single sign-in.** Pollar is the only login on the web. The page wraps Pollar's pluggable storage adapter to read the access token Pollar persists, and posts it once to `POST /api/v1/auth/pollar`. The backend verifies it with Pollar's `POST /v1/tokens/verify` (same app, testnet, verified email), finds or creates the Supabase user with that email, and redeems a server-generated one-time token for a Supabase session that the page installs. No Supabase email is sent. Pollar's server user API provisions Stellar wallets only, so Solana wallets still come from the Pollar login itself.
- **Merchant identity.** Supabase Auth owns app identity and merchant access. Provision a Solana wallet through Pollar using a verified email-code session. The backend resolves the Pollar SDK user via the authenticated Server API and checks the exact verified identity, a unique user match, and the eligible Solana wallet before linking it. Record the provider user ID and address per environment. Confirm the provider lookup behavior in the integration spike. Ambiguous identities require manual verification before activation. Recheck the provider binding for a wallet change and audit the change.
- **Buyer identity.** Maintain a checkout session bound to the payment and a server-verified Pollar payer identity. First test whether Pollar offers a supported server-verifiable proof. The baseline uses a verified Supabase email session plus the same verified Pollar email identity, resolved by the backend with an exact match. Persist only the scoped payer identifier and address needed for reconciliation. The buyer can reuse both sessions across orders. A browser-reported wallet address alone is insufficient to bind a payer.
- **Any-wallet buyer.** A buyer who chooses another Solana wallet needs no PayOn or Pollar session. The checkout token authorizes a Solana Pay attempt that binds a random reference public key instead of a payer. The wallet adds the reference to its transfer, and the payer is recorded from the verified transaction's signing token authority.
- **Merchant Android signing.** Link an external Solana wallet using MWA and a single-use, short-lived, server-issued challenge bound to merchant, wallet, environment, and purpose. Verify and consume it atomically. If the track requires a transaction signature, support a merchant-authorized transfer from that linked wallet into the merchant’s Pollar wallet and verify the resulting Solana transaction. That flow is separate from checkout settlement.
- **Secrets.** Use publishable Pollar credentials on the client and SecureStore for the native session. Keep Pollar secret keys, store SDK secrets, privileged Supabase credentials, and RPC credentials server-side. No product backend component holds a merchant or buyer private key. [Pollar keys](https://docs.pollar.xyz/docs/getting-started/api-keys) · [Pollar Server API schema](https://server.api.pollar.xyz/openapi.v3.json) · [Mobile Wallet Adapter signing](https://docs.solanamobile.com/get-started/react-native/quickstart)

## Checkout and payment verification

1. **Create.** A store’s server, the Android app, or the agent MCP route creates a checkout with an amount in USDC minor units, merchant, environment, channel, and optional order reference. The permanent QR carries an HTTPS URL with a merchant slug. Its hosted form creates a new counter checkout for each amount entered. The fixed-amount QR carries an opaque checkout token. A permanent sign never contains a signing key or a per-order credential.
2. **Reserve.** Resolve the recipient and accepted token server-side. Bind the checkout attempt to the authenticated payer, receiver, cluster, asset mint or native SOL, exact integer amount, current finalized slot and an expiry policy. Allow one unresolved attempt per checkout. For the Pollar SDK path, also allow one unresolved attempt across checkouts for a given cluster, payer, receiver, asset and amount. A conflicting checkout reports that a matching payment is already in progress. Keep the reservation until reconciliation rules allow it to be released.
3. **Send.** The hosted client calls Pollar `sendPayment()` with the server-issued destination and amount and captures the returned signature. Persist the immutable attempt before opening wallet approval. A confirmed cancellation before submission can reopen the checkout. If the outcome is unknown, keep the same attempt and recover through chain or provider history. Release it only after definitive failure or reconciliation establishes that it can no longer settle. Checkout expiry alone cannot release a potentially submitted attempt. The stable Solana `sendPayment()` shape exposes destination, amount and mint. App-supplied invoice references and idempotency keys are outside that API contract. On the any-wallet path the page shows a Solana Pay transfer request with the recipient, exact amount, devnet USDC mint and the attempt's reference. Reopening the checkout returns the same reference, so a QR already on screen stays valid.
4. **Verify.** The API treats a submitted signature as a candidate. Fetch the successful transaction on the configured cluster, check its slot and signer for the reserved attempt, and verify the supported transfer instruction, expected recipient or canonical associated token account, expected mint and exact amount. Reject conflicting or ambiguous transfers. On the Solana Pay path, list finalized signatures for the reference and require exactly one top-level transfer into the recipient's canonical token account, with the exact amount and mint, signed by its token authority, and with matching balance changes. A transaction that carries the reference but fails those checks, or a second exact payment, sends the checkout to review. Payer-history recovery for Pollar attempts skips any transaction that carries a Solana Pay reference. Wait for finality before reporting `paid` to the store. The UI can show an earlier `confirming` state with the explorer link.
5. **Commit.** Lock the payment row and save the verified transfer and paid transition in one Postgres transaction. Enforce uniqueness on `(cluster, signature)` for the initial one-transfer checkout flow and one paid transfer per checkout. Repeated verification returns the existing result. Transactions that arrive late or cannot be attributed with confidence go to review. A wallet can receive unrelated deposits, and those affect its chain balance without marking an order paid.
6. **Publish.** After the database commit, publish a merchant-scoped update or let the authorized subscription deliver the changed row. The Android app fetches fresh state on foreground and reconnect. The store backend and agent poll verified status with their scoped credentials. A checkout redirect, client response, or missed Realtime message cannot determine fulfillment.

Use canonical token mint addresses by cluster and integer base units end to end. Transport amounts as decimal strings and use `bigint` in TypeScript calculations. Start with USDC on the happy path. When SOL is offered on a USDC-priced order, reserve an expiring quote with the expected lamports and displayed conversion rate. Use a cluster-specific RPC read for verification. The reconciler scans known signatures and, when a signature was lost, narrows candidate transfers to the recorded payer, recipient, asset, amount, and slot window. Ambiguous matches require review. [Pollar send API](https://docs.pollar.xyz/docs/sdk-reference/pollar-core#pollarsendpaymentparams) · [Solana transfer reference](https://solana.com/developers/docs/tools/solana-pay/quickstart/transfer-requests) · [Solana transaction lookup](https://solana.com/docs/rpc/http/gettransaction)

## Direct wallet payments

The printed sign's QR encodes only the merchant's settlement address, so any Solana wallet can pay it in USDC or SOL for any amount. There is no checkout to attribute, so these payments are recorded as received and never matched to orders.

- **Detection.** A scan lists finalized signatures for both the settlement wallet (SOL credits) and its canonical devnet USDC account (token credits, which do not include the owner address). Each address keeps a cursor at the newest processed signature. A scan fetches at most 12 transactions per address, oldest first, and the cursor moves only after the deposits are stored, so a backlog drains over later scans and an interrupted scan repeats rather than skips.
- **Amounts.** The deposit is the balance increase Solana recorded: lamports on the wallet, or base units on the USDC account. Transactions the merchant wallet signed, failed transactions, outflows and other mints are ignored. The sender is the signer, or the USDC owner, whose balance fell the most, which skips a fee sponsor.
- **Storage and display.** `wallet_deposits` holds one row per merchant, signature and asset, readable only by the owner and published to Realtime. Activity omits deposits whose signature a checkout already verified, so a sale appears once. A failure to read deposits leaves the rest of the activity feed working.
- **Triggers.** The merchant activity request scans at most once every 15 seconds per merchant, and the scheduled reconcile route scans the three merchants scanned longest ago.
- **RPC limits.** The public devnet RPC answers batched transaction lookups above about three with HTTP 429 and retries are disabled, so all verification and scanning fetch transactions one at a time. A dedicated RPC endpoint is recommended for deployment.

## Agent payment portal

Expose one authenticated MCP server over Streamable HTTP at `/mcp` in the existing web deployment. The external agent runs the paid service and PayOn provides checkout creation and verified status. The buyer opens the existing hosted checkout and approves payment through Pollar. [MCP tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) · [MCP authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)

| MCP tool | Input | Result |
| --- | --- | --- |
| `create_checkout` | Operator-configured service ID and stable job ID | Payment ID, hosted URL, USDC amount, expiry, and current status |
| `get_checkout_status` | Payment ID | Current status, USDC amount, and finalized receipt evidence when paid |

Resolve the fixed price, merchant settlement wallet, cluster, and asset on the server. Give the merchant operator a revocable credential scoped to the devnet agent and its permitted service. Limit status access to checkouts created by that agent. Keep credentials in the MCP client’s connection configuration and grant access to those two tools only. Store a digest of the credential and exclude keys, checkout URL tokens, and buyer identity details from logs. Require client-compatible authentication before opening the hosted endpoint beyond the controlled demo environment.

Reuse the shared payment service. Add the `agent` channel to API, database, and merchant activity contracts, with the agent ID and service job reference scoped to the merchant. Use the stable job ID to derive a creation key within the agent and service scope. A retry returns the original checkout and its snapshotted price. Poll with backoff and surface the latest state when the polling window ends. An unresolved attempt stays in reconciliation even if the checkout has expired. Only a backend-verified `paid` result can unlock service delivery. The service runner stores the completed output once per job and returns it on retries. The customer approves payment in Pollar, and agent credentials are limited to checkout creation and status.

**As built (devnet).** `POST /mcp` in `apps/web` is a stateless Streamable HTTP server that answers each JSON-RPC message with one JSON response, so it needs no session store. It supports protocol versions 2025-11-25, 2025-06-18 and 2025-03-26 and offers only the two tools. The credential is the store key, sent as `Authorization: Bearer store_...`; the server keeps only its SHA-256 digest, and the store owner revokes it by replacing the key. Services come from the operator's `AGENT_SERVICES` setting, keyed by store slug, so the agent names a service and never its price. An agent checkout uses the existing `online` channel with the order reference `agent:<service>:<job>`, which is also its creation key. A retry returns the original checkout at its original price. `get_checkout_status` only sees checkouts with that prefix for the calling store, and while an attempt is unresolved each read runs one bounded on-chain check, throttled to one every three seconds per attempt, so the status advances without a scheduler. The merchant ledger on web and Android names these rows "Agent job". A dedicated `agent` channel and per-agent credentials need a schema change and remain planned. Browsers' `Origin` must match `APP_ORIGIN`.

For acceptance, use a real external MCP client to create one checkout, repeat the request and receive the same ID, pay through Pollar, and read a finalized receipt. Deliver the sample output once and show the same job reference in Android. Exercise a pending payment, an invalid or revoked credential, and a request for a different agent’s payment before exposing the endpoint to testers.

## Conversion and off-ramp

**Conversion.** A verified SOL payment and its conversion have separate receipts. Record the source payment and received SOL, then any quote, expiry, minimum USDC output, swap signature, and actual USDC received. Keep spendable SOL and actual USDC balances separate from a displayed USDC valuation. When a swap fails, preserve the SOL balance and surface the retry state. Bind the conversion to one live operation per payment and reconcile ambiguous results from that operation before another swap. Reserve any SOL required for fees.

**Automatic conversion.** Use an opt-in setting that is enabled only for a proven wallet and network configuration. SDK documentation describes mainnet Solana swaps with wallet signing, and the observed published swap implementation is on the prerelease line. Start with merchant-approved conversion. Prove limited unattended signing, a configured per-swap maximum, quote expiry, slippage controls, and a stop setting before offering automation. If unavailable, the app keeps SOL and exposes the manual action only where supported. [Pollar chain matrix](https://docs.pollar.xyz/docs/core-concepts/chain-support#on-chain-defi-and-policies) · [Pollar signing and swap changelog](https://github.com/pollar-xyz/pollar/blob/main/CHANGELOG.md)

**Bank withdrawal.** Query the Pollar Sell routes for the merchant’s exact country, source wallet, asset, and environment. Quote the expected payout and disclose fees before approval. Let Pollar handle provider verification, bank details and signing in its supported flow. Store the provider order ID, amount, currency, route, and status. Poll the provider order through a documented client or server path according to the order’s ownership model. A transfer or bridge completing is an intermediate state. The provider’s final payout status determines completion. Treat uncertain submissions as pending until reconciled. [Pollar routes](https://docs.pollar.xyz/docs/operator-guide/ramps/routes) · [Ramp orders](https://docs.pollar.xyz/docs/core-concepts/ramps)

## Storage and state

| Record | Key fields and rules |
| --- | --- |
| `merchants` | `id`, owner auth ID, display name, slug, country, QR branding, and conversion preference. Limit the first version to the owner role. |
| `merchant_wallets` | Merchant, provider user ID, cluster, address, verification state, and ownership history. One active settlement wallet per merchant and cluster. A checkout snapshots the recipient. |
| `store_keys` | Merchant, environment, key identifier, secret hash, scope, and revocation state. Storefront JS receives only the hosted checkout URL. |
| `payments` | Merchant, environment, channel, external order reference, checkout token hash, price, proposed asset choices, expiry, state, and private note. Creation idempotency key is unique per merchant and environment. Distinct requests that reuse a key return a conflict. |
| `payment_attempts` | Payment, verified payer, exact asset and amount, issue slot, expiry, observed signature, and state. Enforce one unresolved attempt per payment and per transfer tuple in Postgres. |
| `verified_transfers` | Payment, attempt, cluster, signature, source, destination, asset, amount, slot, and finalized timestamp. Unique cluster/signature and one paid transfer per payment. |
| `settlements` | Merchant, optional source payment, operation type, expected and actual amounts and assets, provider reference, transaction signature, status, and last check time. Track conversions and withdrawals independently. |
| `wallet_challenges` | Merchant, intended wallet, challenge digest, purpose, expiry, and consumed timestamp. |

| What | Proposed states |
| --- | --- |
| Payment | `open` → `confirming` → `paid`. An unpaid payment can become `expired` or `cancelled`. Ambiguous or late evidence goes to `review`. |
| Attempt | `reserved` → `submitted` → `verified`. Invalid or declined attempts end as `failed` or `cancelled`. `outcome_unknown` stays blocked for reconciliation. |
| SOL conversion | `received` → `awaiting_approval` → `converting` → `settled`. A failed conversion leaves the sale’s received SOL intact. |
| Withdrawal | `quoted` → `action_required` or `processing` → `completed`, `failed`, or `held`. Requote expired offers and preserve the provider order reference. |

## Core API and boundaries

| Endpoint | Caller and contract |
| --- | --- |
| `POST /api/v1/payments` | Merchant session or scoped store key. Accept amount, order reference, and creation idempotency key. Return `PaymentView` and hosted URL. For entry through a public QR, use a separate rate-limited route with a published merchant slug and server-set counter channel. |
| `GET /api/v1/payments/{id}` | Authorized merchant or store backend receives `PaymentView`. Hosted checkout access uses an opaque payment token and a redacted view. |
| `POST /api/v1/payments/{id}/attempts` | Authorized checkout session reserves the payer and chosen asset. Returns `PaymentAttempt` with immutable payment instructions. |
| `POST /api/v1/payments/{id}/verify` | Scoped attempt session submits a signature. The server returns `confirming`, `paid`, or an actionable error after chain verification. |
| `POST /api/v1/payments/{id}/solana-pay` | Checkout token only. Reserves, or returns the existing, Solana Pay attempt and its `solana:` transfer request. |
| `POST /api/v1/payments/{id}/solana-pay/verify` | Checkout token only. Looks up the reference on chain at most once every three seconds per attempt and returns `PaymentView`. |
| `GET /api/v1/merchant/activity` | Merchant-scoped, cursor-paginated receipt and settlement feed. Read actual wallet balances through the Pollar wallet interface, with a timestamp and an unavailable state. |
| `GET /api/v1/merchant/analytics` | Merchant session. Thirty days of paid checkouts and recorded wallet deposits: USDC per day, per channel (counter, online, store sign), SOL received apart from USDC, and paid, review, pending and deposit counts. A deposit that paid a checkout counts once. |

Keep `PaymentView` to ID, merchant display name, channel, price, currency, expiry and status, plus an explorer link when appropriate. Add fields such as private notes only to the merchant receipt. `PaymentAttempt` adds cluster, payer, recipient, token, exact base units and expiry. The store SDK wraps create and get. Use a stable creation idempotency key for an online order and fulfill that order only once, even if a status response is delivered repeatedly. If outbound store webhooks are added later, emit signed events after the verified transfer commits, with retry and deduplication. Checkout creation and polling cover the initial integration.

Apply merchant RLS to activity and Realtime access. Only trusted server writes can mark payments paid or change provider settlement records. Validate checkout tokens along with session scope, API key scope and expiry, and enforce request throttling on public operations. Protect wallet binding and merchant settings with verified authorization. Store private notes off-chain and keep OTPs, secrets, bank account details, and KYC documents out of logs and merchant DB rows. Keep devnet and Live isolated through separate app keys, data partitions, mint allowlists, and explorer URLs. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Risk-first implementation and verification

| Order | Build and acceptance check |
| --- | --- |
| **0. Integration spike** | Provision one Pollar Test app and two verified identities. Send devnet USDC with the stable SDK, capture the signature, and verify the exact mint, payer, and merchant recipient. Prove the server-side user binding. In parallel, check Android MWA and query a real Sell quote for a candidate market. Confirm the swap/signing and cash-out limitations before deciding what to show live. |
| **1. First vertical slice** | Deploy a minimal hosted checkout behind HTTPS with scheduled reconciliation. Install the Android APK, prove wallet connect and sign, and verify that a scanned counter payment lands in the merchant feed. Save a valid devnet transaction for rehearsal. |
| **2. Second channel** | Use the SDK from a sample storefront to create and verify a second sale. Verify return-URL handling, store authentication, and that the same order cannot fulfill twice. Add the permanent QR and print the PDF once to check scan reliability. |
| **3. Agent checkout** | Once the shared checkout and storefront work, verify one fixed-price service through the MCP route. Confirm the agent gets a verified receipt and delivers the paid job once. |
| **4. Pollar cash-out** | Add the bank payout UI behind available quotes. Exercise successful, declined, held, and interrupted flows with real responses when available and labeled fixtures for rehearsal. |
| **5. Submission proof** | Rehearse under two minutes with a clean install, show the verified Pollar-backed transfers and linked receipts, and open real explorer links. Include the agent portal and cash-out at the level actually verified. |
| **6. Settlement expansion** | Prove SOL intake and merchant-approved conversion. Offer opt-in automatic conversion after testing bounded signing and swap execution. |

Use focused checks for wrong recipient or mint, mismatched amount or signer, replayed signature, simultaneous verification, duplicate checkout creation, expired and late payments, an app restart after send, pending-to-finalized recovery, and cross-merchant access. Verify local dev, deployed checkout, and the installable Android APK. Each enabled channel must pass the same payment verification path.

Keep provider calls behind small modules for Pollar, Solana RPC, and Supabase I/O. Use redacted fixtures for confirmed, pending, rejected, and unavailable responses. Fixtures are selected in local or explicitly labeled rehearsal flows. Production timeouts leave a transaction pending or show a real error. Run one bounded provider check per request and let reconciliation pick up unfinished work. Capture correlation IDs and elapsed time for checkout creation, chain verification, conversions, and payouts. Keep the live fallback as a genuine recorded transaction and its explorer link.

If multiple people build, the work can split into Android and print design, checkout and SDK, Pollar and verification, and Supabase and deployment. For one builder, follow the vertical order above. Shared API schemas are the handoff between those work areas.

## Checks completed for this plan

- On November 27, 2026, Pollar’s public Server API health endpoint returned HTTP 200 with `SERVER_API_HEALTH_OK`. The public OpenAPI schema lists SDK users, wallet lookup, and ramp route operations. Solana devnet RPC returned `ok` for `getHealth`. These unauthenticated checks establish reachability and API shape.
- The npm registry reported `0.12.0` on `latest` and `0.12.1-rc.28` on `next` for `@pollar/core`, `@pollar/react`, and `@pollar/react-native`. The stable package’s Solana payment type exposes destination, amount, and mint. The prerelease package declares `getSolanaSwapQuote()` and `swapSolana()`. Pin compatible stable packages for the checkout spike and evaluate the prerelease swap path separately. [Pollar package registry](https://www.npmjs.com/package/@pollar/core?activeTab=versions)
- Open launch choices are the country and supported Sell corridor, the production wallet-binding experience, and whether Dev3pack accepts the same project for all three tracks. For Nigeria, no NGN route was verified. [Pollar provider list](https://docs.pollar.xyz/docs/operator-guide/ramps/providers) · [Dev3pack FAQ](https://hack.dev3pack.xyz/faq)
