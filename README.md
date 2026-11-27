# Solana merchant payments

Accept Solana payments at the counter and online, then manage both channels from one Android merchant account. Pollar powers wallets and checkout transfers. The product is designed to offer bank withdrawals where an eligible Pollar route is available.

The project is at the planning and repository setup stage. The first build milestone is a Pollar-backed devnet USDC payment that the backend verifies before it appears as paid in the merchant ledger.

## Project documents

- [Product plan](PRODUCT_PLAN.md) covers the merchant app, printed payment QR, online checkout SDK, conversion, and cash-out.
- [Architecture](ARCHITECTURE.md) describes wallet ownership, payment reconciliation, API boundaries, failure handling, and implementation order.
