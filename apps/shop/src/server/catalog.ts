/** Tollmark's range. Prices are integer USDC base units (6 decimals), as PayOn takes them. */
export const sizes = ["S", "M", "L", "XL"] as const;
export type Size = (typeof sizes)[number];

export const catalog = {
  "flannel-overshirt": { name: "Flannel overshirt", amount: "8400000", image: "/assets/img/photo-f82148241-500.jpg" },
  "denim-jacket": { name: "Denim work jacket", amount: "12600000", image: "/assets/img/photo-f194512665-500.jpg" },
  "wool-jumper": { name: "Wool crew jumper", amount: "9800000", image: "/assets/img/photo-f49108519-500.jpg" },
  "twill-chinos": { name: "Twill chinos", amount: "7200000", image: "/assets/img/photo-f118271224-500.jpg" },
} as const;
export type ItemId = keyof typeof catalog;

export function isItem(value: unknown): value is ItemId {
  return typeof value === "string" && Object.hasOwn(catalog, value);
}

export function isSize(value: unknown): value is Size {
  return typeof value === "string" && (sizes as readonly string[]).includes(value);
}

export function usdc(baseUnits: string) {
  const text = baseUnits.padStart(7, "0");
  return text.slice(0, -6) + "." + text.slice(-6, -4);
}
