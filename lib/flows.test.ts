import test from "node:test";
import assert from "node:assert/strict";
import { legsFor, arrange, filterLegs, groupFlows } from "./flows";
import type { Activity } from "./types";
const tx: Activity = {
  signature: "sig",
  timestamp: Date.UTC(2021, 0, 1) / 1000,
  slot: 1,
  status: "success",
  kind: "transfer",
  description: "",
  signers: [],
  programs: [],
  transfers: [
    { source: "a", destination: "b", symbol: "ETH", mint: "ETH", amount: 2 },
    { source: "a", destination: "b", symbol: "ETH", mint: "ETH", amount: 2 },
    {
      source: "b",
      destination: "a",
      symbol: "USDC",
      mint: "contract",
      amount: 10,
    },
    { source: "c", destination: "d", symbol: "ETH", mint: "ETH", amount: 1 },
  ],
};
test("matched wallet pages preserve repeated legs and keep opposite directions separate", () => {
  const a = legsFor("a", [tx]),
    b = legsFor("b", [tx]);
  assert.equal(a.length, 3);
  const flows = groupFlows([...a, ...b]);
  assert.deepEqual(
    flows.map((e) => [e.from, e.to, e.legs.length]),
    [
      ["a", "b", 2],
      ["b", "a", 1],
    ],
  );
  assert.equal(
    legsFor("a", [
      { ...tx, status: "failed" },
      { ...tx, status: "unavailable" },
    ]).length,
    0,
  );
});
test("date filters include the last UTC day and omit unknown dates", () => {
  const data = legsFor("a", [
    tx,
    { ...tx, signature: "other", timestamp: null },
  ]);
  const f = {
    direction: "in",
    mint: "contract",
    start: "2021-01-01",
    end: "2021-01-01",
    min: "10",
    query: "UsDc",
  };
  assert.equal(filterLegs(data, "a", f).length, 1);
  for (const change of [
    { direction: "out" },
    { mint: "another" },
    { min: "11" },
    { start: "2021-01-02" },
    { end: "2020-12-31" },
  ])
    assert.equal(filterLegs(data, "a", { ...f, ...change }).length, 0);
});
test("map keeps cycles, additional addresses and second hops", () => {
  const legs = legsFor("a", [tx]);
  const edges = groupFlows([
    ...legs,
    { ...legs[0], id: "next", source: "b", destination: "c" },
  ]);
  const points = arrange("a", edges, ["z"]);
  assert.ok(points.c.x > points.b.x);
  assert.equal(points.a.x, 0);
  assert.notEqual(points.z.y, points.a.y);
});

import { flowTotals } from "./flows";
test("flow totals exclude unpriced assets and use the focused address", () => {
  const legs = legsFor("a", [tx]);
  assert.deepEqual(flowTotals(legs, "a", new Map([["ETH", 10]])), {
    incoming: 0,
    outgoing: 40,
    net: -40,
    unpriced: 1,
  });
  assert.deepEqual(
    flowTotals(
      legs,
      "b",
      new Map([
        ["ETH", 10],
        ["contract", 1],
      ]),
    ),
    { incoming: 40, outgoing: 10, net: 30, unpriced: 0 },
  );
});
