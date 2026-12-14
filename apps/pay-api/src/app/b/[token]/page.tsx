import { headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";
import { BillView } from "@/components/bill";
import { PayError } from "@/server/errors";
import { describe, open } from "@/server/pay";
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const top = <header className="bar"><Link className="brand" href="/">PayOn</Link></header>;
  let bill: ReturnType<typeof describe>;
  try { bill = describe(token, open(token)); } catch (error) {
    if (!(error instanceof PayError)) throw error;
    return <>{top}<main className="bill"><div className="slip"><p className="price" style={{ fontSize: 30 }}>This bill is not valid</p><p className="usdc">Ask the seller to show the QR code again.</p><Link className="cta" href="/">Create a bill</Link></div></main></>;
  }
  const host = (await headers()).get("host") ?? "paywithpayon.vercel.app";
  const origin = process.env.PAYON_ORIGIN || `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const qr = await QRCode.toString(`${origin}/b/${token}`, { type: "svg", margin: 1, errorCorrectionLevel: "L", color: { dark: "#0B0B0C", light: "#FFFFFF" } });
  return <>{top}<BillView token={token} bill={bill} qr={qr} appLink={`payon-app://pay/${token}`} /></>;
}
