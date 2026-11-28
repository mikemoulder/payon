// Renders PayOn's Android icons and its Solana dApp Store icon and banner from one mark.
// Run from the repository root: node apps/merchant/scripts/brand-assets.mjs [path/to/home-screenshot.png]
// The banner text uses Inter, which must be installed for fontconfig (for example in ~/.fonts).
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const ink = "#0B0B0C", paper = "#F5F4F0";
const images = "apps/merchant/assets/images", store = "apps/merchant/store";
mkdirSync(store, { recursive: true });

// The web favicon's "P", drawn on a 24-unit grid, scaled into any box.
const mark = (size, x, y, color, stroke = 2.2) =>
  `<g transform="translate(${x} ${y}) scale(${size / 24})"><path d="M7 18V6h5.2a3.8 3.8 0 0 1 0 7.6H9.6" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const png = (body, w, h, file) => sharp(svg(w, h, body)).png().toFile(file);

// App icon: full bleed ink square (launchers round it), the P centred.
await png(`<rect width="1024" height="1024" fill="${ink}"/>${mark(700, 162, 162, paper)}`, 1024, 1024, `${images}/icon.png`);
// Adaptive icon: transparent foreground with the P inside the 66% safe zone, solid ink background, monochrome mark.
await png(mark(300, 106, 106, paper), 512, 512, `${images}/android-icon-foreground.png`);
await png(`<rect width="512" height="512" fill="${ink}"/>`, 512, 512, `${images}/android-icon-background.png`);
await png(mark(300, 106, 106, "#000000"), 512, 512, `${images}/android-icon-monochrome.png`);
// Splash: the P on transparent, shown over the splash background colour.
await png(mark(640, 192, 192, ink), 1024, 1024, `${images}/splash-icon.png`);
await png(`<rect width="48" height="48" rx="10" fill="${ink}"/>${mark(40, 4, 4, paper)}`, 48, 48, `${images}/favicon.png`);

// dApp Store: 512 px icon with a solid background (no transparency allowed).
await png(`<rect width="512" height="512" fill="${ink}"/>${mark(350, 81, 81, paper)}`, 512, 512, `${store}/icon-512.png`);

// dApp Store banner, 1200 x 600: wordmark, promise and the app's Home screen in a phone outline.
const shot = process.argv[2];
const text = `
  <rect width="1200" height="600" fill="${ink}"/>
  <rect x="72" y="72" width="64" height="64" rx="16" fill="${paper}"/>${mark(52, 78, 78, ink, 2.4)}
  <text x="152" y="118" font-family="Inter" font-weight="700" font-size="34" fill="${paper}" letter-spacing="-0.5">PayOn</text>
  <text x="72" y="268" font-family="Inter" font-weight="700" font-size="58" fill="${paper}" letter-spacing="-2">Get paid in USDC</text>
  <text x="72" y="336" font-family="Inter" font-weight="700" font-size="58" fill="${paper}" letter-spacing="-2">at the counter.</text>
  <text x="72" y="402" font-family="Inter" font-weight="500" font-size="24" fill="#A3A3A9">Charge with a QR, see every sale verified on</text>
  <text x="72" y="436" font-family="Inter" font-weight="500" font-size="24" fill="#A3A3A9">Solana, cash out to your bank through Pollar.</text>
  <text x="72" y="528" font-family="Inter" font-weight="600" font-size="18" fill="#6C6C73" letter-spacing="1.5">SOLANA · USDC · POLLAR</text>`;
const layers = [];
if (shot) {
  const h = 520, w = Math.round(h * 390 / 844), x = 1200 - 80 - w, y = 56;
  const radius = 34;
  const screen = await sharp(shot).resize(w, h, { fit: "cover", position: "top" })
    .composite([{ input: svg(w, h, `<rect width="${w}" height="${h}" rx="${radius}" fill="#fff"/>`), blend: "dest-in" }]).png().toBuffer();
  layers.push({ input: svg(w + 16, h + 16, `<rect width="${w + 16}" height="${h + 16}" rx="${radius + 8}" fill="#1E1E22"/>`), left: x - 8, top: y - 8 });
  layers.push({ input: screen, left: x, top: y });
}
await sharp(svg(1200, 600, text)).composite(layers).png().toFile(`${store}/banner-1200x600.png`);
console.log("wrote icons to", images, "and dApp Store icon and banner to", store);
