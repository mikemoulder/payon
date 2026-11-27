import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Onest } from "next/font/google";
import "@pollar/react/styles.css";
import "./globals.css";

const onest = Onest({ subsets: ["latin"], variable: "--font-onest", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap", weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "PayOn",
  description: "Solana payments for shops and online stores.",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { themeColor: "#0a0d14" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The theme is set before the first paint from the saved choice, else the system's, so it never flashes.
  const theme = "(function(){var t;try{t=localStorage.getItem('payon-theme')}catch(e){}if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t})()";
  return <html lang="en" className={`${onest.variable} ${mono.variable}`} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
    <body>{children}</body>
  </html>;
}
