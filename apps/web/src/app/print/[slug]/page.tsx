import Image from "next/image";
import QRCode from "qrcode";
import { PrintButton } from "@/components/print-button";
import { env, publicStore } from "@/server/checkout";
export const dynamic = "force-dynamic";

export default async function PrintStoreSign({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ label?: string; message?: string }>;
}) {
  try {
    const { name, slug } = await publicStore((await params).slug);
    const fields = await searchParams;
    const label = typeof fields.label === "string" ? fields.label.trim().slice(0, 60) : "";
    const message = typeof fields.message === "string" ? fields.message.trim().slice(0, 140) : "";
    const checkout = new URL("/s/" + slug, env("APP_ORIGIN"));
    const qr = await QRCode.toDataURL(checkout.toString(), { width: 360, margin: 4, errorCorrectionLevel: "M" });
    return <main className="shell checkout-shell sign-shell">
      <section className="checkout-card print-sign">
        <p className="overline">Pay with USDC</p>
        <h1>{label || name}</h1>
        <Image unoptimized src={qr} width={270} height={270} alt="QR code for this store’s checkout" />
        <p>{message || "Scan to enter your amount and pay."}</p>
        <p className="hint">Solana devnet · Test funds</p>
      </section>
      <form className="form-stack print-controls" method="get">
        <label>Sign heading<input name="label" maxLength={60} defaultValue={label} placeholder={name} /></label>
        <label>Instructions<input name="message" maxLength={140} defaultValue={message} placeholder="Scan to enter your amount and pay." /></label>
        <button className="button secondary">Update sign</button>
      </form>
      <PrintButton />
    </main>;
  } catch {
    return <main className="shell checkout-shell"><section className="checkout-card"><h1>Sign unavailable</h1><p>Check your merchant payment link.</p></section></main>;
  }
}
