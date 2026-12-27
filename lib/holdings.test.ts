import test from "node:test";
import assert from "node:assert/strict";
import {
  allowedArtworkUrl,
  artwork,
  browserArtwork,
  ipfsFallback,
  pinataFallback,
  sizedArtwork,
} from "./artwork";
import { holdingKinds, visibleHoldingKinds } from "./holding-kinds";

test("bitcoin NFT filter shows inscriptions and hides runes", () => {
  assert.deepEqual(visibleHoldingKinds("bitcoin", "nft"), ["Inscriptions"]);
  assert.deepEqual(visibleHoldingKinds("bitcoin", "token"), ["Runes", "BRC-20"]);
  assert.deepEqual(visibleHoldingKinds("bitcoin", "all"), holdingKinds("bitcoin"));
  assert.deepEqual(visibleHoldingKinds("ethereum", "nft"), ["NFTs"]);
  assert.deepEqual(visibleHoldingKinds("solana", "token"), []);
});

test("artwork keeps public https and data images and drops unsafe sources", () => {
  assert.equal(
    artwork("ipfs://bafyexample/image.png"),
    "https://ipfs.io/ipfs/bafyexample/image.png",
  );
  assert.equal(
    artwork("https://cdn.example/nft.png"),
    "https://cdn.example/nft.png",
  );
  assert.equal(
    artwork("http://cdn.example/nft.png"),
    "https://cdn.example/nft.png",
  );
  assert.equal(artwork("javascript:alert(1)"), undefined);
  assert.match(
    browserArtwork("https://cdn.example/nft.png") || "",
    /^\/api\/artwork\?url=/,
  );
  assert.equal(
    sizedArtwork(
      "https://lh3.googleusercontent.com/abc=w1000",
    ),
    "https://lh3.googleusercontent.com/abc=w256",
  );
  assert.equal(
    ipfsFallback(
      "https://dweb.link/ipfs/QmV4s7NMmDh64Z2GkuqbUmRM7XyN5WcbTn9sSAVvCsK4xQ/1001.gif",
    ),
    "https://ipfs.filebase.io/ipfs/QmV4s7NMmDh64Z2GkuqbUmRM7XyN5WcbTn9sSAVvCsK4xQ/1001.gif",
  );
  assert.equal(
    ipfsFallback("https://gateway.pinatas.cloud/ipfs/nikebanc/(28).jpg"),
    undefined,
  );
  assert.equal(
    pinataFallback("https://gateway.pinatas.cloud/ipfs/nikebanc/(28).jpg"),
    "https://gateway.pinata.cloud/ipfs/nikebanc/(28).jpg",
  );
  assert.equal(
    artwork("https://lh3.googleusercontent.com/abc=w1000"),
    "https://lh3.googleusercontent.com/abc=w1000",
  );
});

test("artwork proxy accepts public https hosts and rejects unsafe origins", () => {
  assert.equal(allowedArtworkUrl("https://ipfs.io/ipfs/example"), true);
  assert.equal(
    allowedArtworkUrl("https://gateway.irys.xyz/example/6134.png"),
    true,
  );
  assert.equal(
    allowedArtworkUrl(
      "https://52p5u5hzgmgxrrdwwt7exunrimtafbtgoitbtxy37oare5kayeeq.mainnet-1.datasprite-cdn.com/example.png",
    ),
    true,
  );
  for (const url of [
    "https://user@ipfs.io/art",
    "https://ipfs.io:8443/art",
    "http://ipfs.io/art",
    "https://localhost/art",
    "https://cdn.local/art",
  ]) {
    assert.equal(allowedArtworkUrl(url), false);
  }
});
