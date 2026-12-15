# PayOn: pay any bill with any Solana token

PayOn is an Android app for Solana Seeker and any Android phone. Scan a seller's PayOn code, pick a token from your wallet and approve once: PayOn swaps it through Jupiter and the seller receives **exact USDC in the same transaction**. CoinGecko data decides which of your tokens can safely pay, prices every bill in the seller's currency, and shows you the real cost before you approve.

**Long Tail hackathon, Seeker Mobile Apps track.** PayOn (the customer app, `apps/pay`, and its server, `apps/pay-api`) was built from 1 December 2026, on top of PayOn Business, our November merchant product. [What existed before](#what-existed-before-1-december) is listed below.

| | |
| --- | --- |
| **Android app (APK)** | [payon-seeker-1.0.0.apk](https://github.com/mikemoulder/payon/releases/download/seeker-v1.0.0/payon-seeker-1.0.0.apk) ([release](https://github.com/mikemoulder/payon/releases/tag/seeker-v1.0.0)) |
| **Demo store to pay** | https://tollmark-store.vercel.app (a clothing store; turn on practice mode to pay with devnet test money) |
| **Seller's view** | https://getpayon.vercel.app/business, then **Sign in → Open the demo store** |
| **Website** | https://getpayon.vercel.app |
| **Demo video** | _added at submission_ |

**Proof it works on mainnet.** On 15 December 2026, from a phone with build 1.0.0, a real Tollmark bill of ₦450 was paid with 182,202 BONK in one wallet approval. Tollmark received exactly 0.328037 USDC: [transaction `24zY…bG3i`](https://explorer.solana.com/tx/24zYJQ3VhhMjZc7iLBdvjXnXoT8P1xwGvQTmicVNRDp7b61nRTNMDX25pdYuP1FBSFEttjd463uVyLNyLyxbbG3i). The sale appears in Tollmark's PayOn Business dashboard.

<p>
  <img src="docs/screenshots/welcome.png" width="200" alt="PayOn's welcome screen: a $5 bill priced live in BONK, SOL, JUP, WIF and USDC" />
  <img src="docs/screenshots/choose.jpg" width="200" alt="Pay with: the wallet's tokens that can pay a Tollmark bill, best first, with their cost against the market" />
  <img src="docs/screenshots/review.jpg" width="200" alt="Review: the live swap quote, the most it can take and what the seller receives" />
  <img src="docs/screenshots/receipt-mainnet.jpg" width="200" alt="The receipt of the real ₦450 BONK payment to Tollmark" />
</p>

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
| What one USDC is worth in the seller's currency | `GET /simple/price?ids=usd-coin&vs_currencies=ngn,usd,eur,…` | Turns a ₦450 bill into the exact USDC the seller gets; the receipt's rate |

The decision itself is pure, tested code (`apps/pay-api/src/server/decide.ts`):
- **Screen** each holding: refused if CoinGecko flags it as a honeypot, its trust score is low, its pools hold too little SOL, USDC or USDT, or the wallet holds less than the bill.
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
