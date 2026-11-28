/**
 * The real marks of what PayOn works with: Pollar, Solana, USDC and SOL, and the Solana Pay
 * wallets. Files in public/brand (sources and licences in public/brand/NOTICE.txt); each logo is a
 * trademark of its owner. Decorative next to a name that says the same, so alt is empty there.
 */

/** Pollar's mark: the blue one on light grounds, the white one on dark. */
export function PollarMark({ size = 20, label }: { size?: number; label?: string }) {
  return <span className="brand-mark brand-pollar" style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <img className="on-light" src="/brand/pollar-light.png" width={size} height={size} alt="" />
    <img className="on-dark" src="/brand/pollar-dark.png" width={size} height={size} alt="" />
  </span>;
}

export function TokenIcon({ asset, size = 18 }: { asset: "USDC" | "SOL"; size?: number }) {
  return <img className="brand-mark" src={asset === "USDC" ? "/brand/token-usdc.svg" : "/brand/token-sol.svg"} width={size} height={size} alt="" aria-hidden="true" />;
}

export function SolanaMark({ size = 14 }: { size?: number }) {
  return <img className="brand-mark" src="/brand/network-solana.svg" width={size} height={size} alt="" aria-hidden="true" />;
}

const wallets = [["Phantom", "/brand/wallet-phantom.svg"], ["Solflare", "/brand/wallet-solflare.svg"], ["Backpack", "/brand/wallet-backpack.svg"]] as const;

/** Phantom, Solflare and Backpack, overlapped like a stack of app icons. */
export function WalletMarks({ size = 22 }: { size?: number }) {
  return <span className="wallet-marks" role="img" aria-label="Phantom, Solflare and Backpack">
    {wallets.map(([name, src]) => <img key={name} src={src} width={size} height={size} alt="" />)}
  </span>;
}

/** The network chip in every bar: the Solana mark and the cluster. */
export function DevnetChip() {
  return <span className="env-chip"><SolanaMark size={14} /> Solana devnet</span>;
}
