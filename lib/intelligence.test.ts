import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildNetwork,
  parseTransaction,
  sharedFunderEvidence,
  SOL,
  type ParsedTransaction,
} from "./intelligence";
import type { Activity } from "./types";

function transaction(
  signature: string,
  source: string,
  destination: string,
  amount = 1,
): Activity {
  return {
    signature,
    timestamp: 100,
    slot: 100,
    status: "success",
    kind: "transfer",
    description: "Transfer",
    signers: [source],
    programs: [],
    transfers: [{ source, destination, amount, mint: SOL, symbol: "SOL" }],
  };
}
test("failed transfers and dust cannot create discovery evidence", () => {
  const failed = {
    ...transaction("failed", "root", "other"),
    status: "failed" as const,
  };
  const result = buildNetwork("root", [
    failed,
    transaction("dust", "stranger", "root", 0.000001),
  ]);
  assert.equal(result.nodes.length, 1);
  assert.equal(result.edges.length, 0);
  assert.equal(result.dustExcluded, 1);
});
test("multiple instructions in one signature do not imply repeated transactions", () => {
  const tx = transaction("one-signature", "root", "other");
  tx.transfers.push({ ...tx.transfers[0] });
  const result = buildNetwork("root", [tx]);
  assert.equal(result.edges[0].count, 1);
  assert.equal(result.nodes[1].transactionCount, 1);
  assert.ok(!result.nodes[1].evidence.some((e) => e.type === "repeated"));
});
test("reciprocal evidence retains the reference address and underlying signatures", () => {
  const result = buildNetwork("root", [
    transaction("out", "root", "other", 2),
    transaction("in", "other", "root", 0.5),
  ]);
  const peer = result.nodes[1];
  assert.equal(peer.receivedSol, 2);
  assert.equal(peer.sentSol, 0.5);
  assert.equal(peer.referenceAddress, "root");
  assert.deepEqual(
    peer.evidence.find((e) => e.type === "reciprocal")?.signatures,
    ["in", "out"],
  );
});
test("a passive address reference cannot turn other signers into related wallets", () => {
  const tx = transaction("unrelated", "third-party", "fourth-party");
  tx.signers = ["third-party", "fee-payer"];
  assert.equal(buildNetwork("root", [tx]).nodes.length, 1);
  tx.signers = ["root", "fee-payer"];
  assert.equal(
    buildNetwork("root", [tx]).nodes[1].evidence[0].type,
    "cosigner",
  );
});
test("account roles retain service classification", () => {
  const result = buildNetwork("root", [transaction("x", "root", "program")], {
    program: "service",
  });
  assert.equal(result.nodes[1].role, "service");
});
test("a shared observed sender records the two underlying signatures", () => {
  const first = buildNetwork("root", [transaction("a", "funder", "root")]);
  const second = buildNetwork("other", [transaction("b", "funder", "other")]);
  const nodes = [...first.nodes, second.nodes[0]];
  const result = sharedFunderEvidence(nodes, [...first.edges, ...second.edges]);
  assert.deepEqual(
    result[0].evidence.find((e) => e.type === "shared-funder")?.signatures,
    ["a", "b"],
  );
});
test("token account transfers resolve to owners and unresolved accounts stay unlinked", () => {
  const raw: ParsedTransaction = {
    slot: 5,
    blockTime: 100,
    transaction: {
      message: {
        accountKeys: [
          { pubkey: "root", signer: true },
          { pubkey: "ata-a", signer: false },
          { pubkey: "ata-b", signer: false },
        ],
        instructions: [
          {
            programId: "token-program",
            program: "spl-token",
            parsed: {
              type: "transfer",
              info: {
                source: "ata-a",
                destination: "ata-b",
                amount: "1500000",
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
          accountIndex: 1,
          mint: "mint",
          owner: "root",
          uiTokenAmount: { decimals: 6 },
        },
        {
          accountIndex: 2,
          mint: "mint",
          owner: "recipient",
          uiTokenAmount: { decimals: 6 },
        },
      ],
    },
  };
  const parsed = parseTransaction("token-transfer", raw, "root");
  assert.equal(parsed.transfers[0].source, "root");
  assert.equal(parsed.transfers[0].destination, "recipient");
  assert.equal(parsed.transfers[0].amount, 1.5);
  raw.meta!.preTokenBalances = [];
  assert.equal(
    parseTransaction("unknown-owner", raw, "root").transfers.length,
    0,
  );
});
test("failed RPC transactions cannot create successful transfer or swap records", () => {
  const raw: ParsedTransaction = {
    slot: 5,
    blockTime: 100,
    transaction: {
      message: {
        accountKeys: [{ pubkey: "root", signer: true }],
        instructions: [
          {
            programId: "system",
            program: "system",
            parsed: {
              type: "transfer",
              info: {
                source: "root",
                destination: "peer",
                lamports: 1000000000,
              },
            },
          },
        ],
      },
    },
    meta: {
      err: { InstructionError: [0, "failed"] },
      logMessages: ["Program log: Instruction: Swap"],
    },
  };
  const result = parseTransaction("failed-swap", raw, "root");
  assert.equal(result.status, "failed");
  assert.deepEqual(result.transfers, []);
  assert.equal(result.kind, "activity");
});
