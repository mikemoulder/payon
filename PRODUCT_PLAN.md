# PayOn product plan

PayOn serves merchants who sell in person, online, or through AI agents. The launch market and team roles are open.

## Product promise

Take Solana payments at the counter, online, and for services sold by AI agents. See sales in one Android app, keep proceeds in USDC, and withdraw to a local bank wherever a Pollar route is available.

The merchant can open any sale in one history and trace its receipt to a finalized Solana transaction.

## Merchant and customer workflows

| Surface | Workflow |
| --- | --- |
| **Android merchant app** | Sign in, set up a merchant profile and Pollar settlement wallet, and see the USDC balance, SOL balance, and recent sales. Filter by counter, online, or agent. Open a transaction to see the amount, asset, payment status, order reference, private note, and explorer link. |
| **Permanent store QR** | Customize a sign with the store name, optional logo, and payment instructions. Preview it and export a print-ready PDF. The QR opens the merchant’s payment page, where the customer enters the amount. The merchant can update the hosted page without reprinting the sign. |
| **Fixed-amount counter QR** | The merchant enters the price and an optional reference. The app shows a QR for that sale and updates when the payment clears. Use this when staff need to tie a payment to a specific order. |
| **Online checkout SDK** | The store’s server creates a checkout with its order reference and price. Its storefront opens the same hosted checkout used by QR customers. The store verifies the status with the backend before fulfilling the order. |
| **AI agent payment portal** | An agent selling a service calls the PayOn MCP server and shares a hosted checkout link with its customer. The customer approves the USDC payment through Pollar. The agent checks PayOn for the finalized payment before delivering the service. The sale appears in the operator’s merchant history. |
| **Token settlement** | Accept USDC and SOL. USDC payments credit USDC directly. A SOL payment appears as received in SOL until a swap produces actual USDC. The merchant can keep SOL or convert it. The intended automatic-conversion setting is opt-in and depends on supported signing and execution. |
| **Bank withdrawal** | The merchant selects an available local route, reviews fees and expected fiat payout, completes any provider verification, and authorizes the withdrawal through Pollar. The app shows the withdrawal separately from the sales that funded it. |

Storefront prices and USDC settlement are distinct from a merchant’s balance estimate. A payment receipt states what the customer paid, what the merchant received, and whether any conversion or payout is still in progress.

### First paid agent service

Start with one agent, one operator-configured fixed-price service, and one Solana devnet USDC checkout. For example, an agent can offer a one-page launch kit. It shares the checkout link, checks the payment against the service job, then delivers the kit once after PayOn confirms finality. A repeated request for that job reuses the checkout. Pending or expired payments leave the job unfulfilled and give the customer a clear status. The operator can see the agent sale and its job reference in the merchant app.

## Track goals

| Track | Implementation | Evidence |
| --- | --- | --- |
| **Pollar, primary** | Use Pollar for customer and merchant wallet creation, the SOL or USDC transfer, balances and history, and bank withdrawal on an enabled route. The agent portal uses the same Pollar checkout. | Show a Pollar checkout producing a verifiable Solana signature and a merchant receipt. If the agent path is ready, show delivery after that receipt is verified. Show an actual Sell quote or completed withdrawal only when the environment supports it. |
| **Supabase** | Store merchant identities, checkouts, verified transfers, notes, and settlement records. Apply merchant-scoped access policies and send live updates after verification. | Show Android history update after payment, then reload and see the same verified receipts. |
| **Solana Mobile** | Start from the official Expo/Android template and use Mobile Wallet Adapter in the linked-wallet flow. | Install the APK on a Seeker or supported Android test environment and exercise connect and sign. Confirm the accepted signature type. The architecture includes a merchant-authorized transfer into the Pollar wallet if a transaction signature is required. |

Confirm which tracks one submission can select in the member dashboard. The Pollar panel requires a project name and short description, public GitHub repository, README describing the product, user flow and integration, and a video of at most two minutes. [Dev3pack member dashboard](https://app.dev3pack.xyz/hackathon/member/dashboard) · [Solana Mobile wallet flow](https://docs.solanamobile.com/get-started/react-native/quickstart)

## Demonstration and scope

| Order | What the judges see |
| --- | --- |
| **1. Counter** | Scan the printed sign, enter an amount, and approve a devnet USDC payment through Pollar. |
| **2. Online** | Complete a second order through a demo storefront using the checkout SDK. Open the merchant app and show both confirmed sales, their separate references, and the matching explorer links. |
| **3. Agent** | If verified in time, show the agent creating a link through MCP and delivering its service after the Pollar payment clears. Show the same job reference on the merchant receipt. |
| **4. Cash-out** | Open a real, supported Pollar Sell quote if one has been verified for the demo environment. Show a bank payout as completed only when the provider reports completion. |

The first release proves the counter and storefront paths with real devnet USDC. The agent portal is the next checkout channel and earns a demo slot after an external agent client completes a paid job end to end. A recorded successful transaction is a valid demo fallback when identified as recorded.

## Work in priority order

1. **Verify one Pollar payment.** Run a 1 USDC devnet checkout with distinct merchant and buyer profiles. Confirm the Pollar wallet binding, finalized transfer, and paid receipt. Use the existing SMTP-free test login.
2. **Deploy and test Android.** Put the checkout behind HTTPS, configure reconciliation, install the APK, and prove wallet connect and sign, counter QR scanning, and a verified receipt appearing on the phone. Print and scan the permanent QR once.
3. **Verify the storefront SDK.** Run a paid order through a demo store and confirm a retried request reuses the checkout and the order is fulfilled once.
4. **Build the MCP portal.** Expose checkout creation and status to one agent client. Sell one fixed-price service and demonstrate one delivery prompted by a verified Pollar receipt.
5. **Verify Pollar cash-out.** Check a candidate Sell corridor early. Build the withdrawal flow for an eligible route and show the strongest result actually verified, from a provider quote through completed payout.
6. **Harden and submit.** Exercise failed and interrupted payments, double submissions, and checkout recovery. Rehearse the deployed flow, update setup instructions, and record the two-minute Pollar demo.
7. **Extend settlement.** Add SOL acceptance and merchant-approved SOL-to-USDC conversion when the route is proven. Add opt-in automatic conversion after bounded signing and swap execution are verified.

For the Android UI, use a clear balance hierarchy, large payment targets, restrained motion, and haptics for meaningful changes. Take the quality bar from premium Apple apps and use Android controls, back behavior, and accessibility conventions. Reserve success feedback for verified payment or provider completion.

Implementation details, dependencies, state transitions, and acceptance checks are in [ARCHITECTURE.md](ARCHITECTURE.md).
