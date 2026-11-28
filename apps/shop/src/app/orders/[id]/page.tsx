import { notFound } from "next/navigation";
import { catalog, usdc } from "@/server/catalog";
import { findOrder } from "@/server/orders";
import { orderStatus, type OrderStatus } from "@/server/order-status";
import { OrderState } from "./order-state";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const order = await findOrder(id);
  if (!order) notFound();
  const product = catalog[order.item];
  let initial: OrderStatus | null = null;
  try { initial = await orderStatus(id); } catch { /* the page polls again */ }
  return <>
    <header className="nav">
      <div className="wrap nav__bar">
        <a className="nav__logo" href="/">Tollmark</a>
        <div className="nav__actions"><a className="btn btn--secondary" href="/#range">Back to the range</a></div>
      </div>
    </header>
    <main className="order">
      <div className="wrap order__grid">
        <div className="order__text stack-4">
          <p className="t-label muted">Order {id.slice(0, 8)}</p>
          <h1>{product.name}, size {order.size}</h1>
          <ul className="rows">
            <li><span className="rows__name">Price</span><span className="rows__value">{usdc(order.amount)} USDC</span></li>
            <li><span className="rows__name">Network</span><span className="rows__value">Solana devnet</span></li>
            <li><span className="rows__name">Checkout</span><span className="rows__value">PayOn</span></li>
          </ul>
          <OrderState id={id} amount={usdc(order.amount)} checkoutUrl={order.checkoutUrl} initial={initial} />
        </div>
        <div className="order__photo frame frame--photo">
          <img className="frame__img" src={product.image} alt={product.name} width={500} height={500} />
        </div>
      </div>
    </main>
  </>;
}
