import type { Metadata } from "next";
import { CartView } from "@/components/cart-view";
import { visitor } from "@/server/locale";
export const metadata: Metadata = { title: "Your cart" };
export default async function Cart() {
  const { currency } = await visitor();
  return <main className="px-[var(--margin)] pt-6"><h1 className="display text-[clamp(28px,4vw,56px)]">Your cart</h1><CartView key={currency} currency={currency} /></main>;
}
