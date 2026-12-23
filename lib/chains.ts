export type ChainId = "solana" | "bitcoin" | "ethereum";

export type ChainInfo = {
  id: ChainId;
  name: string;
  nativeSymbol: string;
  nativeName: string;
  nativeMint: string;
  dust: number;
  explorerName: string;
};

export const CHAINS: Record<ChainId, ChainInfo> = {
  solana: {
    id: "solana",
    name: "Solana",
    nativeSymbol: "SOL",
    nativeName: "Solana",
    nativeMint: "So11111111111111111111111111111111111111112",
    dust: 0.00001,
    explorerName: "Solscan",
  },
  bitcoin: {
    id: "bitcoin",
    name: "Bitcoin",
    nativeSymbol: "BTC",
    nativeName: "Bitcoin",
    nativeMint: "BTC",
    dust: 0.00000546,
    explorerName: "Mempool",
  },
  ethereum: {
    id: "ethereum",
    name: "Ethereum",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    nativeMint: "ETH",
    dust: 0.00001,
    explorerName: "Etherscan",
  },
};

export function explorerTxUrl(chain: ChainId, signature: string) {
  if (chain === "bitcoin") return "https://mempool.space/tx/" + signature;
  if (chain === "ethereum") return "https://etherscan.io/tx/" + signature;
  return "https://solscan.io/tx/" + signature;
}

export function explorerAddressUrl(chain: ChainId, address: string) {
  if (chain === "bitcoin") return "https://mempool.space/address/" + address;
  if (chain === "ethereum") return "https://etherscan.io/address/" + address;
  return "https://solscan.io/account/" + address;
}
