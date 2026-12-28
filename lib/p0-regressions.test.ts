import test from "node:test";
import assert from "node:assert/strict";
import { accountKind } from "./account-kind";
import { NATIVE_SOL, WRAPPED_SOL, solanaAssetId } from "./asset-id";
import { usd } from "./format";
test("mint and token accounts cannot be classified as personal wallets", () => {
  const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  assert.equal(
    accountKind({
      owner: tokenProgram,
      executable: false,
      data: { parsed: { type: "mint" } },
    }),
    "mint",
  );
  assert.equal(
    accountKind({
      owner: tokenProgram,
      executable: false,
      data: { parsed: { type: "account" } },
    }),
    "token-account",
  );
  assert.equal(
    accountKind({
      owner: "11111111111111111111111111111111",
      executable: false,
      data: ["", "base64"],
    }),
    "wallet",
  );
  assert.equal(accountKind(null), "unknown");
});
test("native SOL and wrapped SOL have distinct IDs, including migrated traces", () => {
  assert.notEqual(NATIVE_SOL, WRAPPED_SOL);
  assert.equal(solanaAssetId(WRAPPED_SOL, "SOL"), NATIVE_SOL);
  assert.equal(solanaAssetId(WRAPPED_SOL, "WSOL"), WRAPPED_SOL);
});
test("sub-cent prices retain meaningful precision", () => {
  assert.equal(usd(0.00000123), "$0.00000123");
  assert.equal(usd(0.005), "$0.005");
  assert.equal(usd(0), "$0.00");
});

test("transaction parsing keeps native SOL and wrapped SOL in different flows", async () => {
  const { parseTransaction } = await import("./intelligence");
  const parsed = parseTransaction(
    "sig",
    {
      blockTime: 1,
      slot: 1,
      transaction: {
        message: {
          accountKeys: [
            { pubkey: "root", signer: true },
            { pubkey: "recipient", signer: false },
            { pubkey: "source-token", signer: false },
            { pubkey: "destination-token", signer: false },
          ],
          instructions: [
            {
              programId: "system",
              program: "system",
              parsed: {
                type: "transfer",
                info: {
                  source: "root",
                  destination: "recipient",
                  lamports: 1000000000,
                },
              },
            },
            {
              programId: "token",
              program: "spl-token",
              parsed: {
                type: "transferChecked",
                info: {
                  source: "source-token",
                  destination: "destination-token",
                  mint: WRAPPED_SOL,
                  tokenAmount: { uiAmountString: "2", decimals: 9 },
                },
              },
            },
          ],
        },
      },
      meta: {
        err: null,
        preTokenBalances: [
          {
            accountIndex: 2,
            mint: WRAPPED_SOL,
            owner: "root",
            uiTokenAmount: { decimals: 9 },
          },
          {
            accountIndex: 3,
            mint: WRAPPED_SOL,
            owner: "recipient",
            uiTokenAmount: { decimals: 9 },
          },
        ],
      },
    },
    "root",
  );
  assert.deepEqual(
    parsed.transfers.map((t) => [t.mint, t.symbol]),
    [
      [NATIVE_SOL, "SOL"],
      [WRAPPED_SOL, "WSOL"],
    ],
  );
});
