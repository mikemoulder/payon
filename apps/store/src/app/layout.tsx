import type { Metadata, Viewport } from "next";
import { TikTok_Sans } from "next/font/google";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { visitor } from "@/server/locale";
import "./globals.css";

const sans = TikTok_Sans({ variable: "--font-tiktok", subsets: ["latin"], axes: ["wdth"] });
export const metadata: Metadata = {
  title: { default: "Tollmark: clothes, paid with any token", template: "%s · Tollmark" },
  icons: { icon: "/favicon.svg" },
  description: "A demo clothing store priced in your own currency. Pay with any Solana token you hold, through PayOn.",
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { currency, place } = await visitor();
  return <html lang="en" className={sans.variable}><body>
    <p className="bg-[var(--color-ink)] px-[var(--margin)] py-2 text-center text-[13px] text-[var(--color-ink-fg)]">Demo store: payments are real, nothing is shipped. Prices are 1% of the real ones.</p>
    <Header currency={currency} place={place} />
    {children}
    <Footer />
  </body></html>;
}
