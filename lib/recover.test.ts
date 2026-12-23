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
  encodePermit2Zero,
  encodeSetApprovalForAllFalse,
  inspectSignedRecoverTransaction,
} from "./recover-tx";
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
