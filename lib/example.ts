import bs58 from "bs58";
import { buildNetwork, sharedFunderEvidence, SOL } from "./intelligence";
import type { Activity, Scan } from "./types";

const address = (seed: number) =>
  bs58.encode(
    Uint8Array.from(
      { length: 32 },
      (_, index) => (seed * 41 + index * 13) % 256,
    ),
  );
const root = address(1);
const peers = [2, 3, 4, 5, 6, 7].map(address);
export const EXAMPLE_ADDRESS = root;

export function exampleScan(): Scan {
  const now = Math.floor(Date.now() / 1000);
  const flows = [
    [peers[0], root, 140],
    [root, peers[1], 24.5],
    [root, peers[2], 12],
    [peers[1], root, 8],
    [root, peers[1], 6.25],
    [peers[0], root, 32],
    [root, peers[3], 0.2],
    [root, peers[4], 4.8],
    [peers[2], root, 3.1],
  ] as const;
  const activities: Activity[] = flows.map(
    ([source, destination, amount], index) => ({
      signature:
        "example-transaction-" + (index + 1).toString().padStart(2, "0"),
      timestamp: now - (index + 1) * 4700,
      slot: 0,
      status: "success",
      kind: "transfer",
      description: source === root ? "Sent SOL" : "Received SOL",
      signers: index === 3 ? [root, peers[5]] : [source],
      transfers: [{ source, destination, amount, mint: SOL, symbol: "SOL" }],
      programs: [],
    }),
  );
  const roles = { [peers[3]]: "service" as const };
  const network = buildNetwork(root, activities, roles);
  const labels = [
    "Funding sender",
    "Recurring counterparty",
    "Two-way transfers",
    "Program account",
    "Transfer destination",
    "Shared signer",
  ];
  network.nodes = network.nodes.map((node) => ({
    ...node,
    label:
      node.address === root
        ? "Starting wallet"
        : labels[peers.indexOf(node.address)],
    role: node.address === root ? "origin" : (roles[node.address] ?? "wallet"),
  }));
  return {
    address: root,
    chain: "solana",
    nativeSymbol: "SOL",
    mode: "example",
    scannedAt: new Date().toISOString(),
    provider: "Illustrative dataset",
    assets: [
      {
        mint: SOL,
        name: "Solana",
        symbol: "SOL",
        balance: 128.42,
        rawBalance: "128420000000",
        decimals: 9,
        price: 142.8,
        value: 18338.376,
        kind: "native",
      },
      {
        mint: "example-usdc",
        name: "USD Coin",
        symbol: "USDC",
        balance: 4280.5,
        rawBalance: "4280500000",
        decimals: 6,
        price: 1,
        value: 4280.5,
        kind: "token",
      },
      {
        mint: "example-jup",
        name: "Jupiter",
        symbol: "JUP",
        balance: 1890,
        rawBalance: "1890000000",
        decimals: 6,
        price: 0.72,
        value: 1360.8,
        kind: "token",
      },
      {
        mint: "example-bonk",
        name: "Bonk",
        symbol: "BONK",
        balance: 18600000,
        rawBalance: "1860000000000",
        decimals: 5,
        price: 0.000021,
        value: 390.6,
        kind: "token",
      },
      {
        mint: "example-nft",
        name: "Example collectible #042",
        symbol: "NFT",
        balance: 1,
        rawBalance: "1",
        decimals: 0,
        price: null,
        value: null,
        kind: "nft",
      },
    ],
    activities,
    nodes: sharedFunderEvidence(network.nodes, network.edges),
    edges: network.edges,
    nextCursor: null,
    oldestReached: true,
    warnings: [],
    completeness: {
      assets: "Illustrative amounts and prices for exploring the interface.",
      history:
        "Nine fictional transactions, with no associated on-chain signatures.",
      network: "Six fictional connected addresses.",
      classifications: "Labels illustrate the evidence view.",
    },
  };
}
