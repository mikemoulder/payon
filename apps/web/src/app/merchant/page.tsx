import { redirect } from "next/navigation";

/** The merchant workspace moved to /dashboard; old links and the Android app's setup link still land. */
export default function MerchantPage() {
  redirect("/dashboard");
}
