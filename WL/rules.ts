import type {
  EvidenceLink,
  HeldNftNote,
  LiveWallet,
  NftMove,
  RuleRow,
} from "./types";

export const TWO_YEARS_DAYS = 365 * 2;
export const MIN_BALANCE_USD = 100;
export const MIN_HOLD_DAYS = 50;
export const MAX_FAST_FLIPS = 3;
export const FLIP_WINDOW_DAYS = 7;
export const LOOKBACK_DAYS = 365;
export const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
export const ZERO = "0x0000000000000000000000000000000000000000";

const DAY = 86_400;

export function daysBetween(fromTs: number, toTs: number) {
  return Math.max(0, (toTs - fromTs) / DAY);
}

export function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function etherscanTx(hash: string): EvidenceLink {
  return { label: "Etherscan tx " + hash.slice(0, 10) + "…", href: "https://etherscan.io/tx/" + hash };
}

export function etherscanAddress(address: string): EvidenceLink {
  return {
    label: "Etherscan wallet",
    href: "https://etherscan.io/address/" + address,
  };
}

export function openseaAsset(contract: string, tokenId: string): EvidenceLink {
  return {
    label: "OpenSea NFT",
    href: "https://opensea.io/assets/ethereum/" + contract + "/" + tokenId,
  };
}

type Lot = {
  key: string;
  contract: string;
  tokenId: string;
  name: string;
  acquiredAt: number;
  acquiredHash: string;
  acquiredBy: "mint" | "buy" | "transfer";
  soldAt: number | null;
  soldHash: string | null;
  soldTo: string | null;
  paidSale: boolean;
};

function tokenKey(contract: string, tokenId: string) {
  return contract + ":" + tokenId;
}

function paymentIndex(live: LiveWallet) {
  const paidOut = new Map<string, bigint>();
  const paidIn = new Map<string, bigint>();
  const add = (map: Map<string, bigint>, hash: string, value: bigint) => {
    map.set(hash, (map.get(hash) ?? 0n) + value);
  };
  for (const move of live.nativeMoves) {
    if (move.from === live.wallet && move.valueWei > 0n)
      add(paidOut, move.hash, move.valueWei);
    if (move.to === live.wallet && move.valueWei > 0n)
      add(paidIn, move.hash, move.valueWei);
  }
  for (const move of live.wethMoves) {
    if (move.contract !== WETH) continue;
    if (move.from === live.wallet && move.value > 0n)
      add(paidOut, move.hash, move.value);
    if (move.to === live.wallet && move.value > 0n)
      add(paidIn, move.hash, move.value);
  }
  return { paidOut, paidIn };
}

export function classifyLots(live: LiveWallet, linked: Set<string>) {
  const { paidOut, paidIn } = paymentIndex(live);
  const open = new Map<string, Lot>();
  const closed: Lot[] = [];
  const moves = [...live.nftMoves].sort(
    (a, b) => a.timestamp - b.timestamp || a.hash.localeCompare(b.hash),
  );

  for (const move of moves) {
    const key = tokenKey(move.contract, move.tokenId);
    const incoming = move.to === live.wallet;
    const outgoing = move.from === live.wallet;
    if (incoming) {
      const minted = move.from === ZERO;
      const bought = (paidOut.get(move.hash) ?? 0n) > 0n;
      open.set(key, {
        key,
        contract: move.contract,
        tokenId: move.tokenId,
        name: move.name,
        acquiredAt: move.timestamp,
        acquiredHash: move.hash,
        acquiredBy: minted ? "mint" : bought ? "buy" : "transfer",
        soldAt: null,
        soldHash: null,
        soldTo: null,
        paidSale: false,
      });
    }
    if (outgoing) {
      const lot = open.get(key);
      if (!lot) continue;
      const wash = linked.has(move.to);
      const paidSale = (paidIn.get(move.hash) ?? 0n) > 0n && !wash;
      lot.soldAt = move.timestamp;
      lot.soldHash = move.hash;
      lot.soldTo = move.to;
      lot.paidSale = paidSale;
      closed.push(lot);
      open.delete(key);
    }
  }

  const held = [...open.values()];
  return { held, closed };
}

