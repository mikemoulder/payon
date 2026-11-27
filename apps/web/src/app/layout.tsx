import type { Metadata } from "next";
import Link from "next/link";
import "@pollar/react/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Merchant Payments",
  description: "Solana payments for your counter and online store.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en"><body>
      <header className="topbar">
        <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true" /> Merchant</Link>
        <span className="environment"><i /> Solana devnet</span>
      </header>
      {children}
    </body></html>
  );
}
