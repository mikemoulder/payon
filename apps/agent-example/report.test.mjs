import assert from "node:assert/strict";
import { test } from "node:test";
import { formatUsdc, walletReport } from "./report.mjs";

test("formats USDC base units", () => {
  assert.equal(formatUsdc(0n), "0.00");
  assert.equal(formatUsdc(500000n), "0.50");
  assert.equal(formatUsdc(12345678n), "12.345678");
});

test("builds the report from finalized balances and history", async () => {
  const connection = {
    getBalance: async () => 1_500_000_000,
    getParsedTokenAccountsByOwner: async () => ({ value: [{ account: { data: { parsed: { info: { tokenAmount: { amount: "2500000" } } } } } }] }),
    getSignaturesForAddress: async () => [{ err: null, blockTime: 1_795_000_000 }, { err: { InstructionError: [] }, blockTime: null }],
  };
  const report = await walletReport("HScPza67v8A4QiXd1iEw5aD84toUFUJMxhoStzxMC5X5", "", connection);
  assert.match(report, /SOL: {3}1\.5\n/);
  assert.match(report, /USDC: {2}2\.50/);
  assert.match(report, /Last 2 transactions: 1 succeeded, 1 failed/);
});
