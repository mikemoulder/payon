import type { Metadata } from "next";
import { CustomerWallet } from "@/components/customer-wallet";

export const metadata: Metadata = { title: "Your Pollar wallet · PayOn", description: "See, fund, send and back up the Pollar wallet you pay PayOn checkouts with." };

export default function WalletPage() {
  return <main className="shell checkout-shell"><CustomerWallet /></main>;
}
