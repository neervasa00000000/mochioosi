import assert from "node:assert/strict";
import { test } from "node:test";
import {
  detectChain,
  normalizeAddress,
  validAddress,
  validBitcoinAddress,
  validCursor,
  validEthereumAddress,
  validSolanaAddress,
} from "./address";
import { sha256 } from "./sha256";

test("sha256 matches the empty-string digest", () => {
  const digest = Buffer.from(sha256(new Uint8Array())).toString("hex");
  assert.equal(
    digest,
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  );
});

test("detects Solana, Bitcoin and Ethereum addresses", () => {
  assert.equal(
    detectChain("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg"),
    "solana",
  );
  assert.equal(detectChain("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"), "bitcoin");
  assert.equal(
    detectChain("bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"),
    "bitcoin",
  );
  assert.equal(
    detectChain("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045"),
    "ethereum",
  );
  assert.equal(detectChain("not-an-address"), null);
});

test("rejects truncated or checksum-invalid addresses", () => {
  assert.equal(validSolanaAddress("abc"), false);
  assert.equal(validBitcoinAddress("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb"), false);
  assert.equal(validEthereumAddress("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA9604"), false);
  assert.equal(validAddress("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045"), true);
});

test("normalizes Ethereum and bech32 Bitcoin addresses", () => {
  assert.equal(
    normalizeAddress("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045"),
    "0xd8da6bf26964af9d7eed9e03e53415d37aa96045",
  );
  assert.equal(
    normalizeAddress("BC1QXY2KGDYGJRSQTZQ2N0YRF2493P83KKFJHX0WLH"),
    "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
  );
});

test("cursors are chain specific", () => {
  assert.equal(validCursor(null, "bitcoin"), true);
  assert.equal(
    validCursor(
      "4eFxsH8juC64qf57EUhAa87cgvuAQLrSNPFW7dsfqtYtcSgVskSXtYCa9fhWhB27FsZBuJ9yGVjDbMA1kyZ3EBuh",
      "solana",
    ),
    true,
  );
  assert.equal(
    validCursor(
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "bitcoin",
    ),
    true,
  );
  assert.equal(validCursor("21000000", "ethereum"), true);
  assert.equal(
    validCursor(
      Buffer.from(JSON.stringify({ block_number: 21000000 }), "utf8").toString(
        "base64url",
      ),
      "ethereum",
    ),
    true,
  );
  assert.equal(validCursor("nope", "ethereum"), false);
});
