import test from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@solana/web3.js";
import {
  reviewedCalls,
  reviewedSolana,
  permissionValue,
  permissionRead,
} from "./review";
import { buildRecoverTransactions, ethereumRevokeCall } from "./recover-tx";
import { actionSnapshot } from "./recovery-preview";
import { TOKEN_PROGRAM, type RecoverItem } from "./recover-classify";
import { walletBody } from "./request-body";
import { PERMIT2 } from "./recover-eth-spenders";
const account = "0x" + "1".repeat(40),
  spender = "0x" + "2".repeat(40);
const item: RecoverItem = {
  kind: "approval",
  id: "approval:" + account + ":" + spender,
  account,
  mint: account,
  spender,
  allowance: "5",
  actionable: true,
  detail: "",
  lamports: 0,
  reclaimSol: 0,
};
test("revoke calls bind the target, spender, method and exact permission to the review", () => {
  const call = { id: item.id, ...ethereumRevokeCall(item) };
  assert.equal(reviewedCalls([item], [call])[0].to, account);
  assert.throws(() => reviewedCalls([item], [{ ...call, to: spender }]));
  assert.throws(() => reviewedCalls([item], [{ ...call, data: "0x" }]));
  assert.throws(() => reviewedCalls([item], [call, call]));
  assert.notEqual(
    actionSnapshot(item),
    actionSnapshot({ ...item, allowance: "6" }),
  );
  assert.throws(() => permissionValue(item, "0x"));
  assert.equal(
    permissionRead({ ...item, kind: "permit2" }, account).to,
    PERMIT2,
  );
  assert.equal(
    permissionValue(
      { ...item, kind: "permit2" },
      "0x" + "0".repeat(64) + "1".repeat(128),
    ),
    0n,
  );
});
test("Solana review matches the exact locally rebuilt batch", () => {
  const key = () => Keypair.generate().publicKey.toBase58();
  const owner = key(),
    hash = key();
  const close: RecoverItem = {
    id: "close",
    account: key(),
    kind: "close",
    programId: TOKEN_PROGRAM,
    actionable: true,
    lamports: 100,
    detail: "",
    reclaimSol: 0,
  };
  const batch = buildRecoverTransactions(owner, [close], hash);
  assert.deepEqual(reviewedSolana(owner, [close], batch), batch);
  assert.throws(() =>
    reviewedSolana(owner, [{ ...close, account: key() }], batch),
  );
});
test("wallet endpoints require same-origin browser posts and bound streamed JSON", async () => {
  const body = JSON.stringify({ address: account });
  const req = (origin: string) =>
    new Request("https://local.test", {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json", origin },
    });
  assert.deepEqual(await walletBody(req("https://local.test"), 100), {
    address: account,
  });
  for (const [origin, n, code] of [
    ["https://other.test", 100, 403],
    ["https://local.test", 10, 413],
  ] as const) {
    const res = await walletBody(req(origin), n);
    assert.ok(res instanceof Response);
    assert.equal(res.status, code);
  }
});

test("browser-facing host survives Next loopback normalization", async () => {
  const req = new Request("http://localhost:3103/api/recover/prepare", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "127.0.0.1:3103",
      origin: "http://127.0.0.1:3103",
      "sec-fetch-site": "same-origin",
    },
    body: JSON.stringify({ address: account }),
  });
  assert.deepEqual(await walletBody(req, 100), { address: account });
});
