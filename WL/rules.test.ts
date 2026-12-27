import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyLots,
  daysBetween,
  evaluateOnchain,
  median,
  TWO_YEARS_DAYS,
} from "./rules";
import type { LiveWallet } from "./types";

const wallet = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const market = "0x3333333333333333333333333333333333333333";
const nft = "0x4444444444444444444444444444444444444444";

function live(partial: Partial<LiveWallet> = {}): LiveWallet {
  return {
    wallet,
    fetchedAt: "2026-01-01T00:00:00.000Z",
    sources: [],
    firstTx: { hash: "0x" + "a".repeat(64), timestamp: 1_600_000_000, href: "" },
    nonce: 4,
    balanceWei: 10n ** 18n,
    ethUsd: 2000,
    nftMoves: [],
    nativeMoves: [],
    wethMoves: [],
    held: [],
    funder: null,
    ...partial,
  };
}

test("median handles odd and even sets", () => {
  assert.equal(median([10, 50, 90]), 50);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.equal(median([]), null);
});

test("wallet younger than 2 years fails the age rule", () => {
  const now = 1_600_000_000 + 100 * 86_400;
  const result = evaluateOnchain(live(), now, new Set(), new Map());
  assert.equal(result.rules[0].pass, false);
  assert.ok((result.ageDays ?? 0) < TWO_YEARS_DAYS);
});

test("free transfers are ignored and paid sales count toward hold time", () => {
  const snapshot = live({
    nftMoves: [
      {
        hash: "0x" + "1".repeat(64),
        timestamp: 1_700_000_000,
        contract: nft,
        tokenId: "1",
        from: other,
        to: wallet,
        name: "Gift",
        standard: "ERC-721",
        amount: 1n,
      },
      {
        hash: "0x" + "2".repeat(64),
        timestamp: 1_700_000_100,
        contract: nft,
        tokenId: "2",
        from: "0x0000000000000000000000000000000000000000",
        to: wallet,
        name: "Mint",
        standard: "ERC-721",
        amount: 1n,
      },
      {
        hash: "0x" + "3".repeat(64),
        timestamp: 1_700_000_100 + 3 * 86_400,
        contract: nft,
        tokenId: "2",
        from: wallet,
        to: market,
        name: "Mint",
        standard: "ERC-721",
        amount: 1n,
      },
    ],
    nativeMoves: [
      {
        hash: "0x" + "3".repeat(64),
        timestamp: 1_700_000_100 + 3 * 86_400,
        from: market,
        to: wallet,
        valueWei: 10n ** 17n,
      },
    ],
  });
  const lots = classifyLots(snapshot, new Set());
  assert.equal(lots.held.length, 1);
  assert.equal(lots.held[0].acquiredBy, "transfer");
  assert.equal(lots.closed.length, 1);
  assert.equal(lots.closed[0].paidSale, true);
  const result = evaluateOnchain(
    snapshot,
    1_700_000_100 + 3 * 86_400,
    new Set(),
    new Map(),
  );
  assert.equal(result.nftsHeld, 0);
  assert.equal(result.nftsSold, 1);
  assert.equal(result.fastFlips, 1);
});

test("daysBetween never goes negative", () => {
  assert.equal(daysBetween(20, 10), 0);
});
