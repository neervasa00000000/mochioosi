import { test } from "node:test";
import assert from "node:assert/strict";
import { readJson } from "./client-request";

test("read requests recover from a transient gateway failure", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => ++calls === 1 ? new Response("gateway", { status: 502 }) : Response.json({ ok: true });
  try { assert.deepEqual(await readJson("/scan"), { ok: true }); assert.equal(calls, 2); }
  finally { globalThis.fetch = original; }
});
test("read requests bound timeouts and stop after one retry", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_, options) => new Promise((_, reject) => {
    calls++;
    options?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
  });
  try { await assert.rejects(readJson("/scan", undefined, 5), /too long/); assert.equal(calls, 2); }
  finally { globalThis.fetch = original; }
});
test("user cancellation never retries and rate limits never retry", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("busy", { status: 429 }); };
  try {
    await assert.rejects(readJson("/scan"), /busy/);
    assert.equal(calls, 1);
    const abort = new AbortController(); abort.abort();
    await assert.rejects(readJson("/scan", abort.signal));
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});
