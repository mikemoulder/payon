# payon-checkout

Server-side client for [PayOn](https://getpayon.vercel.app) checkouts: take USDC payments on Solana from your store and fulfil an order only after PayOn has verified a finalized, exact transfer.

PayOn currently runs on **Solana devnet** with test funds.

```sh
npm install payon-checkout
```

## Use it from your store's server

```ts
import { MerchantCheckout } from "payon-checkout";

const payon = new MerchantCheckout("https://getpayon.vercel.app", process.env.PAYON_STORE_KEY!);

// 1. Create a checkout for an order (12.50 USDC = "12500000" base units).
const { payment, checkoutUrl } = await payon.createPayment({
  amount: "12500000",
  orderReference: "order-1042",
  idempotencyKey: "order-1042",   // a retry with the same key returns the same checkout
});

// 2. Send the buyer to checkoutUrl. They pay with Pollar (email, no wallet app) or any Solana wallet.

// 3. Read the status from your server and fulfil once, when it is "paid".
const status = await payon.getPayment(payment.id);
if (status.status === "paid") {
  // ship the order, exactly once (keep your own "fulfilled" flag)
}
```

- The constructor throws in a browser: the store key must stay on your server.
- A redirect back from the checkout is navigation only, never proof of payment. Always read `getPayment`.
- Statuses: `open` (waiting), `confirming` (seen, not final yet), `paid` (finalized and exact), `expired`, `review` (a transfer arrived that did not match exactly; the merchant resolves it).
- Checkouts last 15 minutes and can be up to 1,000 USDC. Errors are thrown as `Error` with PayOn's message.

Get a store key in the PayOn dashboard (Developers → Replace store key). Full API docs: https://getpayon.vercel.app/docs

Requires Node.js 18 or newer (global `fetch`). ESM only.

## License

MIT
