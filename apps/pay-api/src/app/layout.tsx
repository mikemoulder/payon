import type { Metadata } from "next";
import type { ReactNode } from "react";
export const metadata: Metadata = { title: "PayOn", description: "Pay any bill with any token you hold." };
export default function Layout({ children }: { children: ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
