"use client";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { formatUsdc } from "@devpack/contracts";
import { checkoutApi, SignIn, signOut, useSolanaWallet, useVerifiedSession, WalletProvider } from "./auth";
import { PollarMark, TokenIcon } from "./brand";
import { Icon } from "./icons";

/**
 * A customer's own Pollar wallet, outside any checkout. Pollar is an embedded wallet: it has no app of
 * its own, so its screens (balance, receive, send, history, recovery and phrase export) show only
 * where an app opens them. This page opens them for PayOn's customers.
 */
export function CustomerWallet() {
  return <WalletProvider><WalletGate /></WalletProvider>;
}

function WalletGate() {
  const session = useVerifiedSession();
  const { pollar, address } = useSolanaWallet();
  return <section className="checkout-card">
    <div className="checkout-heading">
      <span className="channel-icon"><PollarMark size={22} /></span>
      <div><p className="overline">Pay with Pollar</p><h1>Your Pollar wallet</h1></div>
    </div>
    {session === undefined ? <p role="status" className="hint">Checking your session…</p>
      : !session ? <>
        <p className="hint">Sign in with the email you paid with. Pollar keeps one Solana wallet for it on PayOn.</p>
        <SignIn audience="buyer" />
      </>
      : !address ? <div className="form-stack">
        <p className="hint">Your Pollar wallet is still loading for {session.user.email}.</p>
        <button className="button primary" onClick={pollar.openLoginModal}>Open Pollar</button>
      </div>
      : <WalletPanel session={session} address={address} pollar={pollar} />}
  </section>;
}

function WalletPanel({ session, address, pollar }: { session: Session; address: string; pollar: ReturnType<typeof useSolanaWallet>["pollar"] }) {
  const [usdc, setUsdc] = useState<string | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const read = useCallback(async () => {
    try {
      const data = await checkoutApi(`/api/v1/wallet/usdc?address=${encodeURIComponent(address)}`, session) as { usdc: string | null };
      setUsdc(data.usdc);
    } catch { setUsdc(null); }
  }, [address, session]);
  useEffect(() => {
    void read();
    const again = () => void read();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [read]);

  return <div className="form-stack">
    <div className="checkout-total">
      <span>Balance</span>
      <div><strong>{usdc === undefined ? "…" : usdc === null ? "—" : formatUsdc(usdc)}</strong> <span className="total-unit"><TokenIcon asset="USDC" size={22} />USDC</span></div>
    </div>
    <div className="copy-row">
      <code title={address}>{address.slice(0, 6)}…{address.slice(-6)}</code>
      <button type="button" className="button secondary small" onClick={() => {
        void navigator.clipboard?.writeText(address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); });
      }}><Icon name={copied ? "check" : "copy"} size={16} />{copied ? "Copied" : "Copy address"}</button>
    </div>
    <p className="hint">Signed in as {session.user.email}. This is a Solana devnet wallet; send it only devnet USDC or SOL.</p>
    <div className="wallet-actions">
      <button type="button" className="button primary" onClick={() => pollar.openRampModal({ direction: "buy", asset: "USDC" })}><Icon name="deposit" />Add USDC</button>
      <button type="button" className="button secondary" onClick={() => pollar.openReceiveModal()}><Icon name="receive" />Receive</button>
      <button type="button" className="button secondary" onClick={() => pollar.openSendModal()}><Icon name="withdraw" />Send</button>
      <button type="button" className="button secondary" onClick={() => pollar.openTxHistoryModal()}><Icon name="history" />History</button>
    </div>
    <div className="form-stack">
      <button type="button" className="button secondary" onClick={() => pollar.openRecoveryModal()}><Icon name="shield" />Back up or export this wallet</button>
      <p className="hint">Add a passkey or recovery email, or export the recovery phrase to use this wallet in Phantom or Solflare. Keep the phrase private: anyone who has it controls the wallet.</p>
    </div>
    <p className="powered"><PollarMark size={16} /> Secured by Pollar Auth</p>
    <button type="button" className="button secondary" onClick={() => void signOut(pollar)}><Icon name="signOut" />Sign out</button>
  </div>;
}
