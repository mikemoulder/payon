# Solana merchant payments

**Working title.** The product name, launch market, and team roles are open. The initial customer is a merchant who sells both in person and online.

## Product promise

Take Solana payments at the counter and online. See both channels in one Android app, keep proceeds in USDC, and withdraw to a local bank wherever a Pollar route is available.

The merchant can see a web sale and a counter sale side by side, open the receipt for either, and trace it to the confirmed Solana transaction. A single balance and a single sale history make the two channels useful together.

## Merchant and customer workflows

| Surface | Workflow |
| --- | --- |
| **Android merchant app** | Sign in, set up a merchant profile and Pollar settlement wallet, and see the USDC balance, SOL balance, and recent sales. Filter by counter or online. Open a transaction to see the amount, asset, payment status, order reference, private note, and explorer link. |
| **Permanent store QR** | Customize a sign with the store name, optional logo, and payment instructions. Preview it and export a print-ready PDF. The QR opens the merchant’s payment page, where the customer enters the amount. The merchant can update the hosted page without reprinting the sign. |
| **Fixed-amount counter QR** | The merchant enters the price and an optional reference. The app shows a QR for that sale and updates when the payment clears. Use this when staff need to tie a payment to a specific order. |
| **Online checkout SDK** | The store’s server creates a checkout with its order reference and price. Its storefront opens the same hosted checkout used by QR customers. The store verifies the status with the backend before fulfilling the order. |
| **Token settlement** | Accept USDC and SOL. USDC payments credit USDC directly. A SOL payment appears as received in SOL until a swap produces actual USDC. The merchant can keep SOL or convert it. The intended automatic-conversion setting is opt-in and depends on supported signing and execution. |
| **Bank withdrawal** | The merchant selects an available local route, reviews fees and expected fiat payout, completes any provider verification, and authorizes the withdrawal through Pollar. The app shows the withdrawal separately from the sales that funded it. |

Storefront prices and USDC settlement are distinct from a merchant’s balance estimate. A payment receipt states what the customer paid, what the merchant received, and whether any conversion or payout is still in progress.

## Track goals

| Track | Implementation | Evidence |
| --- | --- | --- |
| **Pollar, primary** | Use Pollar for customer and merchant wallet creation, the SOL or USDC transfer, balances and history, and bank withdrawal on an enabled route. | Show a Pollar checkout producing a verifiable Solana signature and a merchant receipt. Show an actual Sell quote or completed withdrawal only when the environment supports it. |
| **Supabase** | Store merchant identities, checkouts, verified transfers, notes, and settlement records. Apply merchant-scoped access policies and send live updates after verification. | Show the Android history update for two channels, then reload it and see the same verified receipts. |
| **Solana Mobile** | Start from the official Expo/Android template and use Mobile Wallet Adapter in the linked-wallet flow. | Install the APK on a Seeker or supported Android test environment and exercise connect and sign. Confirm the accepted signature type. The architecture includes a merchant-authorized transfer into the Pollar wallet if a transaction signature is required. |

Confirm which tracks one submission can select in the member dashboard. The Pollar panel requires a project name and short description, public GitHub repository, README describing the product, user flow and integration, and a video of at most two minutes. [Dev3pack member dashboard](https://app.dev3pack.xyz/hackathon/member/dashboard) · [Solana Mobile wallet flow](https://docs.solanamobile.com/get-started/react-native/quickstart)

## Demonstration and scope

| Order | What the judges see |
| --- | --- |
| **1. Counter** | Scan the printed sign, enter an amount, and approve a devnet USDC payment through Pollar. |
| **2. Online** | Complete a second order through a demo storefront using the checkout SDK. Open the merchant app and show both confirmed sales, their separate references, and the matching explorer links. |
| **3. Cash-out** | Open a real, supported Pollar Sell quote if one has been verified for the demo environment. Show a bank payout as completed only when the provider reports completion. |

The first release proves the shared checkout with real devnet USDC on both channels. Next, add SOL intake, printable QR export, the Android wallet flow, and a verified bank corridor. Keep the SOL balance and a merchant-approved conversion action as the fallback for automatic conversion. An unavailable quote should appear as unavailable. A recorded successful transaction is a valid demo fallback when identified as recorded.

For the Android UI, use a clear balance hierarchy, large payment targets, restrained motion, and haptics for meaningful changes. Take the quality bar from premium Apple apps and use Android controls, back behavior, and accessibility conventions. Reserve success feedback for verified payment or provider completion.

Implementation details, dependencies, state transitions, and acceptance checks are in [ARCHITECTURE.md](ARCHITECTURE.md).
