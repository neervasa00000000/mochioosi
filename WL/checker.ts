import "server-only";
import { ProviderError } from "@/lib/rpc";
import { loadFloors, loadLiveWallet } from "./live";
import {
  classifyLots,
  evaluateOnchain,
  etherscanTx,
  linkedRule,
  twitterRule,
} from "./rules";
import { getApplicant, listApplicants, saveApplicant } from "./store";
import type {
  ApplicantRecord,
  CheckResult,
  EvidenceLink,
  ManualStatus,
  PublicCheck,
} from "./types";

function occupiesSpot(record: ApplicantRecord) {
  return (
    record.manualStatus === "approved" ||
    record.result === "PENDING MANUAL CHECK" ||
    record.result === "PASS"
  );
}

function clusterIdFor(wallet: string, members: string[]) {
  return [...new Set([wallet, ...members])].sort()[0];
}

export async function runCheck(input: {
  wallet: string;
  xUsername: string;
  postLink: string;
  ownershipVerified: boolean;
}): Promise<PublicCheck> {
  const applicants = await listApplicants();
  const others = applicants.filter((row) => row.wallet !== input.wallet);
  const live = await loadLiveWallet(
    input.wallet,
    others.map((row) => row.wallet),
  );
  const now = Math.floor(Date.now() / 1000);

  const peers = new Set<string>();
  const evidence: EvidenceLink[] = [];
  if (live.funder) {
    for (const other of others) {
      if (other.funder && other.funder === live.funder.address) {
        peers.add(other.wallet);
        evidence.push(etherscanTx(live.funder.hash));
      }
    }
  }
  for (const move of live.nativeMoves) {
    if (move.valueWei <= 0n) continue;
    const counterparty =
      move.from === input.wallet
        ? move.to
        : move.to === input.wallet
          ? move.from
          : "";
    if (counterparty && others.some((row) => row.wallet === counterparty)) {
      peers.add(counterparty);
      evidence.push(etherscanTx(move.hash));
    }
  }
  for (const move of live.nftMoves) {
    const counterparty =
      move.from === input.wallet
        ? move.to
        : move.to === input.wallet
          ? move.from
          : "";
    if (counterparty && others.some((row) => row.wallet === counterparty)) {
      peers.add(counterparty);
      evidence.push(etherscanTx(move.hash));
    }
  }

  const linked = peers;
  const lots = classifyLots(live, linked);
  const seasoned = lots.held
    .filter(
      (lot) =>
        lot.acquiredBy !== "transfer" &&
        (now - lot.acquiredAt) / 86_400 >= 50,
    )
    .sort((a, b) => a.acquiredAt - b.acquiredAt);
  let floors = new Map<string, { eth: number | null; usd: number | null }>();
  const sources = [...live.sources];
  if (seasoned.length) {
    const loaded = await loadFloors(
      seasoned.map((lot) => ({ contract: lot.contract, tokenId: lot.tokenId })),
      live.ethUsd,
    );
    floors = loaded.floors;
    sources.push(loaded.source);
  }

  const onchain = evaluateOnchain(live, now, linked, floors);
  const blocking = others.filter(
    (row) => peers.has(row.wallet) && occupiesSpot(row),
  );
  const linkedPass = blocking.length === 0;
  const linkedWarning = linkedPass
    ? peers.size
      ? "Linked applicant activity found, but no other wallet in this cluster currently holds the spot."
      : "No linked applicant wallet found."
    : "Linked to another applicant cluster. One allowlist spot is allowed per person or funding cluster.";
  const rules = [
    ...onchain.rules,
    linkedRule(linkedWarning, linkedPass, evidence.slice(0, 6)),
    twitterRule(input.xUsername, input.postLink),
  ];

  const onchainAndLinked = onchain.onchainPass && linkedPass;
  let result: CheckResult = onchainAndLinked ? "PENDING MANUAL CHECK" : "FAIL";
  let manualStatus: ManualStatus = onchainAndLinked ? "pending" : "not_required";

  const previous = await getApplicant(input.wallet);
  if (
    previous &&
    previous.manualStatus === "approved" &&
    onchainAndLinked
  ) {
    result = "PASS";
    manualStatus = "approved";
  } else if (previous && previous.manualStatus === "rejected") {
    result = "FAIL";
    manualStatus = "rejected";
  }

  const record: ApplicantRecord = {
    wallet: input.wallet,
    xUsername: input.xUsername,
    postLink: input.postLink,
    result,
    walletAgeDays: onchain.ageDays,
    balanceUsd: onchain.balanceUsd,
    nftsHeld: onchain.nftsHeld,
    nftsSold: onchain.nftsSold,
    medianHoldDays: onchain.medianHoldDays,
    fastFlips: onchain.fastFlips,
    linkedWarning,
    clusterId: clusterIdFor(input.wallet, [...peers]),
    checkedAt: live.fetchedAt,
    manualStatus,
    ownershipVerified: input.ownershipVerified,
    rules,
    evidence: rules.flatMap((rule) => rule.evidence),
    sources,
    funder: live.funder?.address ?? null,
    peers: [...peers],
  };
  await saveApplicant(record);

  return {
    wallet: input.wallet,
    result,
    checkedAt: live.fetchedAt,
    sources,
    ownershipVerified: input.ownershipVerified,
    summary: {
      walletAgeDays: onchain.ageDays,
      walletAgeLabel:
        onchain.ageDays === null
          ? "No on-chain transaction"
          : onchain.ageDays.toFixed(1) + " days",
      balanceUsd: onchain.balanceUsd,
      balanceEth: onchain.balanceEth,
      nftsHeld: onchain.nftsHeld,
      nftsSold: onchain.nftsSold,
      medianHoldDays: onchain.medianHoldDays,
      fastFlips: onchain.fastFlips,
      linkedWarning,
    },
    rules,
    heldNotes: onchain.heldNotes,
    xUsername: input.xUsername,
    postLink: input.postLink,
    manualStatus,
  };
}

export function publicError(error: unknown): PublicCheck {
  const message =
    error instanceof ProviderError
      ? error.message
      : error instanceof Error
        ? error.message
        : "The live wallet check could not finish.";
  return {
    wallet: "",
    result: "ERROR",
    error: message,
    checkedAt: new Date().toISOString(),
    sources: [],
    ownershipVerified: false,
    summary: {
      walletAgeDays: null,
      walletAgeLabel: "",
      balanceUsd: null,
      balanceEth: null,
      nftsHeld: null,
      nftsSold: null,
      medianHoldDays: null,
      fastFlips: null,
      linkedWarning: "",
    },
    rules: [],
    heldNotes: [],
    xUsername: "",
    postLink: "",
    manualStatus: "not_required",
  };
}
