import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });
export const metadata: Metadata = { title: "PayOn: pay any bill with any token", description: "Price a bill in your own currency. Your customer pays with any Solana token. You receive exact USDC." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F5F4F0" };
export default function Layout({ children }: { children: ReactNode }) { return <html lang="en" className={inter.variable}><body>{children}</body></html>; }
