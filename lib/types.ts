export type Asset = {
  exclusion?: "burn" | "liquidity";
  mint: string;
  symbol: string;
  name: string;
  balance: number;
  rawBalance: string;
  decimals: number;
  price: number | null;
  value: number | null;
  image?: string;
  quoteCheckedAt?: string;
  liquidityUsd?: number;
  priceConfidence?: "market" | "unverified";
  kind: "native" | "token" | "nft";
};

export type Transfer = {
  outpoints?: string[];
  source: string;
  destination: string;
  mint: string;
  amount: number;
  symbol: string;
};

export type Activity = {
  confirmed?: boolean;
  spentOutpoints?: string[];
  signature: string;
  timestamp: number | null;
  slot: number;
  status: "success" | "failed" | "unavailable";
  kind: "transfer" | "swap" | "activity";
  description: string;
  signers: string[];
  transfers: Transfer[];
  programs: string[];
};

export type Evidence = {
  type: "transfer" | "reciprocal" | "repeated" | "cosigner" | "shared-funder";
  label: string;
  detail: string;
  signatures: string[];
};

export type WalletNode = {
  address: string;
  referenceAddress: string;
  label: string;
  role: "origin" | "wallet" | "service" | "unverified";
  evidence: Evidence[];
  sentSol: number;
  receivedSol: number;
  transactionCount: number;
  firstSeen: number | null;
  lastSeen: number | null;
};

export type NetworkEdge = {
  id: string;
  source: string;
  target: string;
  kind: "transfer" | "cosigner";
  count: number;
  sol: number;
  signatures: string[];
};

export type HistoryPage = {
  address: string;
  chain: ChainId;
  activities: Activity[];
  nextCursor: string | null;
  oldestReached: boolean;
  warnings: string[];
};

export type ChainId = "solana" | "bitcoin" | "ethereum";

export type Scan = {
  accountKind?: import("./account-kind").AccountKind;
  address: string;
  chain: ChainId;
  nativeSymbol: string;
  expectedConfirmed?: number;
  tokenAccounts?: string[];
  historyAccount?: string;
  mode: "live";
  scannedAt: string;
  provider: string;
  assets: Asset[];
  activities: Activity[];
  nodes: WalletNode[];
  edges: NetworkEdge[];
  nextCursor: string | null;
  oldestReached: boolean;
  warnings: string[];
  completeness: {
    assets: string;
    history: string;
    network: string;
    classifications: string;
  };
};
