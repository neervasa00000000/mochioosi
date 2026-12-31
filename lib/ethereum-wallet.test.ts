import test from "node:test";
import assert from "node:assert/strict";
import {
  connectEthereumWallet,
  legacyWallets,
  walletConnectionError,
} from "./ethereum-wallet";
const address = "0x" + "1".repeat(40);

test("wallet discovery handles multiple legacy providers without requesting accounts", () => {
  const provider = {
    isMetaMask: true,
    request: async () => {
      throw new Error("Discovery must be passive");
    },
  };
  assert.equal(
    legacyWallets({ providers: [provider, provider, null, {}] }).length,
    1,
  );
  assert.equal(legacyWallets(provider)[0].name, "MetaMask");
  assert.deepEqual(legacyWallets(undefined), []);
});
test("connecting only requests account access and network, never signatures or transactions", async () => {
  const methods: string[] = [];
  const connected = await connectEthereumWallet({
    request: async ({ method }) => {
      methods.push(method);
      return method === "eth_requestAccounts" ? [address] : "0x1";
    },
  });
  assert.deepEqual(connected, { address, chain: "0x1" });
  assert.deepEqual(methods, ["eth_requestAccounts", "eth_chainId"]);
});
test("connections time out without repeating extension prompts", async () => {
  let calls = 0;
  await assert.rejects(
    connectEthereumWallet(
      {
        request: async () => {
          calls++;
          return new Promise(() => {});
        },
      },
      5,
    ),
    /still waiting/,
  );
  assert.equal(calls, 1);
});
test("invalid accounts and networks fail closed", async () => {
  await assert.rejects(
    connectEthereumWallet({ request: async () => ["solana-address"] }),
    /Ethereum account/,
  );
  await assert.rejects(
    connectEthereumWallet({
      request: async ({ method }) =>
        method === "eth_requestAccounts" ? [address] : null,
    }),
    /valid network/,
  );
  assert.match(walletConnectionError({ code: -32002 }), /already open/);
  assert.match(walletConnectionError({ code: 4001 }), /cancelled/);
});
