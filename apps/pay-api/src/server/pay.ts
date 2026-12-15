import { ComputeBudgetProgram, PublicKey, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { billId, billReference, decodeBill, encodeBill, newBill, toUsdc, type Bill, type Network } from "./bill";
import { chainBalances, connection, createUsdcAccount, findPayment, rehearse, signedBy, tagWithReference, transferUsdc, usdcAccount, usdcUnits, walletAddress } from "./chain";
import { change24h, depth, holdings, markets, rates, safety, swing, type Holding } from "./coingecko";
import type { Currency } from "./currencies";
import { judgePrice, premium, rank, screen, spendableUsd, type Rejection } from "./decide";
import { env } from "./env";
import { PayError } from "./errors";
import { exactOutQuote, swapInstructions, type Quote } from "./jupiter";
import { openSale, readSale, recordPayment, type Merchant, type SaleRequest } from "./sales";
import { submissions, type Submission } from "./store";
import { LOGO, SOL, SOL_RESERVE, USDC } from "./tokens";

const billLifetime = 15 * 60_000;
const quotedTokens = 5;
/** Wallets holding more kinds of token than this are valued by CoinGecko's wallet endpoint instead of one price call. */
const pricedTokens = 90;

export async function createBill(input: { network: Network; currency: Currency; amount: string; recipient: string; label: string }) {
  const recipient = walletAddress(input.recipient).toBase58();
  const [whole, fraction = ""] = input.amount.split(".");
  const fiatMinor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  const { perUsdc, updatedAt } = await rates();
  if (Date.now() - updatedAt > 15 * 60_000) throw new PayError(503, "The exchange rate is out of date. Try again in a minute.", "stale_rate");
  const usdc = toUsdc(fiatMinor, perUsdc[input.currency]);
  if (usdc < 10_000n) throw new PayError(400, "The smallest bill is one US cent.", "too_small");
  if (usdc > 1_000_000_000n) throw new PayError(400, "The largest bill is 1,000 USDC.", "too_large");
  const token = encodeBill(newBill({ network: input.network, currency: input.currency, fiatMinor, usdc, recipient, expiresAt: Date.now() + billLifetime, label: input.label }), env.billSecret());
  return { token, bill: describe(token, open(token)) };
}

export const open = (token: string) => decodeBill(token, env.billSecret());

export function describe(token: string, bill: Bill) {
  return {
    network: bill.network, currency: bill.currency, fiatMinor: bill.fiatMinor.toString(), usdc: bill.usdc.toString(), recipient: bill.recipient, label: bill.label,
    expiresAt: bill.expiresAt, reference: billReference(token), rate: Number(bill.fiatMinor) / 100 / (Number(bill.usdc) / 1e6),
  };
}

export async function billState(token: string) {
  const bill = open(token);
  const receipt = await findPayment(token, bill);
  if (receipt) await recordPayment(token, bill, receipt);
  const status = receipt ? (receipt.final ? "paid" : "confirming") : Date.now() > bill.expiresAt ? "expired" : "open";
  return { bill: describe(token, bill), status, receipt };
}

/** A merchant's sale and the state of its bill, read from the chain. */
async function saleView(sale: Awaited<ReturnType<typeof readSale>>) {
  return { id: sale.id, token: sale.bill_token, orderReference: sale.order_reference, ...(await billState(sale.bill_token)) };
}
export async function createSale(merchant: Merchant, input: SaleRequest) {
  return saleView(await openSale(merchant, input, createBill, async (token) => ["paid", "confirming"].includes((await billState(token)).status)));
}
export const getSale = async (merchant: Merchant, id: string) => saleView(await readSale(merchant, id));

function payable(token: string, wallet: PublicKey) {
  const bill = open(token);
  if (Date.now() > bill.expiresAt) throw new PayError(410, "This bill has expired. Ask the seller for a new one.", "expired");
  if (bill.recipient === wallet.toBase58()) throw new PayError(400, "This bill pays the wallet you are using.", "self");
  return bill;
}

async function refusePaid(token: string, bill: Bill) {
  if (await findPayment(token, bill)) throw new PayError(409, "This bill is already paid.", "paid");
}

/** Balance screen: what the wallet holds, and how much of it could really pay for something. */
export async function walletView(address: string, network: Network, extra: string[] = []) {
  const wallet = walletAddress(address);
  const { perUsdc } = await rates();
  const perUsd = Object.fromEntries(Object.entries(perUsdc).map(([code, rate]) => [code, rate / perUsdc.USD]));
  if (network === "devnet") {
    const chain = await chainBalances(wallet, network);
    const usdc = chain.tokens.get(USDC.devnet) ?? 0n;
    const value = Number(usdc) / 1e6;
    // Practice SOL pays network fees only, so it is listed without a value.
    const tokens = [{ mint: USDC.devnet, symbol: "USDC", name: "Test USDC", image: LOGO.USDC, decimals: 6, raw: usdc.toString(), valueUsd: value, spendableUsd: value, liquidityUsd: null, change24h: null, imported: false },
      { mint: SOL, symbol: "SOL", name: "Test SOL", image: LOGO.SOL, decimals: 9, raw: chain.lamports.toString(), valueUsd: 0, spendableUsd: 0, liquidityUsd: null, change24h: null, imported: false },
      ...extra.filter((mint) => mint !== USDC.devnet && mint !== SOL).map((mint) => ({ mint, symbol: mint.slice(0, 4).toUpperCase(), name: "Imported token", image: null, decimals: chain.decimals.get(mint) ?? 0,
        raw: (chain.tokens.get(mint) ?? 0n).toString(), valueUsd: 0, spendableUsd: 0, liquidityUsd: null, change24h: null, imported: true }))];
    return { network, perUsd, totalUsd: value, spendableUsd: value, sol: chain.lamports.toString(), tokens };
  }
  const chain = await chainBalances(wallet, network);
  const priced = await value(wallet, chain);
  const scanned = priced.filter((h) => h.valueUsd >= 0.01).slice(0, 20);
  // Tokens the owner imported are always listed, even when worth under a cent or unknown to CoinGecko.
  const wanted = extra.filter((mint) => !scanned.some((h) => h.mint === mint)).slice(0, 20);
  const unpriced = wanted.filter((mint) => !priced.some((h) => h.mint === mint));
  const names = unpriced.length ? await markets(unpriced).catch(() => new Map<string, { symbol: string; name: string }>()) : new Map<string, { symbol: string; name: string }>();
  const imported: Holding[] = wanted.map((mint) => priced.find((h) => h.mint === mint) ?? { mint, symbol: names.get(mint)?.symbol ?? mint.slice(0, 4).toUpperCase(), name: names.get(mint)?.name ?? "Imported token",
    decimals: chain.decimals.get(mint) ?? 0, raw: chain.tokens.get(mint) ?? 0n, priceUsd: 0, valueUsd: 0 });
  const held = [...scanned, ...imported];
  const [images, depths, changes] = await Promise.all([markets(held.map((h) => h.mint)), Promise.all(held.map((h) => h.mint === USDC.mainnet ? null : h.valueUsd === 0 ? null : depth(h.mint).catch(() => null))),
    change24h(held.map((h) => h.mint)).catch(() => new Map<string, number>())]);
  const tokens = held.map((h, i) => {
    const liquidityUsd = depths[i]?.cashUsd ?? 0;
    return { mint: h.mint, symbol: h.symbol, name: h.name, image: images.get(h.mint)?.image ?? null, decimals: h.decimals, raw: h.raw.toString(),
      // USDC needs no market: it is what the seller receives.
      valueUsd: h.valueUsd, liquidityUsd: h.mint === USDC.mainnet ? null : liquidityUsd, change24h: changes.get(h.mint) ?? null, imported: !scanned.includes(h), spendableUsd: spendableUsd({ valueUsd: h.valueUsd, liquidityUsd, isUsdc: h.mint === USDC.mainnet }) };
  });
  return { network, perUsd, totalUsd: tokens.reduce((sum, t) => sum + t.valueUsd, 0), spendableUsd: tokens.reduce((sum, t) => sum + t.spendableUsd, 0), sol: chain.lamports.toString(), tokens };
}

type Chain = Awaited<ReturnType<typeof chainBalances>>;

/** What the wallet holds, most valuable first: amounts from the chain, prices from CoinGecko. */
async function value(wallet: PublicKey, chain: Chain): Promise<Holding[]> {
  const owned = [...chain.tokens].filter(([mint, raw]) => raw > 0n && mint !== SOL);
  if (chain.lamports > 0n) owned.push([SOL, chain.lamports]);
  if (owned.length > pricedTokens) return holdings(wallet.toBase58());
  const prices = await markets(owned.map(([mint]) => mint));
  return owned.flatMap(([mint, raw]): Holding[] => {
    const market = prices.get(mint), decimals = chain.decimals.get(mint);
    if (!market || decimals === undefined) return [];
    // CoinGecko's on-chain price for USDC itself is sometimes empty. It is the money sellers are paid in, so it counts as a dollar.
    const priceUsd = mint === USDC.mainnet ? market.priceUsd || 1 : market.priceUsd;
    return [{ mint, symbol: mint === SOL ? "SOL" : market.symbol, name: mint === SOL ? "Solana" : market.name, decimals, raw, priceUsd, valueUsd: (Number(raw) / 10 ** decimals) * priceUsd }];
  }).sort((a, b) => b.valueUsd - a.valueUsd);
}

type Option = { mint: string; symbol: string; name: string; image: string | null; decimals: number; expected: string; maximum: string; cost: number; liquidityUsd: number | null; tradesLastHour: number | null; score: number | null; via: string[] };
type Refusal = { mint: string; symbol: string; name: string; image: string | null; valueUsd: number; code: Rejection; reason: string };

const isUsdc = (mint: string, bill: Bill) => mint === USDC[bill.network];
const spendable = (mint: string, chain: Chain) => mint === SOL
  ? (chain.lamports > SOL_RESERVE ? chain.lamports - SOL_RESERVE : 0n) : chain.tokens.get(mint) ?? 0n;

/** Every check for one token. CoinGecko decides whether it is fit to spend, Jupiter gives the exact cost. */
async function assess(holding: Pick<Holding, "mint" | "symbol" | "name" | "decimals" | "valueUsd">, bill: Bill, chain: Chain): Promise<{ option: Option; quote: Quote | null } | { refusal: Refusal }> {
  const billUsd = Number(bill.usdc) / 1e6;
  const available = spendable(holding.mint, chain);
  if (isUsdc(holding.mint, bill)) {
    const refusal = (reason: string): { refusal: Refusal } => ({ refusal: { mint: holding.mint, symbol: "USDC", name: "USD Coin", image: LOGO.USDC, valueUsd: Number(available) / 1e6, code: "balance", reason } });
    if (available < bill.usdc) return refusal(`You have $${(Number(available) / 1e6).toFixed(2)} of it, less than this bill.`);
    return { option: { mint: holding.mint, symbol: "USDC", name: "USD Coin", image: LOGO.USDC, decimals: 6, expected: bill.usdc.toString(), maximum: bill.usdc.toString(), cost: 0, liquidityUsd: null, tradesLastHour: null, score: null, via: [] }, quote: null };
  }
  const [market, pools, risk] = await Promise.all([markets([holding.mint]).then((m) => m.get(holding.mint)), depth(holding.mint), safety(holding.mint).catch(() => null)]);
  // A busy pool's last hour of candles shows whether the price is steady enough to quote. No candles: the other checks decide.
  const swingLastHour = pools.topPool ? await swing(pools.topPool, holding.mint).catch(() => null) : null;
  const decimals = holding.decimals;
  const priceUsd = market?.priceUsd ?? 0;
  const valueUsd = (Number(available) / 10 ** decimals) * priceUsd;
  const base = { mint: holding.mint, symbol: holding.symbol, name: holding.name, image: market?.image ?? null };
  const refuse = (r: { code: Rejection; reason: string }): { refusal: Refusal } => ({ refusal: { ...base, valueUsd, ...r } });
  const failed = screen({ mint: holding.mint, symbol: base.symbol, valueUsd, liquidityUsd: pools.cashUsd, tradesLastHour: pools.tradesLastHour, honeypot: risk?.honeypot ?? false, isUsdc: false, swingLastHour }, billUsd);
  if (failed) return refuse(failed);
  const quote = await exactOutQuote(holding.mint, USDC[bill.network], bill.usdc);
  if (!quote) return refuse({ code: "route", reason: "No exchange can turn it into the exact amount right now." });
  const maximum = BigInt(quote.otherAmountThreshold);
  const cost = premium(maximum, decimals, priceUsd, billUsd);
  const tooDear = judgePrice(cost);
  if (tooDear) return refuse(tooDear);
  if (available < maximum) return refuse({ code: "balance", reason: "You have almost enough, but not once swap costs are included." });
  return { quote, option: { ...base, decimals, expected: quote.inAmount, maximum: quote.otherAmountThreshold, cost: premium(BigInt(quote.inAmount), decimals, priceUsd, billUsd),
    liquidityUsd: pools.cashUsd, tradesLastHour: pools.tradesLastHour, score: risk?.score ?? null, via: [...new Set(quote.routePlan.map((leg) => leg.swapInfo.label ?? "DEX"))] } };
}

async function candidates(wallet: PublicKey, bill: Bill, chain: Chain): Promise<Holding[]> {
  if (bill.network === "devnet") return [{ mint: USDC.devnet, symbol: "USDC", name: "Test USDC", decimals: 6, raw: 0n, priceUsd: 1, valueUsd: 0 }];
  return (await value(wallet, chain)).filter((h) => h.valueUsd >= 0.05 || h.mint === USDC.mainnet);
}

/** The answer to "what should I pay with?": one recommendation, the alternatives, and why the rest are refused. */
export async function payOptions(token: string, address: string) {
  const wallet = walletAddress(address);
  const bill = payable(token, wallet);
  const [{ held, chain }, sellerUsdc] = await Promise.all([chainBalances(wallet, bill.network).then(async (chain) => ({ chain, held: await candidates(wallet, bill, chain) })), usdcUnits(usdcAccount(bill.recipient, bill.network), bill.network), refusePaid(token, bill)]);
  const billUsd = Number(bill.usdc) / 1e6;
  // The most valuable holdings are checked in full. Smaller ones cannot pay this bill, or would add little choice.
  const able = held.filter((h) => isUsdc(h.mint, bill) || h.valueUsd >= billUsd).slice(0, quotedTokens + 1);
  const small = held.filter((h) => !able.includes(h)).filter((h) => h.valueUsd < billUsd).slice(0, 5);
  const results = await Promise.all(able.map((h) => assess(h, bill, chain).catch((error): { refusal: Refusal } => {
    // One token that cannot be checked is refused. It does not take the others down with it.
    console.error("check failed", h.mint, error);
    return { refusal: { mint: h.mint, symbol: h.symbol, name: h.name, image: null, valueUsd: h.valueUsd, code: "unchecked", reason: "PayOn could not check its market just now. Try again in a moment." } };
  })));
  const options = rank(results.flatMap((r) => "option" in r ? [r.option] : []));
  const refusals: Refusal[] = [
    ...results.flatMap((r) => "refusal" in r ? [r.refusal] : []),
    ...small.map((h): Refusal => ({ mint: h.mint, symbol: h.symbol, name: h.name, image: null, valueUsd: h.valueUsd, code: "balance", reason: `You have $${h.valueUsd.toFixed(2)} of it, less than this bill.` })),
  ];
  const listed = [...options, ...refusals];
  const logos = bill.network === "mainnet" && listed.length ? await markets(listed.map((t) => t.mint)).catch(() => null) : null;
  for (const token of listed) token.image ??= logos?.get(token.mint)?.image ?? null;
  const feeNeeded = networkCost(sellerUsdc === null);
  return { options, refusals, checked: results.length, fee: { lamports: feeNeeded.toString(), opensSellerAccount: sellerUsdc === null, enough: chain.lamports >= feeNeeded }, quotedAt: Date.now() };
}

const networkCost = (opensSellerAccount: boolean) => 60_000n + (opensSellerAccount ? 2_039_280n : 0n);

/** Builds the one transaction the customer approves: swap, exact USDC to the seller, and the bill's key. */
export async function buildPayment(token: string, address: string, mint: string) {
  const wallet = walletAddress(address);
  const bill = payable(token, wallet);
  const [{ held, chain }, sellerUsdc] = await Promise.all([chainBalances(wallet, bill.network).then(async (chain) => ({ chain, held: await candidates(wallet, bill, chain) })), usdcUnits(usdcAccount(bill.recipient, bill.network), bill.network), refusePaid(token, bill)]);
  const holding = held.find((h) => h.mint === mint);
  if (!holding) throw new PayError(400, "This wallet does not hold that token.", "not_held");
  if (chain.lamports < networkCost(sellerUsdc === null)) throw new PayError(400, "Your wallet needs a little SOL for the network fee.", "no_fee");
  const verdict = await assess(holding, bill, chain);
  if ("refusal" in verdict) throw new PayError(409, `${verdict.refusal.symbol} cannot pay this bill. ${verdict.refusal.reason}`, verdict.refusal.code);

  const instructions: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units: verdict.quote ? 400_000 : 80_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 })];
  if (sellerUsdc === null) instructions.push(createUsdcAccount(wallet, bill.recipient, bill.network));
  let tables: string[] = [];
  if (verdict.quote) {
    const swap = await swapInstructions(verdict.quote, wallet.toBase58(), usdcAccount(bill.recipient, bill.network).toBase58());
    instructions.push(...swap.instructions);
    tables = swap.lookupTables;
  } else instructions.push(transferUsdc(wallet, bill.recipient, bill.usdc, bill.network));
  instructions.push(tagWithReference(wallet, billReference(token)));

  const rpc = connection(bill.network);
  const [lookups, { blockhash }] = await Promise.all([
    Promise.all(tables.map(async (key) => { const { value } = await rpc.getAddressLookupTable(new PublicKey(key)); if (!value) throw new Error("A lookup table is missing"); return value; })),
    rpc.getLatestBlockhash("confirmed"),
  ]);
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: wallet, recentBlockhash: blockhash, instructions }).compileToV0Message(lookups));
  let wire: Uint8Array;
  try { wire = tx.serialize(); } catch { throw new PayError(409, "This swap route is too long for one payment. Choose another token.", "route"); }
  if (wire.length > 1232) throw new PayError(409, "This swap route is too long for one payment. Choose another token.", "route");
  const rehearsal = await rehearse(tx, bill, false);
  if (!rehearsal.ok) {
    console.error("rehearsal failed", rehearsal.error, rehearsal.logs.slice(-3).join(" | "));
    throw new PayError(409, "A test run of this payment failed, so PayOn stopped it. Nothing was spent. Try again or choose another token.", "rehearsal");
  }
  return { transaction: Buffer.from(wire).toString("base64"), option: verdict.option, opensSellerAccount: sellerUsdc === null };
}

