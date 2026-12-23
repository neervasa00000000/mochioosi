import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classifyTokenAccount,
  reclaimableSol,
  TOKEN_PROGRAM,
} from "./recover-classify";
import {
  buildRecoverTransactions,
  encodeApproveZero,
  encodeClearNftApproval,
  encodePermit2Zero,
  encodeSetApprovalForAllFalse,
  ethereumRevokeCall,
  inspectSignedRecoverTransaction,
  readRevertReason,
} from "./recover-tx";
import { candidatesFromLogs } from "./recover-eth-logs";
import {
  ethereumChainName,
  isEthereumMainnet,
  lookalikeToken,
} from "./recover-eth-tokens";
import { decodeAggregate3, encodeAggregate3 } from "./recover-multicall";
import { PERMIT2, spenderName } from "./recover-eth-spenders";
import { Keypair, Transaction } from "@solana/web3.js";

const wallet = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";

test("classifies empty accounts, wrapped SOL and delegates", () => {
  const items = classifyTokenAccount(
    {
      pubkey: "TokenAccount1111111111111111111111111111111",
      programId: TOKEN_PROGRAM,
      lamports: 2_039_280,
      mint: "Mint111111111111111111111111111111111111111",
      owner: wallet,
      amount: "0",
      decimals: 6,
      uiAmount: 0,
      isNative: false,
    },
    wallet,
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, "close");
  assert.equal(items[0].actionable, true);

  const kept = classifyTokenAccount(
    {
      pubkey: "HeldAccount1111111111111111111111111111111",
      programId: TOKEN_PROGRAM,
      lamports: 2_039_280,
      mint: "Mint111111111111111111111111111111111111111",
      owner: wallet,
      amount: "25",
      decimals: 0,
      uiAmount: 25,
      space: 165,
      isNative: false,
    },
    wallet,
    754_475,
  );
  assert.equal(kept.some((item) => item.kind === "excess-rent"), true);
  assert.equal(kept.some((item) => item.kind === "burn"), true);

  const usdc = classifyTokenAccount(
    {
      pubkey: "UsdcAccount111111111111111111111111111111",
      programId: TOKEN_PROGRAM,
      lamports: 2_039_280,
      mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      owner: wallet,
      amount: "1000000",
      decimals: 6,
      uiAmount: 1,
      space: 165,
      isNative: false,
    },
    wallet,
    754_475,
  );
  assert.equal(usdc.some((item) => item.kind === "burn"), false);

  const wrapped = classifyTokenAccount(
    {
      pubkey: "WsolAccount11111111111111111111111111111111",
      programId: TOKEN_PROGRAM,
      lamports: 1_500_000_000,
      mint: "So11111111111111111111111111111111111111112",
      owner: wallet,
      amount: "1490000000",
      decimals: 9,
      uiAmount: 1.49,
      isNative: true,
    },
    wallet,
  );
  assert.equal(wrapped[0].kind, "unwrap");
  assert.ok(reclaimableSol(wrapped) > 1);

  const delegated = classifyTokenAccount(
    {
      pubkey: "Delegated111111111111111111111111111111111",
      programId: TOKEN_PROGRAM,
      lamports: 2_039_280,
      mint: "Mint111111111111111111111111111111111111111",
      owner: wallet,
      amount: "25",
      decimals: 0,
      uiAmount: 25,
      delegate: "Delegate1111111111111111111111111111111111",
      isNative: false,
    },
    wallet,
  );
  assert.equal(delegated[0].kind, "revoke");
  assert.equal(delegated.some((item) => item.kind === "burn"), true);
});

test("builds and inspects a close transaction for the owner", () => {
  const owner = Keypair.generate();
  const account = Keypair.generate().publicKey.toBase58();
  const items = classifyTokenAccount(
    {
      pubkey: account,
      programId: TOKEN_PROGRAM,
      lamports: 2_039_280,
      mint: Keypair.generate().publicKey.toBase58(),
      owner: owner.publicKey.toBase58(),
      amount: "0",
      decimals: 0,
      uiAmount: 0,
      isNative: false,
    },
    owner.publicKey.toBase58(),
  );
  const [unsigned] = buildRecoverTransactions(
    owner.publicKey.toBase58(),
    items,
    Keypair.generate().publicKey.toBase58(),
  );
  const transaction = Transaction.from(Buffer.from(unsigned, "base64"));
  transaction.sign(owner);
  const signed = transaction.serialize().toString("base64");
  const inspected = inspectSignedRecoverTransaction(
    signed,
    owner.publicKey.toBase58(),
  );
  assert.equal(inspected.instructions.length, 1);
  assert.equal(inspected.instructions[0].data[0], 9);
});

test("builds and inspects a burn-and-close transaction", () => {
  const owner = Keypair.generate();
  const account = Keypair.generate().publicKey.toBase58();
  const mint = Keypair.generate().publicKey.toBase58();
  const items = classifyTokenAccount(
    {
      pubkey: account,
      programId: TOKEN_PROGRAM,
      lamports: 2_039_280,
      mint,
      owner: owner.publicKey.toBase58(),
      amount: "42",
      decimals: 0,
      uiAmount: 42,
      isNative: false,
    },
    owner.publicKey.toBase58(),
  );
  const burn = items.filter((item) => item.kind === "burn");
  const [unsigned] = buildRecoverTransactions(
    owner.publicKey.toBase58(),
    burn,
    Keypair.generate().publicKey.toBase58(),
  );
  const transaction = Transaction.from(Buffer.from(unsigned, "base64"));
  transaction.sign(owner);
  const inspected = inspectSignedRecoverTransaction(
    transaction.serialize().toString("base64"),
    owner.publicKey.toBase58(),
  );
  assert.equal(inspected.instructions[0].data[0], 8);
  assert.equal(inspected.instructions[1].data[0], 9);
});

