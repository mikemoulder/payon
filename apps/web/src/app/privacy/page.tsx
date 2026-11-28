import type { Metadata } from "next";
import { LegalPage } from "@/components/legal";

export const metadata: Metadata = { title: "Privacy · PayOn", description: "What PayOn collects, why, and who it is shared with." };

export default function Privacy() {
  return <LegalPage title="Privacy policy" updated="November 28, 2026"
    lead="PayOn keeps the smallest record that lets a merchant see verified sales. This page lists what that is.">
    <section>
      <h2>What we collect</h2>
      <ul className="legal-list">
        <li><b>Account:</b> the email you sign in with through Pollar, and an internal account id.</li>
        <li><b>Store:</b> the store name and link you choose, your Pollar settlement wallet address, and a digest (not the value) of your store key.</li>
        <li><b>Payments:</b> each checkout’s amount, channel, order reference, note, status, the payer and recipient wallet addresses, and the Solana transaction signature.</li>
        <li><b>Linked wallet:</b> the address of a wallet you link in the Android app, after you sign a one-time challenge.</li>
      </ul>
      <p>Wallet addresses and transactions are public on Solana by design. PayOn does not collect your recovery phrase, private keys, bank details or identity documents; when a withdrawal needs those, you give them to Pollar in Pollar’s own screens.</p>
    </section>
    <section>
      <h2>Why we use it</h2>
      <p>To sign you in, show you your sales and balances, verify payments on Solana, prevent a transfer from counting twice, and let a store’s server confirm its own orders. We do not sell data or use it for advertising.</p>
    </section>
    <section>
      <h2>Who we share it with</h2>
      <p>Supabase stores PayOn’s database and sessions. Pollar provides sign-in, wallets and withdrawals. A Solana RPC provider answers transaction lookups. The hosting provider serves the site. Each processes data only to run its part of PayOn.</p>
    </section>
    <section>
      <h2>The Android app</h2>
      <p>The app keeps your session in the phone’s secure storage. It uses the network to reach PayOn and Pollar, and Mobile Wallet Adapter to talk to a wallet app you choose. It does not use your location, contacts or camera, and it has no analytics or advertising SDKs.</p>
    </section>
    <section>
      <h2>Keeping and deleting data</h2>
      <p>Records are kept while your store exists. You can sign out at any time, and you can ask for your account and store records to be deleted through the contact on PayOn’s dApp Store listing. Transactions already on Solana cannot be deleted by anyone.</p>
    </section>
  </LegalPage>;
}
