import { devnetUsdcMint } from "@devpack/contracts";
import type { ParsedTransactionWithMeta } from "@solana/web3.js";
import { usdcAccount } from "./verify-transfer";

export type IncomingDeposit = { asset: "USDC" | "SOL"; amount: bigint; source: string | null };

/**
 * Reads what a finalized transaction actually delivered to a merchant wallet.
 *
 * Amounts come from the balance changes Solana recorded, not from instruction
 * arguments, so the result is what the merchant received. SOL is the lamport
 * increase on the wallet itself. USDC is the increase on the wallet's canonical
 * devnet USDC account. Transactions the wallet signed are the merchant moving its own
 * funds, such as a withdrawal or a swap, and are not treated as customer payments.
 */
export function incomingDeposits(tx: ParsedTransactionWithMeta, wallet: string): IncomingDeposit[] {
  if (!tx.meta || tx.meta.err) return [];
  const meta = tx.meta;
  const accounts = tx.transaction.message.accountKeys;
  const keys = accounts.map((key) => key.pubkey.toBase58());
  if (accounts.some((key) => key.signer && key.pubkey.toBase58() === wallet)) return [];
  const deposits: IncomingDeposit[] = [];

  const walletIndex = keys.indexOf(wallet);
  if (walletIndex >= 0 && meta.preBalances[walletIndex] !== undefined && meta.postBalances[walletIndex] !== undefined) {
    const received = BigInt(meta.postBalances[walletIndex]) - BigInt(meta.preBalances[walletIndex]);
    if (received > 0n) {
      // The sender is the signer whose SOL fell the most. A sponsor that only paid
      // the fee loses far less than the payer who sent the funds.
      let source: string | null = null;
      let largest = 0n;
      accounts.forEach((key, index) => {
        if (!key.signer || index === walletIndex) return;
        const spent = BigInt(meta.preBalances[index] ?? 0) - BigInt(meta.postBalances[index] ?? 0);
        if (spent > largest) { largest = spent; source = keys[index]; }
      });
      deposits.push({ asset: "SOL", amount: received, source });
    }
  }

  const tokenIndex = keys.indexOf(usdcAccount(wallet));
  if (tokenIndex >= 0) {
    const usdc = (balances: typeof meta.preTokenBalances, index: number) => {
      const entry = balances?.find((balance) => balance.accountIndex === index);
      return entry && entry.mint === devnetUsdcMint && entry.uiTokenAmount.decimals === 6 ? entry : undefined;
    };
    const after = usdc(meta.postTokenBalances, tokenIndex);
    const before = usdc(meta.preTokenBalances, tokenIndex);
    const received = after ? BigInt(after.uiTokenAmount.amount) - BigInt(before?.uiTokenAmount.amount ?? "0") : 0n;
    if (after && after.owner === wallet && received > 0n) {
      let source: string | null = null;
      let largest = 0n;
      for (const entry of meta.preTokenBalances ?? []) {
        if (entry.accountIndex === tokenIndex || entry.mint !== devnetUsdcMint) continue;
        const post = usdc(meta.postTokenBalances, entry.accountIndex);
        const spent = BigInt(entry.uiTokenAmount.amount) - BigInt(post?.uiTokenAmount.amount ?? "0");
        if (spent > largest && entry.owner) { largest = spent; source = entry.owner; }
      }
      deposits.push({ asset: "USDC", amount: received, source });
    }
  }
  return deposits;
}
