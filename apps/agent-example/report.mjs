import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";

const usdcMint = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

/** The paid service: a plain-text summary of a devnet wallet, read from finalized chain state. */
export async function walletReport(address, rpc, connection = new Connection(rpc, "finalized")) {
  const owner = new PublicKey(address);
  const [lamports, tokens, history] = await Promise.all([
    connection.getBalance(owner, "finalized"),
    connection.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(usdcMint) }, "finalized"),
    connection.getSignaturesForAddress(owner, { limit: 25 }, "finalized"),
  ]);
  const usdc = tokens.value.reduce((sum, account) => sum + BigInt(account.account.data.parsed.info.tokenAmount.amount), 0n);
  const failed = history.filter((entry) => entry.err).length;
  const latest = history[0]?.blockTime ? new Date(history[0].blockTime * 1000).toISOString() : "none";
  return [
    `Wallet report for ${address} (Solana devnet, finalized)`,
    `  SOL:   ${(lamports / LAMPORTS_PER_SOL).toFixed(9).replace(/0+$/, "").replace(/\.$/, ".0")}`,
    `  USDC:  ${formatUsdc(usdc)}`,
    `  Last ${history.length} transactions: ${history.length - failed} succeeded, ${failed} failed`,
    `  Most recent activity: ${latest}`,
  ].join("\n");
}

export function formatUsdc(units) {
  const text = units.toString().padStart(7, "0");
  return text.slice(0, -6) + "." + text.slice(-6).replace(/0+$/, "").padEnd(2, "0");
}