export function qualifyingLots(held: Lot[], closed: Lot[], linked: Set<string>) {
  const countedClosed = closed.filter((lot) => {
    if (lot.acquiredBy === "transfer") return false;
    if (!lot.paidSale) return false;
    if (lot.soldTo && linked.has(lot.soldTo)) return false;
    return true;
  });
  const countedHeld = held.filter((lot) => lot.acquiredBy !== "transfer");
  return { countedHeld, countedClosed };
}

export function holdDays(lot: Lot, now: number) {
  const end = lot.soldAt ?? now;
  return daysBetween(lot.acquiredAt, end);
}

export function evaluateOnchain(
  live: LiveWallet,
  now: number,
  linked: Set<string>,
  floors: Map<string, { eth: number | null; usd: number | null }>,
) {
  const ageDays = live.firstTx
    ? daysBetween(live.firstTx.timestamp, now)
    : 0;
  const agePass = Boolean(live.firstTx) && ageDays >= TWO_YEARS_DAYS;
  const balanceEth = Number(live.balanceWei) / 1e18;
  const balanceUsd = balanceEth * live.ethUsd;
  const balancePass = balanceUsd >= MIN_BALANCE_USD;

  const { held, closed } = classifyLots(live, linked);
  const { countedHeld, countedClosed } = qualifyingLots(held, closed, linked);
  const holds = [
    ...countedHeld.map((lot) => holdDays(lot, now)),
    ...countedClosed.map((lot) => holdDays(lot, now)),
  ];
  const medianHold = median(holds);
  const medianPass = medianHold !== null && medianHold >= MIN_HOLD_DAYS;

  const lookback = now - LOOKBACK_DAYS * DAY;
  const fastFlips = countedClosed.filter((lot) => {
    if (!lot.soldAt) return false;
    if (lot.soldAt < lookback) return false;
    return daysBetween(lot.acquiredAt, lot.soldAt) < FLIP_WINDOW_DAYS;
  });
  const flipPass = fastFlips.length < MAX_FAST_FLIPS;

  const seasonedHeld = countedHeld.filter(
    (lot) => daysBetween(lot.acquiredAt, now) >= MIN_HOLD_DAYS,
  );
  const valued = seasonedHeld.filter((lot) => {
    const floor = floors.get(tokenKey(lot.contract, lot.tokenId));
    return (floor?.usd ?? 0) > 0 || (floor?.eth ?? 0) > 0;
  });
  const holdPass = valued.length >= 1;

  const heldNotes: HeldNftNote[] = [...countedHeld]
    .sort((a, b) => {
      const aFloor = floors.get(tokenKey(a.contract, a.tokenId));
      const bFloor = floors.get(tokenKey(b.contract, b.tokenId));
      return (bFloor?.usd ?? 0) - (aFloor?.usd ?? 0);
    })
    .slice(0, 20)
    .map((lot) => {
    const floor = floors.get(tokenKey(lot.contract, lot.tokenId));
    return {
      name: lot.name || "NFT #" + lot.tokenId,
      contract: lot.contract,
      tokenId: lot.tokenId,
      holdDays: daysBetween(lot.acquiredAt, now),
      acquiredBy: lot.acquiredBy === "mint" ? "mint" : "buy",
      floorEth: floor?.eth ?? null,
      floorUsd: floor?.usd ?? null,
      opensea:
        "https://opensea.io/assets/ethereum/" + lot.contract + "/" + lot.tokenId,
    };
  });

  const ageEvidence = live.firstTx
    ? [etherscanTx(live.firstTx.hash), etherscanAddress(live.wallet)]
    : [etherscanAddress(live.wallet)];
  const nftEvidence = [
    ...countedHeld.slice(0, 3).map((lot) => etherscanTx(lot.acquiredHash)),
    ...countedClosed.slice(0, 3).flatMap((lot) =>
      lot.soldHash ? [etherscanTx(lot.soldHash)] : [],
    ),
  ];
  const flipEvidence = fastFlips.slice(0, 5).flatMap((lot) => {
    const links = [etherscanTx(lot.acquiredHash)];
    if (lot.soldHash) links.push(etherscanTx(lot.soldHash));
    return links;
  });
  const holdEvidence = valued.slice(0, 3).flatMap((lot) => [
    etherscanTx(lot.acquiredHash),
    openseaAsset(lot.contract, lot.tokenId),
  ]);

  const rules: RuleRow[] = [
    {
      id: "age",
      label: "Wallet age at least 2 years",
      pass: agePass,
      found: live.firstTx
        ? ageDays.toFixed(1) + " days"
        : "No on-chain transaction",
      detail: live.firstTx
        ? "First transaction " +
          new Date(live.firstTx.timestamp * 1000).toISOString().slice(0, 10)
        : "This wallet has no first on-chain transaction.",
      evidence: ageEvidence,
    },
    {
      id: "balance",
      label: "ETH balance at least $100",
      pass: balancePass,
      found: "$" + balanceUsd.toFixed(2) + " (" + balanceEth.toFixed(6) + " ETH)",
      detail:
        "Live ETH balance converted with the fetched ETH/USD price of $" +
        live.ethUsd.toFixed(2) +
        ".",
      evidence: [etherscanAddress(live.wallet)],
    },
    {
      id: "median",
      label: "Median NFT hold time at least 50 days",
      pass: medianPass,
      found:
        medianHold === null
          ? "No bought or minted NFTs to measure"
          : medianHold.toFixed(1) + " days across " + holds.length + " NFTs",
      detail:
        "Counts bought or minted NFTs still held and NFTs already sold. Free transfers and linked-wallet wash trades are ignored.",
      evidence: nftEvidence,
    },
    {
      id: "flips",
      label: "Fewer than 3 NFT sales within 7 days, last 12 months",
      pass: flipPass,
      found: String(fastFlips.length) + " fast flips",
      detail:
        "A fast flip is a paid sale within 7 days of buying or minting, in the last 12 months.",
      evidence: flipEvidence,
    },
    {
      id: "seasoned",
      label: "Holds at least 1 bought or minted NFT for 50+ days with value",
      pass: holdPass,
      found:
        valued.length +
        " qualifying held NFTs; " +
        seasonedHeld.length +
        " held 50+ days",
      detail:
        seasonedHeld.length && !valued.length
          ? "A held NFT older than 50 days has no published floor, so it cannot pass as a valued hold."
          : "Free transferred NFTs do not count. Floor is shown when OpenSea publishes one.",
      evidence: holdEvidence,
    },
  ];

  return {
    rules,
    ageDays: live.firstTx ? ageDays : null,
    balanceUsd,
    balanceEth: balanceEth.toFixed(6),
    nftsHeld: countedHeld.length,
    nftsSold: countedClosed.length,
    medianHoldDays: medianHold,
    fastFlips: fastFlips.length,
    heldNotes,
    onchainPass: rules.every((rule) => rule.pass),
  };
}

export function linkedRule(
  warning: string,
  pass: boolean,
  evidence: EvidenceLink[],
): RuleRow {
  return {
    id: "linked",
    label: "One allowlist spot per person or funding cluster",
    pass,
    found: warning,
    detail:
      "Flags wallets funded by the same wallet, or that sent ETH or NFTs directly to another applicant wallet.",
    evidence,
  };
}

export function twitterRule(username: string, postLink: string): RuleRow {
  return {
    id: "twitter",
    label: "Twitter/X proof",
    pass: false,
    found: "PENDING MANUAL CHECK",
    detail:
      "X username @" +
      username.replace(/^@/, "") +
      " and the post link are stored for a person to review. This checker never auto-passes X proof.",
    evidence: postLink
      ? [{ label: "Submitted X post", href: postLink }]
      : [],
  };
}

export function nftKey(move: Pick<NftMove, "contract" | "tokenId">) {
  return tokenKey(move.contract, move.tokenId);
}
