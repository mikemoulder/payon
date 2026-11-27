import { CheckoutSummary } from "@/components/checkout";

export default function PreviewPage() {
  return <main className="shell checkout-shell">
    <p className="notice" role="status">Preview only. No wallet connects and no funds move.</p>
    <CheckoutSummary payment={{
      id: "7de33c66-5861-4581-8669-385a4c7c4a86", merchantName: "Field Supply",
      channel: "counter", amount: "12500000", signature: null, status: "open", expiresAt: "2027-01-01T00:00:00Z",
    }} />
  </main>;
}
