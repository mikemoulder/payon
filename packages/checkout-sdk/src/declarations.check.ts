// Fails the typecheck if the published declarations (publish/index.d.ts) drift from the source.
import type * as Published from "../publish/index";
import { MerchantCheckout } from "./index";

type Source = InstanceType<typeof MerchantCheckout>;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const created: Same<Awaited<ReturnType<Source["createPayment"]>>, Published.CreatePaymentResult> = true;
const read: Same<Awaited<ReturnType<Source["getPayment"]>>, Published.PaymentView> = true;
const input: Same<Parameters<Source["createPayment"]>[0], Published.CreatePaymentInput> = true;
export { created, read, input };
