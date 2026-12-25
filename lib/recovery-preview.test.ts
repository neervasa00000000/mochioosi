import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actionSnapshot,
  estimatedUsd,
  selectActions,
  solAmount,
} from "./recovery-preview";
import { reclaimableSol, type RecoverItem } from "./recover-classify";

const rent: RecoverItem = {
  id: "rent",
  kind: "excess-rent",
  account: "a",
  actionable: true,
  detail: "",
  lamports: 2000000,
  reclaimSol: 0.0007,
};
const burn: RecoverItem = {
  ...rent,
  id: "burn",
  kind: "burn",
  rawAmount: "2",
  reclaimSol: 0.002,
};
test("recovery shows cents, tiny amounts and missing prices without inventing a quote", () => {
  assert.equal(estimatedUsd(0.00748991, 100), "$0.75");
  assert.equal(estimatedUsd(0.00001, 100), "<$0.01");
  assert.equal(estimatedUsd(1, null), "USD unavailable");
  assert.equal(solAmount(1e-9), "0.000000001 SOL");
});
test("a burn replaces extra rent on that account only, in either order", () => {
  const items = [rent, burn, { ...rent, account: "b", id: "other" }];
  const next = selectActions(items, ["rent", "other"], ["burn"], true);
  assert.deepEqual(next, ["other", "burn"]);
  assert.equal(
    reclaimableSol(items.filter((i) => next.includes(i.id))),
    0.0027,
  );
  assert.deepEqual(selectActions(items, next, ["rent"], true), [
    "other",
    "rent",
  ]);
  assert.notEqual(
    actionSnapshot(burn),
    actionSnapshot({ ...burn, rawAmount: "3" }),
  );
});
