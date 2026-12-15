# PayOn: pay any bill with any Solana token

PayOn is a payment network on Solana with two sides. **PayOn**, an Android app for Solana Seeker and any Android phone, lets a person pay any bill with any token in their wallet. **PayOn Business** lets a shop take those payments: it prices in its own currency and always receives **exact USDC**, in the same transaction, in its own wallet. In between, PayOn uses CoinGecko data to decide which of the customer's tokens can safely pay, swaps through Jupiter, and proves every payment on chain.

**Long Tail hackathon, Seeker Mobile Apps track.** PayOn (the customer app, `apps/pay`, and its server, `apps/pay-api`) was built from 1 December 2026, on top of PayOn Business, our November merchant product. [What existed before](#what-existed-before-1-december) is listed below.

| | |
| --- | --- |
| **Android app (APK)** | [payon-seeker-1.0.0.apk](https://github.com/mikemoulder/payon/releases/download/seeker-v1.0.0/payon-seeker-1.0.0.apk) ([release](https://github.com/mikemoulder/payon/releases/tag/seeker-v1.0.0)) |
| **Demo store to pay** | https://tollmark-store.vercel.app (a clothing store; turn on practice mode to pay with devnet test money) |
| **Seller's view** | https://getpayon.vercel.app/business, then **Sign in → Open the demo store** |
| **Website** | https://getpayon.vercel.app |
| **Demo video** | _added at submission_ |

**Proof it works on mainnet.** On 15 December 2026, from a phone with build 1.0.0, a real Tollmark bill of ₦450 was paid with 182,202 BONK in one wallet approval. Tollmark received exactly 0.328037 USDC: [transaction `24zY…bG3i`](https://explorer.solana.com/tx/24zYJQ3VhhMjZc7iLBdvjXnXoT8P1xwGvQTmicVNRDp7b61nRTNMDX25pdYuP1FBSFEttjd463uVyLNyLyxbbG3i). The sale appears in Tollmark's PayOn Business dashboard.

The payment in the demo video is also on mainnet. It was recorded from PayOn's browser build, with a demo wallet key standing in for the phone's wallet, and paid the same ₦450 bill with 181,824.44 BONK; Tollmark received exactly 0.328842 USDC: [transaction `2c5A…LH6a`](https://explorer.solana.com/tx/2c5AR1a692DEvaK68zF5T57bTXVBM6jmjbizFwfcj45oxXnMYsVvi3tJFDe7JHgfTvH15pErcJNGUcNrRHNgLH6a).

<p>
  <img src="docs/screenshots/welcome.png" width="200" alt="PayOn's welcome screen: a $5 bill priced live in BONK, SOL, JUP, WIF and USDC" />
  <img src="docs/screenshots/choose.jpg" width="200" alt="Pay with: the wallet's tokens that can pay a Tollmark bill, best first, with their cost against the market" />
  <img src="docs/screenshots/review.jpg" width="200" alt="Review: the live swap quote, the most it can take and what the seller receives" />
  <img src="docs/screenshots/receipt-mainnet.jpg" width="200" alt="The receipt of the real ₦450 BONK payment to Tollmark" />
</p>

## The problem

A shopper in Lagos holds BONK, JUP and SOL. The shop wants dollars it can bank, priced in naira so its customers understand the price. Today one of them loses: either the shopper swaps first in another app (two approvals, slippage, the wrong amount), or the shop takes a volatile token it never wanted. And a token with a price on a chart is not always a token anyone will buy: thin pools, honeypots and stale prices make "pay with anything" dangerous without data.

## Two apps, two services

### PayOn, for the person paying (`apps/pay`, this track)

An Android app built from the Solana Mobile template. Connect any wallet on the phone through Mobile Wallet Adapter (Seeker Wallet, Phantom, Solflare, Backpack), then:

- **Scan to pay** a seller's QR code, or tap a pay-in-app link on the same phone.
- See the bill in the seller's currency, and **every token in your wallet that can pay it**, best first, with its real cost against CoinGecko's market price. Tokens that cannot pay are listed with the reason (too thin, flagged, price swinging, not enough).
- **Approve once.** The wallet signs and sends one transaction that swaps your token into the bill's exact USDC and pays the seller. No pre-swap, no PayOn custody, no PayOn fee.
- Your **balance** in your own currency with CoinGecko's 24-hour change on each token, **receipts and history**, **deposit**, **withdraw**, **swap**, imported tokens, and **practice money** on devnet.

### PayOn Business, for the seller (`apps/web`, `apps/merchant`, `packages/checkout-sdk`)

Our November product, extended this month to accept any-token payments.

- **Dashboard** (https://getpayon.vercel.app/business): every sale from every channel in one ledger, with what the customer paid with and what the shop received, live.
- **Android merchant app** (`apps/merchant`): a counter till with a keypad and a live QR, haptics only when a payment is verified on chain.
- **Checkout SDK** for online shops: create a sale on the shop's server in its own currency, show the QR or the pay-in-app link, fulfil when the sale reads `paid`. See [For developers](#for-developers-the-checkout-sdk).
- **Settlement in USDC on Solana**, straight to the shop's wallet, the exact amount of the bill at CoinGecko's rate when the bill was issued.
- **Cash out to a bank with Pollar**: sign-in, the merchant wallet and the bank off-ramp run on [Pollar](https://pollar.xyz). Withdraw lists Pollar's sell routes for the shop's country and hands over to Pollar's ramp for the rate, identity check and bank details. Our Pollar app has test keys, so the bank payout runs in Pollar's test environment. Details in [docs/payon-business.md](docs/payon-business.md#pollar).

### Tollmark, a shop that uses both (`apps/store`)

https://tollmark-store.vercel.app is a 50-piece clothing store built on the SDK. It shows prices in the visitor's currency (naira in Nigeria, euros in Europe, and so on, from CoinGecko's USDC rates through PayOn), and checks out by creating a PayOn Business sale. The customer pays that local-currency bill with any token from the PayOn app; Tollmark receives exact USDC in its wallet and sees the sale in its PayOn Business dashboard.

## The demo flow, end to end

1. **The shop prices in local money.** A visitor from Lagos opens Tollmark: the Sasquatch Peak hat costs ₦450. Tollmark's server got that number from `PayOn.getRates()`, which is CoinGecko's USDC price in naira.
2. **Checkout creates a sale.** Tollmark calls `createSale({ currency: "NGN", amountMinor: 45000, idempotencyKey: order })`. PayOn's server fixes the rate for 15 minutes, works out the exact USDC (0.328037), and returns a signed bill with its own reference key, a QR code and an Android pay-in-app link. The order page shows the QR.
3. **The phone scans the QR.** In PayOn, **Scan to pay** reads the code and opens the bill: ₦450 to Tollmark, 0.328037 USDC, expires in 14:59.
4. **PayOn checks every token in the wallet.** For each holding, the server asks CoinGecko for its price, its pools' real depth, its trust score and honeypot flag, and its last hour of price candles. Survivors get a Jupiter ExactOut quote for exactly 0.328037 USDC; PayOn compares the most the quote can take against CoinGecko's price and ranks them by real cost, marking the cheapest **Best for this bill**.
5. **One approval.** The review screen shows the live quote (refreshed every few seconds), the most it can take, what Tollmark gets and the network fee. **Approve and pay ₦450** opens the wallet over Mobile Wallet Adapter; the wallet signs and sends one transaction: BONK in, exact USDC to Tollmark's USDC account, the bill's reference key attached.
6. **Paid means found on chain.** PayOn's server finds the transaction through the bill's reference key and accepts it only if Tollmark's USDC account grew by exactly 0.328037. The app shows the receipt, Tollmark's order page turns **PAID**, and the sale appears in Tollmark's PayOn Business dashboard showing "paid with 182,202 Bonk".
7. **The shop cashes out.** In the dashboard, Withdraw sends USDC to an address or to a bank through Pollar's off-ramp.

## Try it (judges)

1. Install the APK and open PayOn. Tap **Connect wallet** (on a Seeker: **Connect Seeker Wallet**) and approve PayOn in your wallet.
2. **Free, on devnet:** tap **Try it with practice money** in PayOn and set your wallet to Solana Devnet. Test USDC comes from [Circle's faucet](https://faucet.circle.com) and test SOL from `solana airdrop`. On devnet PayOn pays in test USDC only, because Jupiter routes mainnet tokens.
3. **Real money, mainnet:** keep PayOn on real money. Any Solana token CoinGecko can price, with enough depth, can pay; you also need about 0.01 SOL for fees.
4. Open https://tollmark-store.vercel.app on a computer, add a piece (the Sasquatch Peak hat is $0.32), check out and scan the QR code with **Scan to pay**. On the same phone, tap the pay-in-app button instead.
5. PayOn shows the bill, the tokens that can pay it (best first) and a live quote. Approve once. The receipt, the store's order page and Tollmark's dashboard all turn **paid**.

## How CoinGecko API is used

CoinGecko is how PayOn decides. All calls are made by PayOn's server (`apps/pay-api/src/server/coingecko.ts`); the key never reaches the app. Responses are cached briefly so one bill does not repeat calls.

| What PayOn needs | CoinGecko endpoint | Where it shows |
| --- | --- | --- |
| The wallet's tokens and their USD value | `GET /onchain/wallets/{address}/balances?networks=solana` | Balance screen, the list of tokens that might pay |
| Live price, name and logo of each token | `GET /onchain/networks/solana/tokens/multi/{addresses}` | Every token row, the rolling prices on the welcome screen |
| How much real money sits in a token's pools | `GET /onchain/networks/solana/tokens/{address}/pools`, then `GET /onchain/networks/solana/pools/multi/{addresses}?include_composition=true` | Refuses a token whose pools are too thin; caps any one payment at 1% of a token's real pool money |
| Whether a token is safe to sell | `GET /onchain/networks/solana/tokens/{address}/info` (GeckoTerminal trust score, honeypot flag) | Refuses honeypots and low-trust tokens, with the reason shown |
| Whether the price is steady right now | `GET /onchain/networks/solana/pools/{address}/ohlcv/minute?aggregate=5&limit=12` (the token's busiest pool) | Refuses a token whose price swung more than 10% in the last hour, since the quote could move before the payment lands |
| How each holding moved today | `GET /simple/token_price/solana?contract_addresses=…&include_24hr_change=true` | The 24-hour change beside each token on the balance screen |
| What one USDC is worth in the seller's currency | `GET /simple/price?ids=usd-coin&vs_currencies=ngn,usd,eur,…` | Turns a ₦450 bill into the exact USDC the seller gets; Tollmark's local prices; the receipt's rate |

The decision itself is pure, tested code (`apps/pay-api/src/server/decide.ts`):
- **Screen** each holding: refused if CoinGecko flags it as a honeypot, its pools hold too little SOL, USDC or USDT (at least $10,000 and 100 times the bill, so a payment is under 1% of them; a pool's own-token side is ignored because anyone can inflate it), nobody traded it in the last hour, its price swung more than 10% in the last hour of candles, or the wallet holds less than the bill.
- **Price** each survivor with a Jupiter ExactOut quote for the bill's exact USDC, then compare the most the quote can take with CoinGecko's price. If the cost against the market is too high, it is refused. A cost that looks far *below* market means CoinGecko's price is wrong, not that the token is cheap, so it is refused too.
- **Rank** what is left by real cost, and mark the best one **Best for this bill**.

Every screen with CoinGecko data says so: "Market data by CoinGecko API", "Rate by CoinGecko API".

## How Solana Mobile is used

- **Template:** the app was scaffolded with `npx solana-mobile@latest create` (Expo, React Native) and keeps its providers, polyfills and EAS profiles.
- **Mobile Wallet Adapter** (`apps/pay/components/mobile-wallet-provider.tsx`, `@solana-mobile/mobile-wallet-adapter-protocol`): **Connect wallet** opens any MWA wallet on the phone (Seeker Wallet, Phantom, Solflare, Backpack) and saves its permission token per network, so later payments open the wallet only to approve. Every payment, swap and send is signed **and sent** by the wallet with `signAndSendTransactions`.
- **Seeker:** on a Seeker the app says **Connect Seeker Wallet**, read from `Platform.constants.Model` as Solana Mobile's *Detecting Seeker users* recipe shows. This changes wording only.
- **Wallet trust:** wallets see PayOn's name and icon, and both PayOn domains publish Android asset links (`/.well-known/assetlinks.json`) for the app's signing key.
- **Why not Seeker Connect:** the template's Seeker Connect 0.2.0 React Native SDK closed the app the moment its connection card opened on an ordinary Android phone with Phantom, so PayOn talks Mobile Wallet Adapter directly.
- **Camera and links:** bills are scanned with `expo-camera`; a store's or bill page's pay-in-app link (`payon-app://pay/<bill>`) opens the bill straight in the app.

## How Solana is used

- **One transaction pays.** PayOn's server builds a single v0 transaction: a Jupiter **ExactOut** swap from the chosen token into exactly the bill's USDC, delivered straight to the seller's USDC account, plus the bill's reference key. Nothing is held by PayOn in between, and there is no PayOn fee.
- **Bills** are HMAC-signed tokens (`apps/pay-api/src/server/bill.ts`) carrying the seller, the exact USDC, the network and a 15-minute expiry. Each bill has a reference public key that its payment must include.
- **Paid means found on chain.** The server reads the reference key's transactions and accepts one only if it moved the bill's exact USDC to the seller (`apps/pay-api/src/server/chain.ts`). The store, the app's receipt and the seller's dashboard all read that answer.
- **Practice money** runs the same flow on devnet with test USDC.
- **Swap and send** inside the app use the same build-on-server, sign-and-send-in-wallet path, with Jupiter ExactIn and 0.5% slippage for swaps.

## For developers: the checkout SDK

A shop takes any-token payments with three calls on its own server. The client is `packages/checkout-sdk/src/any-token.ts` (`@devpack/checkout-sdk/any-token` in this monorepo); Tollmark uses it in `apps/store/src/server/payon.ts`. The November USDC checkout is published on npm as [`payon-checkout`](https://www.npmjs.com/package/payon-checkout).

```ts
import { PayOn } from "@devpack/checkout-sdk/any-token";

const payon = new PayOn({ storeKey: process.env.PAYON_STORE_KEY! });   // the shop's PayOn Business key, server only

const { perUsdc } = await payon.getRates();                              // CoinGecko: 1 USDC in NGN, EUR, GBP, ...
const sale = await payon.createSale({ currency: "NGN", amountMinor: 45000, idempotencyKey: order.id });
// sale.checkoutUrl -> render as a QR;  sale.androidUrl -> "Pay in the PayOn app" on Android
const later = await payon.getSale(sale.id);                              // fulfil when later.status === "paid"
```

The same sale is visible in the shop's dashboard, and the payment goes straight to the shop's wallet: PayOn never holds it.

## Architecture

```
PayOn app (apps/pay)  ──HTTPS──▶  PayOn server (apps/pay-api, paywithpayon.vercel.app)
  Expo, React Native               CoinGecko API (key held here), Jupiter, Solana RPC
  Mobile Wallet Adapter ─────▶ wallet signs and sends ─────▶ Solana
                                     ▲
Tollmark store (apps/store) ─────────┘ creates sales through PayOn Business (apps/web),
                                       which shows them in the seller's dashboard
```

## Run it yourself

Requires Node 20.19+ and npm.

```bash
git clone https://github.com/mikemoulder/payon && cd payon && npm install

# PayOn's server
cp apps/pay-api/.env.example apps/pay-api/.env.local   # add COINGECKO_API_KEY and BILL_SECRET
npm run dev -w apps/pay-api                             # http://localhost:3010

# The Android app (an Android device or emulator with a Solana wallet installed)
cp apps/pay/.env.example apps/pay/.env                  # EXPO_PUBLIC_API_ORIGIN = your server
cd apps/pay && npx expo run:android
# or build an APK: npx eas-cli build -p android --profile preview
```

The app holds no keys: `apps/pay/.env.example` has only the server's address. `apps/pay-api/.env.example` lists the server's settings: the CoinGecko API key (Analyst plan, for wallet balances), the bill-signing secret, optional RPC URLs and Jupiter key, the Supabase project behind PayOn Business sales, and the address wallets are shown for PayOn.

Tests: `npm test -w apps/pay` (app), `npm test -w apps/pay-api` (server: bills, the token decision, payments, sales).

## What was built since 1 December

- **PayOn**, the customer Android app (`apps/pay`): welcome with live token prices, wallet balance in your currency, scan to pay, the token choice with reasons for refused tokens, a live quote, one-approval payment, receipts and history, deposit, withdraw, swap, imported tokens, practice money, light and dark themes.
- **PayOn's server** (`apps/pay-api`): CoinGecko-driven token screening and ranking, Jupiter ExactOut payment building, on-chain payment finding, bills, and the seller's till page.
- **Tollmark store** (`apps/store`): a 50-piece clothing store that checks out through PayOn Business sales and the any-token flow (`packages/checkout-sdk/src/any-token.ts`).
- **PayOn Business updates**: any-token sales in the dashboard, the new PayOn homepage with the business page moved to `/business`, the Android merchant app restyled and moved to Mobile Wallet Adapter.

## What existed before 1 December

PayOn Business, our November entry, ends at commit `91986da`: the merchant dashboard and checkout (`apps/web`), the Android merchant app (`apps/merchant`), the November demo shop (`apps/shop`), the checkout SDK and the MCP agent endpoint. Its write-up is in [docs/payon-business.md](docs/payon-business.md). PayOn reuses its sales API and dashboard so a shop that already takes PayOn Business payments accepts any token with no change.

## Security

- No API key is in the APK or the repository. CoinGecko, Jupiter and RPC are called from PayOn's server; the app's only setting is the server's address.
- PayOn never holds keys or funds: the wallet signs and sends, and the swap pays the seller directly.
- Bills are signed and expire after 15 minutes; a payment counts only when found on chain with the exact amount for that bill.
