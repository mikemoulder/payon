import type { Metadata } from "next";
import { LegalPage } from "@/components/legal";

export const metadata: Metadata = { title: "Terms · PayOn", description: "The terms for using PayOn, its Android app, checkout and APIs." };

export default function Terms() {
  return <LegalPage title="Terms of service" updated="November 28, 2026"
    lead="PayOn is a hackathon project that runs on Solana devnet. It moves test tokens with no monetary value. By using the website, the Android app, the hosted checkout or the APIs, you agree to these terms.">
    <section>
      <h2>What PayOn is</h2>
      <p>PayOn lets a merchant take USDC payments at a counter and online, see each sale once Solana has finalized its transfer, and withdraw through Pollar on routes Pollar offers. This deployment uses Solana devnet and Pollar’s test environment. Bank payouts there are simulated: no real money reaches a bank account.</p>
    </section>
    <section>
      <h2>Your wallets and keys</h2>
      <p>Merchant and buyer wallets are created and secured by Pollar, or are your own Solana wallets. PayOn never asks for your recovery phrase or private keys and cannot move funds from your wallets. You are responsible for the wallets you connect and the transfers you approve. The one exception is the shared demo store, whose devnet wallet PayOn’s server holds so that anyone can try a withdrawal; it is capped and refuses anything but small USDC transfers.</p>
    </section>
    <section>
      <h2>Payments</h2>
      <p>A sale counts as paid only when PayOn has found a finalized Solana transfer that matches the checkout exactly: recipient, USDC mint and amount. Transfers that do not match are held for review rather than marked paid. Solana transactions cannot be reversed by PayOn. Refunds, if any, are between the merchant and the buyer.</p>
    </section>
    <section>
      <h2>Acceptable use</h2>
      <p>Do not use PayOn to break the law, to sell anything unlawful, to attack the service or other users, or to try to take funds that are not yours, including from the shared demo store.</p>
    </section>
    <section>
      <h2>No warranty</h2>
      <p>PayOn is provided as is, without warranties of any kind, and may change or stop at any time. To the extent the law allows, its developers are not liable for any loss arising from its use. Do not use it with mainnet funds.</p>
    </section>
    <section>
      <h2>Third parties</h2>
      <p>Wallets, ramps and identity checks are provided by Pollar under its own terms. Payments settle on the Solana network. Your use of those services is also governed by their terms.</p>
    </section>
  </LegalPage>;
}
