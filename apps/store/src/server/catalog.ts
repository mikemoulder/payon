import raw from "../../data/catalog.json";

export type People = "women" | "men";
export type Product = {
  id: string; title: string; brand: string; category: Category; people: People[]; colour: string | null; store: string; url: string; images: string[];
  /** What the real shop charges, and Tollmark's demo price: 1% of it. US cents. */
  listCents: number; usdCents: number; sizes: { size: string; stock: boolean }[]; about: string;
};
export const categories = [
  { id: "tees", label: "T-shirts and tops" }, { id: "shirts", label: "Shirts" }, { id: "knitwear", label: "Hoodies and knitwear" }, { id: "jackets", label: "Jackets and coats" },
  { id: "dresses", label: "Dresses and skirts" }, { id: "trousers", label: "Trousers and jeans" }, { id: "shorts", label: "Shorts" }, { id: "shoes", label: "Shoes" }, { id: "accessories", label: "Accessories" },
] as const;
export type Category = (typeof categories)[number]["id"];

export const catalog = raw as Product[];
export const byId = new Map(catalog.map((p) => [p.id, p]));

export type Query = { people?: People; category?: Category; size?: string; brand?: string; sort?: "low" | "high"; q?: string };
export function readQuery(params: Record<string, string | string[] | undefined>): Query {
  const one = (key: string) => (typeof params[key] === "string" && params[key] ? params[key] as string : undefined);
  const people = one("for"), category = one("cat"), sort = one("sort");
  return {
    people: people === "women" || people === "men" ? people : undefined, category: categories.find((c) => c.id === category)?.id,
    size: one("size"), brand: one("brand"), sort: sort === "low" || sort === "high" ? sort : undefined, q: one("q")?.slice(0, 60),
  };
}

const inStock = (p: Product, size: string) => p.sizes.some((s) => s.size === size && s.stock);
export function find(query: Query, ignore?: keyof Query) {
  const q = { ...query, ...(ignore ? { [ignore]: undefined } : {}) } as Query;
  const words = q.q?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const found = catalog.filter((p) => {
    const text = [p.title, p.brand, p.colour, categories.find((c) => c.id === p.category)!.label, ...p.people].join(" ").toLowerCase();
    return (!q.people || p.people.includes(q.people)) && (!q.category || p.category === q.category) && (!q.size || inStock(p, q.size)) && (!q.brand || p.brand === q.brand) && words.every((w) => text.includes(w));
  });
  if (q.sort) return found.sort((a, b) => (q.sort === "low" ? a.usdCents - b.usdCents : b.usdCents - a.usdCents));
  return q.category ? found : mix(found);
}

/** Takes one piece from each category in turn, so a page never opens with a wall of T-shirts. */
export function mix(products: Product[]) {
  const piles = categories.map((c) => products.filter((p) => p.category === c.id)), out: Product[] = [];
  for (let i = 0; out.length < products.length; i++) for (const pile of piles) if (pile[i]) out.push(pile[i]);
  return out;
}

/** Shoe and waist sizes are offered only inside a department, where a "10" means one thing. */
const letters = ["XXS", "XS", "S", "M", "L", "XL", "XXL"];
export function facets(query: Query) {
  const sizes = new Set(find(query, "size").flatMap((p) => p.sizes.filter((s) => s.stock && s.size !== "One size" && (query.category || letters.includes(s.size))).map((s) => s.size)));
  const brands = new Map<string, number>();
  for (const p of find(query, "brand")) brands.set(p.brand, (brands.get(p.brand) ?? 0) + 1);
  const rank = (size: string) => (letters.includes(size) ? letters.indexOf(size) : 100 + Number(size));
  return {
    categories: categories.map((c) => ({ ...c, count: find({ ...query, category: c.id }).length })).filter((c) => c.count),
    sizes: [...sizes].sort((a, b) => rank(a) - rank(b)), brands: [...brands].sort((a, b) => a[0].localeCompare(b[0])),
  };
}
