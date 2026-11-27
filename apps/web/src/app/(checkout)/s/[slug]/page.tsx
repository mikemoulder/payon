import { CounterCheckout } from "@/components/counter-checkout";
import { publicStore } from "@/server/checkout";
export const dynamic = "force-dynamic";

export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  try {
    const { name, slug } = await publicStore((await params).slug);
    return <main className="shell checkout-shell"><CounterCheckout name={name} slug={slug} /></main>;
  } catch {
    return <main className="shell checkout-shell"><section className="checkout-card">
      <h1>Store unavailable</h1><p>Check the payment link with the merchant.</p>
    </section></main>;
  }
}
