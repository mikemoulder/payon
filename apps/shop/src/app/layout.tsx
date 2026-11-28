import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Tollmark: your order",
  description: "The order page of Tollmark, a demo workwear store that checks out with PayOn.",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};
export const viewport: Viewport = { themeColor: "#e5e1d8" };

// The order pages share the shop front's kit (public/assets) and its dealt palette and type.
const palette = `:root {
  --p-bg: #e5e1d8; --p-surface: #dad5ca; --p-ink: #2a1d17; --p-muted: #65564c;
  --p-accent: #456f3a; --p-accent-ink: #ffffff; --p-action: #456f3a; --p-action-ink: #ffffff;
  --p-inv-bg: #2a1d17; --p-inv-surface: #352822; --p-inv-ink: #e5e1d8; --p-inv-muted: #9e968e;
  --p-inv-accent: #e5e1d8; --p-inv-accent-ink: #2a1d17; --p-inv-action: #e5e1d8; --p-inv-action-ink: #2a1d17;
  --font-display: "Figtree", system-ui, sans-serif; --font-text: "Figtree", system-ui, sans-serif;
  --display-weight: 400; --display-tracking: -0.025em; --display-tracking-xl: -0.035em;
}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" data-type="product" data-radius="soft" data-buttons="arrow" data-motion="">
    <head>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400..700&display=swap" rel="stylesheet" />
      <link rel="stylesheet" href="/assets/system.css" />
      <link rel="stylesheet" href="/assets/motion/motion.css" />
      <link rel="stylesheet" href="/order.css" />
      <style dangerouslySetInnerHTML={{ __html: palette }} />
    </head>
    <body>{children}</body>
  </html>;
}