async function claim(next: Submission, token: string, bill: Bill) {
  const store = submissions();
  const held = await store.claim(next);
  if (held.signature === next.signature) return;
  // Another payment holds the bill. It may be replaced only once it can never land.
  await refusePaid(token, bill);
  const height = await connection(bill.network).getBlockHeight("finalized");
  const { value } = await connection(bill.network).getSignatureStatus(held.signature, { searchTransactionHistory: true });
  const dead = value ? value.err !== null && value.confirmationStatus === "finalized" : height > held.lastValidBlockHeight;
  if (!dead || !(await store.replace(held, next))) throw new PayError(409, "Another payment for this bill is in progress. Wait a minute, then check the bill.", "in_progress");
}

/** Sends the signed payment. The same bytes are resent until the network confirms them; nothing new is ever signed here. */
export async function submitPayment(token: string, address: string, signed: string) {
  const wallet = walletAddress(address);
  const bill = open(token);
  let tx: VersionedTransaction;
  const wire = Buffer.from(signed, "base64");
  try { tx = VersionedTransaction.deserialize(wire); } catch { throw new PayError(400, "The wallet returned an unreadable transaction.", "bad_transaction"); }
  if (!signedBy(tx, wallet)) throw new PayError(400, "This payment was not signed by the connected wallet.", "bad_signature");
  if (!tx.message.staticAccountKeys.some((key) => key.toBase58() === billReference(token))) throw new PayError(400, "This transaction does not belong to this bill.", "wrong_bill");
  const signature = encodeSignature(tx.signatures[0]);
  const rpc = connection(bill.network);

  // A phone that lost the connection resends the same payment. It is then already on chain and must not be rehearsed again.
  const known = await rpc.getSignatureStatus(signature, { searchTransactionHistory: true });
  if (!known.value) {
    if (Date.now() > bill.expiresAt + 90_000) throw new PayError(410, "This bill has expired. Ask the seller for a new one.", "expired");
    await refusePaid(token, bill);
    const rehearsal = await rehearse(tx, bill, true);
    if (!rehearsal.ok) {
      console.error("signed rehearsal failed", rehearsal.error, rehearsal.logs.slice(-3).join(" | "));
      throw new PayError(409, "The price moved before the payment was sent. Nothing was spent. Try again.", "rehearsal");
    }
    const { lastValidBlockHeight } = await rpc.getLatestBlockhash("confirmed");
    await claim({ billId: billId(token), signature, lastValidBlockHeight }, token, bill);
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    const { value } = await rpc.getSignatureStatus(signature);
    if (value?.err) throw new PayError(409, "The network rejected the payment. Your tokens were not spent.", "failed");
    if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return { signature, status: "confirming" as const };
    await rpc.sendRawTransaction(wire, { skipPreflight: true, maxRetries: 0 }).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return { signature, status: "sent" as const };
}

const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function encodeSignature(bytes: Uint8Array) {
  let value = BigInt("0x" + Buffer.from(bytes).toString("hex")), text = "";
  while (value > 0n) { text = alphabet[Number(value % 58n)] + text; value /= 58n; }
  for (const byte of bytes) { if (byte !== 0) break; text = "1" + text; }
  return text;
}
