import test from "node:test";
import assert from "node:assert/strict";
import { validCursor } from "./address";
import {
  advanceAccount,
  blockPage,
  checkPage,
  combineActivity,
  decodePositions,
  indexedActivity,
  historyBatch,
  initialPositions,
  positionsAtHead,
  feeds,
} from "./history";
import type { HistoryPage, Scan } from "./types";
const row = {
  hash: "0x" + "a".repeat(64),
  timeStamp: "1507887752",
  from: "a",
  to: "b",
  value: "1000000000000000000",
  blockNumber: "42",
};

test("Ethereum cursors survive a failed feed and exhausted feeds", () => {
  const positions = initialPositions();
  positions[1] = null;
  positions[3] = [42, 2];
  const cursor = Buffer.from(JSON.stringify(positions)).toString("base64url");
  assert.ok(validCursor(cursor, "ethereum"));
  assert.deepEqual(decodePositions(cursor), positions);
  assert.throws(() =>
    decodePositions(Buffer.from("[null]").toString("base64url")),
  );
});
test("pagination re-reads the entire boundary block and advances inside dense blocks", () => {
  const batch = Array(historyBatch).fill(row);
  batch[0] = { ...row, blockNumber: "43" };
  assert.deepEqual(blockPage(batch, [50, 1]), {
    rows: [batch[0]],
    next: [42, 1],
  });
  batch[0] = row;
  assert.deepEqual(blockPage(batch, [42, 1]).next, [42, 2]);
  assert.equal(blockPage([], [42, 2]).next, null);
  assert.throws(() => blockPage([row], [41, 1]));
});
test("same hash across feeds keeps both transfers, duplicate Solana signatures count once", () => {
  const eth = indexedActivity(row, "txlist");
  const token = indexedActivity(
    { ...row, contractAddress: "usdc", tokenDecimal: "6", value: "4000000" },
    "tokentx",
  );
  const merged = combineActivity([eth], [token], true);
  assert.equal(merged.length, 1);
  assert.deepEqual(
    merged[0].transfers.map((t) => t.amount),
    [1, 4],
  );
  assert.deepEqual(combineActivity([eth], [eth], false), [eth]);
  assert.deepEqual(
    combineActivity([{ ...eth, status: "unavailable" }], [eth], false),
    [eth],
  );
});
test("an incomplete or repeated page cannot finish a scan", () => {
  const page = {
    address: "a",
    activities: [],
    oldestReached: false,
    nextCursor: null,
  } as unknown as HistoryPage;
  assert.throws(() => checkPage(page, "a", null, new Set()));
  assert.throws(() =>
    checkPage(
      { ...page, nextCursor: "older" },
      "a",
      "newer",
      new Set(["older"]),
    ),
  );
  assert.throws(() =>
    checkPage({ ...page, nextCursor: "newer" }, "a", "newer", new Set()),
  );
  assert.doesNotThrow(() =>
    checkPage({ ...page, oldestReached: true }, "a", "btc-txid", new Set()),
  );
});
test("Solana visits every visible token account only after the preceding cursor ends", () => {
  let scan = {
    oldestReached: true,
    tokenAccounts: Array.from({ length: 9 }, (_, i) => String(i)),
  } as Scan;
  for (let i = 0; i < 9; i++) {
    scan = advanceAccount({ ...scan, oldestReached: true });
    assert.equal(scan.historyAccount, String(i));
    assert.equal(scan.oldestReached, false);
    assert.equal(advanceAccount(scan), scan);
  }
  assert.equal(
    advanceAccount({ ...scan, oldestReached: true }).oldestReached,
    true,
  );
});

test("short Ethereum pages probe older blocks before announcing the end", () => {
  assert.deepEqual(blockPage([row], [100, 1]).next, [41, 1]);
  assert.equal(blockPage([], [41, 1]).next, null);
});

test("latest Ethereum pages are anchored to the current chain head", () => {
  assert.deepEqual(positionsAtHead(undefined, 26728168), feeds.map(() => [26728168, 1]));
  const cursor = Buffer.from(JSON.stringify(feeds.map(() => [26000000, 2]))).toString("base64url");
  assert.deepEqual(positionsAtHead(cursor, 26728168), feeds.map(() => [26000000, 2]));
  assert.throws(() => positionsAtHead(undefined, NaN));
});
