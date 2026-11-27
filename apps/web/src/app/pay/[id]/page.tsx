import Link from "next/link";
import { Checkout } from "@/components/checkout";
import { CheckoutError, id, readCheckout } from "@/server/checkout";

export const dynamic = "force-dynamic";

export default async function PayPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ t?: string | string[] }>;
}) {
  const givenToken = (await searchParams).t;
  const token = typeof givenToken === "string" ? givenToken : "";
  try {
    const payment = await readCheckout(id((await params).id), token);
    return <main className="shell checkout-shell"><Checkout payment={payment} token={token} /></main>;
  } catch (error) {
    const missing = error instanceof CheckoutError && error.status === 404;
    return <main className="shell checkout-shell"><section className="checkout-card">
      <h1>{missing ? "Checkout not found" : "Checkout unavailable"}</h1>
      <p>{missing ? "Check the link with the merchant." : "Try opening your payment link again in a moment."}</p>
      <Link href="/" className="text-link">Go to Merchant</Link>
    </section></main>;
  }
}
