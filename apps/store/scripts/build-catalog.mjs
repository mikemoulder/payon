// Tollmark's range: 50 pieces picked by hand from Hubit's catalogue snapshot (github.com/mikemoulder/Hubit,
// data/catalog-snapshot.json). Each keeps its real photos, sizes and stock, and costs 1% of its real price.
// Run: node scripts/build-catalog.mjs <path to catalog-snapshot.json>
import { readFileSync, writeFileSync } from "node:fs";

const snapshot = JSON.parse(readFileSync(process.argv[2], "utf8"));
const stores = Object.fromEntries(snapshot.sources.map((s) => [s.id, s.name]));
const W = ["women"], M = ["men"], ALL = ["women", "men"];

const picks = {
  tees: [
    ["taylorstitch-7759503753293", M, "Organic cotton shop tee", "Port twist"],
    ["tentree-8462677573818", W, "Juniper T-shirt", "Blue"],
    ["cncpts-8158578081855", M, "T-Logo tee", "Cloud white"],
    ["outdoorvoices-7585347665998", W, "CloudKnit cami", "Grey"],
    ["bodega-15398101418058", ALL, "Logo pocket T-shirt", "Green"],
    ["taylorstitch-7759503720525", M, "Short sleeve waffle crew", "Saffron"],
  ],
  shirts: [
    ["taylorstitch-7759503294541", M, "Shore shirt", "Midnight check wool"],
    ["taylorstitch-7759504375885", M, "The Jack shirt", "Mulch check"],
    ["sneakerpolitics-9372432302268", M, "Crinkled flannel", "Red and white"],
    ["sneakerpolitics-9164748980412", M, "Denim western shirt", "Blue"],
    ["bodega-15398074318922", ALL, "3-pocket work shirt", "Natural and blue"],
  ],
  knitwear: [
    ["tentree-8462671347898", W, "Elm hoodie", "Blue"],
    ["cotopaxi-7958370025533", W, "Flag pullover hoodie", null],
    ["tentree-10379067326650", W, "Moray sweater", "Blue"],
    ["taylorstitch-7759504965709", M, "Marston sweater", "Marine yak wool"],
    ["cncpts-8158577688639", M, "Fleece pullover", "Dusty pink"],
  ],
  jackets: [
    ["tentree-8143576760506", W, "Harwood puffer", "Black"],
    ["cncpts-7921946951743", W, "Bonded crepe cropped blazer", "Black"],
    ["cotopaxi-7958386540605", W, "Rayu rain jacket", null],
    ["taylorstitch-7759502213197", M, "Field jacket", "Burnt olive ripstop"],
    ["taylorstitch-7759504113741", M, "Alta jacket", "Montana plaid fleece"],
    ["cncpts-8158577328191", M, "Skogar down jacket", "Light beige"],
  ],
  trousers: [
    ["outdoorvoices-8069686984782", W, "RecTrek 29\" pant", null],
    ["outdoorvoices-8069685477454", W, "TechSweat Core 7/8 legging", null],
    ["taylorstitch-7759505522765", M, "Breakwater pant", "Coal ripstop"],
    ["cncpts-8158577459263", M, "Overdyed corduroy pant", "Khaki"],
    ["bodega-15398093291594", ALL, "5-pocket jean", "Blue"],
  ],
  shorts: [
    ["outdoorvoices-8069686788174", W, "RecTrek cargo short", null],
    ["outdoorvoices-8069686263886", W, "Hudson 2.5\" short", null],
    ["cotopaxi-7958366453821", M, "Cambio 7\" short", null],
  ],
  dresses: [
    [/Printed Double Satin Mini Strap Dress/i, W, "Double satin mini strap dress", "Black"],
    [/Printed Double Satin Corset Skirt/i, W, "Double satin corset skirt", "Black"],
    [/Adeline Dress/i, W, "Adeline dress", "Snow white"],
    ["cncpts-7916516933695", W, "Lila dress", "Brown"],
    ["cotopaxi-7958378446909", W, "Losdos romper", null],
  ],
  shoes: [
    ["allbirds-7258384564304", W, "Canvas Runner NZ", "Deep navy stripes"],
    ["rothys-7616329875550", W, "D'Orsay Point flat", "Daffodil stripe"],
    ["rothys-9055351799902", W, "Penny clog", "Caramel"],
    ["rothys-7757078954078", W, "Jodhpur boot", "Black"],
    ["cncpts-8202315661375", W, "Classic Ultra Mini boot", "Black"],
    ["allbirds-7205211570256", M, "Cruiser slip on", "Natural black"],
    ["rothys-7759411249246", M, "Court sneaker", "Deep navy"],
    ["kith-8286885052544", M, "750 sneaker", "Black and angora"],
    ["undefeated-6702800568581", M, "Premium Authentic 44", "Field black"],
    ["undefeated-6702766719237", M, "Premium 6-inch boot", "Olive"],
  ],
  accessories: [
    ["taylorstitch-7759505621069", ALL, "Seafarer beanie", "Ember donegal"],
    ["tentree-8106126377146", ALL, "Sasquatch Peak hat", "Green"],
    ["taylorstitch-7759504048205", ALL, "Fireside scarf", "Eddy plaid"],
    ["bodega-8234801922122", ALL, "Corduroy tote", null],
    ["sneakerpolitics-9548851544252", ALL, "Dune sunglasses", "Black tint"],
  ],
};

