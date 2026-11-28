import { address, createNoopSigner, type Address, type Instruction } from '@solana/kit'
import {
  findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction, getTransferCheckedInstruction, TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token'
import { devnetUsdcMint, usdcDecimals } from '@devpack/contracts'
import { isNetworkFailure } from './network'

const mint = address(devnetUsdcMint)

/**
 * A merchant moving devnet USDC from the wallet on this phone into the store's Pollar settlement
 * wallet: create the store's USDC account if it is missing (idempotent, paid by the sender), then
 * one checked transfer of the exact base units. The phone's wallet signs and sends it through Mobile
 * Wallet Adapter; PayOn records it as a deposit once Solana finalizes it.
 */
export async function topUpInstructions(from: Address, to: Address, baseUnits: bigint): Promise<Instruction[]> {
  if (baseUnits <= 0n) throw new Error('Enter an amount greater than zero.')
  if (from === to) throw new Error('This wallet is already the store’s settlement wallet.')
  const owner = createNoopSigner(from)
  const [[source], [destination]] = await Promise.all([
    findAssociatedTokenPda({ owner: from, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }),
    findAssociatedTokenPda({ owner: to, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }),
  ])
  return [
    getCreateAssociatedTokenIdempotentInstruction({ payer: owner, ata: destination, owner: to, mint }),
    getTransferCheckedInstruction({ source, mint, destination, authority: owner, amount: baseUnits, decimals: usdcDecimals }),
  ]
}

/** The devnet USDC this wallet holds, in base units (0 when it has no USDC account yet). */
export async function usdcHeld(rpc: { getTokenAccountBalance: (account: Address) => { send: () => Promise<{ value: { amount: string } }> } }, owner: Address) {
  const [account] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS })
  try { return BigInt((await rpc.getTokenAccountBalance(account).send()).value.amount) } catch (cause) {
    // Only a missing USDC account means "none"; a network failure is reported as one.
    if (isNetworkFailure(cause)) throw cause
    return 0n
  }
}
