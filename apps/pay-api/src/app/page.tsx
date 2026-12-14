import { Till } from "@/components/till";
import { rates } from "@/server/coingecko";
export const dynamic = "force-dynamic";
export default async function Page() {
  const initial = await rates().catch(() => null);
  return <><header className="bar"><a className="brand" href="/">PayOn</a><a className="quiet" href="https://github.com/mikemoulder/payon/releases">Get the Android app</a></header><Till initial={initial} /></>;
}
