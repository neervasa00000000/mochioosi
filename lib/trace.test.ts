import test from "node:test";
import assert from "node:assert/strict";
import { legsFor } from "./flows";
import {
  outgoingAfter,
  spendsOutput,
  seedTransfer,
  terminalAddress,
  terminalLabel,
} from "./trace";
import type { Activity } from "./types";

const tx: Activity = {
  signature: "sig",
  timestamp: 100,
  slot: 1,
  status: "success",
  kind: "transfer",
  description: "",
  signers: [],
  programs: [],
  transfers: [
    { source: "a", destination: "b", symbol: "ETH", mint: "ETH", amount: 2 },
    { source: "b", destination: "c", symbol: "ETH", mint: "ETH", amount: 1.5 },
    { source: "b", destination: "d", symbol: "ETH", mint: "ETH", amount: 0.4 },
    { source: "b", destination: "e", symbol: "USDC", mint: "usdc", amount: 9 },
    { source: "b", destination: "f", symbol: "ETH", mint: "ETH", amount: 8 },
  ],
};

test("a hop continues with the earliest later transfer of the same asset", () => {
  const legs = [
    ...legsFor("b", [{ ...tx, timestamp: 90 }]),
    ...legsFor("b", [{ ...tx, signature: "later", timestamp: 140 }]),
  ];
  const next = outgoingAfter(legs, "b", "ETH", 100);
  assert.equal(next[0].destination, "f");
  assert.equal(next[0].time, 140);
  assert.equal(next.length, 3);
  assert.equal(outgoingAfter(legs, "b", "ETH", 100, 2)[0].destination, "f");
  assert.equal(seedTransfer(legsFor("a", [tx]), "a")?.destination, "b");
});

test("zero and system addresses end a trace", () => {
  assert.equal(
    terminalAddress("ethereum", "0x0000000000000000000000000000000000000000"),
    true,
  );
  assert.equal(
    terminalLabel("solana", "11111111111111111111111111111111"),
    "the system program",
  );
  assert.equal(
    terminalAddress("bitcoin", "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"),
    false,
  );
});

test("an unknown time or same timestamp cannot establish a later hop", () => {
  const legs = legsFor("b", [
    tx,
    { ...tx, timestamp: null, signature: "missing" },
  ]);
  assert.deepEqual(outgoingAfter(legs, "b", "ETH", 100), []);
  assert.deepEqual(outgoingAfter(legs, "b", "ETH", null), []);
});

test("burn addresses terminate tracing and unconfirmed transfers do not enter flows", () => {
  assert.equal(terminalAddress("ethereum", "0x000000000000000000000000000000000000dEaD"), true);
  assert.deepEqual(legsFor("wallet", [{ ...tx, confirmed: false }]), []);
});

test("Bitcoin hops require a matching output, not just the same asset", () => {
  const prior = { id: "a", signature: "a", time: 1, source: "A", destination: "B", mint: "BTC", amount: 1, symbol: "BTC", outpoints: ["a:0"] };
  const next = { ...prior, id: "b", signature: "b", source: "B", destination: "C", time: 2 };
  assert.equal(spendsOutput(prior, next, [{ ...tx, signature: "b", spentOutpoints: ["a:0"] }]), true);
  assert.equal(spendsOutput(prior, next, [{ ...tx, signature: "b", spentOutpoints: ["a:1"] }]), false);
  assert.equal(spendsOutput({ ...prior, outpoints: undefined }, next, []), false);
});
