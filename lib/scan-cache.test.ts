import test from "node:test";
import assert from "node:assert/strict";
import { scanResult } from "./storage";
test("explicit refresh obtains a fresh scan while ordinary scans reuse a cached result", async () => {
  let reads = 0;
  const load = async () => ++reads;
  assert.equal(await scanResult(false, "refresh-test", 45, load), 1);
  assert.equal(await scanResult(false, "refresh-test", 45, load), 1);
  assert.equal(await scanResult(true, "refresh-test", 45, load), 2);
});