test("treats same-symbol tokens on other contracts as lookalikes", () => {
  assert.equal(
    lookalikeToken("LINK", "0x5148f5eac2113b4367e7312014f86f4ecd3eb6ca"),
    true,
  );
  assert.equal(
    lookalikeToken("USDC", "0xa0bc76fb2f4e04899fc498c39657a872af591648"),
    true,
  );
  assert.equal(
    lookalikeToken("USDC", "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"),
    false,
  );
  assert.equal(lookalikeToken("BALANCE", "0x3620540c994433d7b4a628c46d2ed5f92572ea07"), false);
  assert.equal(
    lookalikeToken("USDC", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
    false,
  );
  assert.equal(isEthereumMainnet("0x1"), true);
  assert.equal(isEthereumMainnet("0xa4b1"), false);
  assert.equal(ethereumChainName("0xa4b1"), "Arbitrum");
});

test("encodes ethereum revoke calls", () => {
  assert.equal(
    encodeApproveZero("0x0000000000000000000000000000000000000001"),
    "0x095ea7b3" +
      "0".repeat(63) +
      "1" +
      "0".repeat(64),
  );
  assert.match(
    encodeSetApprovalForAllFalse("0x0000000000000000000000000000000000000002"),
    /^0xa22cb4650{63}20{64}$/,
  );
  assert.match(
    encodePermit2Zero(
      "0x0000000000000000000000000000000000000003",
      "0x0000000000000000000000000000000000000004",
    ),
    /^0x87517c450{63}30{63}40{128}$/,
  );
  assert.equal(spenderName(PERMIT2), "Uniswap Permit2");
  assert.equal(
    encodeClearNftApproval("278"),
    "0x095ea7b3" + "0".repeat(64) + "0".repeat(61) + "116",
  );
  assert.deepEqual(
    ethereumRevokeCall({
      kind: "operator",
      account: "0xf3735222c5ce5720bf9eba23a8f647b521b698ce",
      spender: "0x1e0049783f008a0085193e00003d00cd54003c71",
    }),
    {
      to: "0xf3735222c5ce5720bf9eba23a8f647b521b698ce",
      data: encodeSetApprovalForAllFalse(
        "0x1e0049783f008a0085193e00003d00cd54003c71",
      ),
    },
  );
  assert.equal(
    readRevertReason(
      "execution reverted: Not allow to trasfer",
      "0x08c379a0000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000144e6f7420616c6c6f7720746f2074726173666572000000000000000000000000",
    ),
    "Not allow to trasfer",
  );
  assert.equal(
    readRevertReason(
      "",
      "0x08c379a0000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000144e6f7420616c6c6f7720746f2074726173666572000000000000000000000000",
    ),
    "Not allow to trasfer",
  );
});

test("keeps the latest live approval from history logs", () => {
  const owner = "0x" + "0".repeat(24) + "8086ccd1c43ab31ed5c4c5020564dfa4c6073511";
  const spender = "0x" + "0".repeat(24) + "1e0049783f008a0085193e00003d00cd54003c71";
  const candidates = candidatesFromLogs(
    [
      {
        address: "0xf3735222c5ce5720bf9eba23a8f647b521b698ce",
        topics: [
          "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31",
          owner,
          spender,
        ],
        data: "0x" + "0".repeat(63) + "1",
        blockNumber: "0x10",
        logIndex: "0x1",
      },
    ],
    "operator",
  );
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].kind, "operator");
  assert.equal(
    candidatesFromLogs(
      [
        {
          address: "0x3620540c994433d7b4a628c46d2ed5f92572ea07",
          topics: [
            "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925",
            owner,
            "0x" + "0".repeat(24) + "000000000022d473030f116ddee9f6b43ac78ba3",
          ],
          data: "0x" + "f".repeat(64),
          blockNumber: "0x11",
          logIndex: "0x0",
        },
        {
          address: "0x3620540c994433d7b4a628c46d2ed5f92572ea07",
          topics: [
            "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925",
            owner,
            "0x" + "0".repeat(24) + "000000000022d473030f116ddee9f6b43ac78ba3",
          ],
          data: "0x" + "0".repeat(64),
          blockNumber: "0x12",
          logIndex: "0x0",
        },
      ],
      "approval",
    ).length,
    0,
  );
});

test("encodes and decodes a multicall allowance batch", () => {
  const encoded = encodeAggregate3([
    {
      to: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      data: "0xdd62ed3e" + "0".repeat(128),
    },
  ]);
  assert.match(encoded, /^0x82ad56cb/);
  const decoded = decodeAggregate3(
    "0x000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000001516d",
  );
  assert.equal(decoded[0].success, true);
  assert.equal(
    decoded[0].data,
    "0x000000000000000000000000000000000000000000000000000000000001516d",
  );
});
