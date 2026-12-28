import test from "node:test";
import assert from "node:assert/strict";
import { liquidValue } from "./valuation";
test("portfolio marks require sufficient reported liquidity and finite amounts", () => {
  assert.equal(liquidValue(2, 5, 20000), 10);
  assert.equal(liquidValue(1e12, 5, 20000), null);
  assert.equal(liquidValue(2, 5, 500), null);
  assert.equal(liquidValue(Infinity, 5, 20000), null);
  assert.equal(liquidValue(2, NaN, 20000), null);
});