const sizeNames = { SM: "S", MD: "M", LG: "L", "2X": "XXL", "2XL": "XXL" };
const brandNames = { UGG: "UGG", VANS: "Vans", TIMBERLAND: "Timberland", GANNI: "Ganni" };
const items = [];
for (const [category, rows] of Object.entries(picks)) for (const [pick, people, title, colour] of rows) {
  const item = snapshot.listings.find((l) => typeof pick === "string" ? `${l.sourceId}-${l.externalId}` === pick : pick.test(l.title));
  if (!item || item.currency !== "USD") throw new Error("Not in the snapshot: " + pick);
  // "Blue / S" is a colour and a size. A listing in several colours keeps the one with the most sizes left.
  const colours = new Map();
  for (const v of item.variants) {
    const parts = v.title.split(" / ").map((p) => p.trim()).filter((p) => p && p !== "-");
    if (v.title.includes("||")) continue;
    const raw = (parts.pop() ?? "").replace(/^(X{0,2}[SL]|M) - \d+$/, "$1");
    const size = /^(default title|o\/?s|one size.*)?$/i.test(raw) ? "One size" : sizeNames[raw.toUpperCase()] ?? raw;
    const list = colours.get(parts.join(" ")) ?? [];
    if (!list.some((s) => s.size === size)) list.push({ size, stock: v.available, price: v.priceMinor });
    colours.set(parts.join(" "), list);
  }
  const left = (list) => list.filter((s) => s.stock).length;
  const [own, sizes] = [...colours].sort((a, b) => left(b[1]) - left(a[1]))[0];
  if (!left(sizes)) throw new Error("Sold out: " + item.title);
  if (sizes.length === 1) sizes[0].size = "One size";
  const listCents = sizes.find((s) => s.stock).price;
  items.push({
    id: title.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    title, brand: brandNames[item.brand.toUpperCase()] ?? item.brand.replace(/[-_]Amigos.*$/i, ""), category, people, colour: colour ?? (own || null),
    store: stores[item.sourceId], url: item.url, images: item.images.slice(0, 4), listCents, usdCents: Math.round(listCents / 100),
    sizes: sizes.map(({ size, stock }) => ({ size, stock })), about: item.description.replace(/\s+/g, " ").trim().replace(/^(.{0,420})([.!?])\s.*$/s, "$1$2"),
  });
}
if (new Set(items.map((i) => i.id)).size !== items.length) throw new Error("Two pieces share an id");
writeFileSync(new URL("../data/catalog.json", import.meta.url), "[\n" + items.map((i) => JSON.stringify(i)).join(",\n") + "\n]\n");
console.log(items.length, "pieces; women", items.filter((i) => i.people.includes("women")).length, "men", items.filter((i) => i.people.includes("men")).length);
