import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";

/** The customer-facing pages: hosted checkout, the store payment page and the printable sign. */
export default function CheckoutLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <>
    <header className="sitebar">
      <Link href="/" className="wordmark">PayOn</Link>
      <span className="sitebar__end"><span className="env-chip"><i aria-hidden="true" /> Solana devnet</span><ThemeToggle /></span>
    </header>
    {children}
  </>;
}
