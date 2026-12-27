export type CheckResult = "FAIL" | "PENDING MANUAL CHECK" | "PASS";
export type ManualStatus = "pending" | "approved" | "rejected" | "not_required";

export type EvidenceLink = {
  label: string;
  href: string;
};

export type RuleRow = {
  id: string;
  label: string;
  pass: boolean;
  found: string;
  detail: string;
  evidence: EvidenceLink[];
};

export type HeldNftNote = {
  name: string;
  contract: string;
  tokenId: string;
  holdDays: number;
  acquiredBy: "mint" | "buy";
  floorEth: number | null;
  floorUsd: number | null;
  opensea: string;
};

export type SourceStamp = {
  name: string;
  fetchedAt: string;
};

export type PublicCheck = {
  wallet: string;
  result: CheckResult | "ERROR";
  error?: string;
  checkedAt: string;
  sources: SourceStamp[];
  ownershipVerified: boolean;
  summary: {
    walletAgeDays: number | null;
    walletAgeLabel: string;
    balanceUsd: number | null;
    balanceEth: string | null;
    nftsHeld: number | null;
    nftsSold: number | null;
    medianHoldDays: number | null;
    fastFlips: number | null;
    linkedWarning: string;
  };
  rules: RuleRow[];
  heldNotes: HeldNftNote[];
  xUsername: string;
  postLink: string;
  manualStatus: ManualStatus;
};

export type ApplicantRecord = {
  wallet: string;
  xUsername: string;
  postLink: string;
  result: CheckResult;
  walletAgeDays: number | null;
  balanceUsd: number | null;
  nftsHeld: number | null;
  nftsSold: number | null;
  medianHoldDays: number | null;
  fastFlips: number | null;
  linkedWarning: string;
  clusterId: string;
  checkedAt: string;
  manualStatus: ManualStatus;
  ownershipVerified: boolean;
  rules: RuleRow[];
  evidence: EvidenceLink[];
  sources: SourceStamp[];
  funder: string | null;
  peers: string[];
};

export type NftMove = {
  hash: string;
  timestamp: number;
  contract: string;
  tokenId: string;
  from: string;
  to: string;
  name: string;
  standard: "ERC-721" | "ERC-1155";
  amount: bigint;
};

export type NativeMove = {
  hash: string;
  timestamp: number;
  from: string;
  to: string;
  valueWei: bigint;
};

export type TokenMove = {
  hash: string;
  timestamp: number;
  from: string;
  to: string;
  contract: string;
  value: bigint;
};

export type LiveWallet = {
  wallet: string;
  fetchedAt: string;
  sources: SourceStamp[];
  firstTx: { hash: string; timestamp: number; href: string } | null;
  nonce: number;
  balanceWei: bigint;
  ethUsd: number;
  nftMoves: NftMove[];
  nativeMoves: NativeMove[];
  wethMoves: TokenMove[];
  held: { contract: string; tokenId: string; name: string; amount: bigint }[];
  funder: { address: string; hash: string; timestamp: number } | null;
};
