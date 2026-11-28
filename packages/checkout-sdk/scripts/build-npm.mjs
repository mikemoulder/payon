// Builds the publishable npm package into packages/checkout-sdk/npm/ (not committed):
// compiled ESM with the shared schemas bundled in, zod as a dependency, the hand-written
// declarations in publish/index.d.ts, the package README and the licence.
// Run from the repository root: node packages/checkout-sdk/scripts/build-npm.mjs
import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "npm");
const workspace = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const zod = JSON.parse(readFileSync(join(root, "..", "contracts", "package.json"), "utf8")).dependencies.zod;

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "dist"), { recursive: true });
await build({
  entryPoints: [join(root, "src", "index.ts")], outfile: join(out, "dist", "index.js"),
  bundle: true, format: "esm", platform: "node", target: "node18", external: ["zod"], legalComments: "none",
});
for (const file of ["index.d.ts", "README.md", "LICENSE"]) copyFileSync(join(root, "publish", file), join(out, file));
writeFileSync(join(out, "package.json"), JSON.stringify({
  name: process.env.PACKAGE_NAME ?? "payon-checkout",
  version: workspace.version,
  description: "Server-side client for PayOn checkouts: USDC payments on Solana, verified on chain before you fulfil.",
  keywords: ["payon", "solana", "usdc", "payments", "checkout", "pollar", "solana-pay"],
  homepage: "https://getpayon.vercel.app/docs",
  license: "MIT",
  type: "module",
  exports: { ".": { types: "./index.d.ts", import: "./dist/index.js" } },
  types: "./index.d.ts",
  files: ["dist", "index.d.ts"],
  engines: { node: ">=18" },
  sideEffects: false,
  dependencies: { zod: "^" + zod },
}, null, 2) + "\n");
console.log("built", out);
