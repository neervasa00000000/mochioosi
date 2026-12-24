import { test } from "node:test";
import assert from "node:assert/strict";
import { waitForRetry, withRpcBudget } from "./budget";

test("a scan deadline interrupts pending and subsequent history retries", async () => {
  await withRpcBudget(async () => {
    await withRpcBudget(async () => {
      assert.equal(await waitForRetry(1000), false);
      assert.equal(await waitForRetry(1000), false);
    });
  }, 10);
  assert.equal(await waitForRetry(1), true);
});
