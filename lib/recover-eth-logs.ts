export const APPROVAL_TOPIC =
  "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";
export const APPROVAL_FOR_ALL_TOPIC =
  "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31";
export const PERMIT2_APPROVAL_TOPIC =
  "0xda9fa7c1b00402c17d0161b249b1ab8bbec047c5a52207b9c112deffd817036b";

export type HistoryLog = {
  address?: string;
  topics?: string[];
  data?: string;
  blockNumber?: string;
  logIndex?: string;
};

export type HistoryCandidate = {
  token: string;
  spender: string;
  kind: "approval" | "operator" | "permit2" | "nft";
  tokenId?: string;
};

function topicAddress(topic?: string) {
  const hex = (topic || "").toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/.test(hex)) return "";
  const address = "0x" + hex.slice(24);
  return /^0x[0-9a-f]{40}$/.test(address) ? address : "";
}

function contractAddress(value?: string) {
  const address = (value || "").toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(address) ? address : "";
}

function word(data: string | undefined, index: number) {
  const hex = (data || "0x").replace(/^0x/, "").padEnd((index + 1) * 64, "0");
  return hex.slice(index * 64, index * 64 + 64);
}

function order(log: HistoryLog) {
  const block = Number.parseInt(log.blockNumber || "0", 16);
  const index = Number.parseInt(log.logIndex || "0", 16);
  return [
    Number.isFinite(block) ? block : 0,
    Number.isFinite(index) ? index : 0,
  ] as const;
}

function later(left: HistoryLog, right: HistoryLog) {
  const [leftBlock, leftIndex] = order(left);
  const [rightBlock, rightIndex] = order(right);
  return rightBlock > leftBlock || (rightBlock === leftBlock && rightIndex >= leftIndex);
}

export function candidatesFromLogs(
  logs: HistoryLog[],
  source: "approval" | "operator" | "permit2",
) {
  const latest = new Map<string, HistoryLog>();
  for (const log of logs) {
    const token =
      source === "permit2"
        ? topicAddress(log.topics?.[2])
        : contractAddress(log.address);
    if (!token) continue;
    const key =
      source === "approval" && (log.topics?.length ?? 0) >= 4
        ? "nft:" + token + ":" + (log.topics?.[3] || "")
        : source +
          ":" +
          token +
          ":" +
          (source === "permit2"
            ? topicAddress(log.topics?.[3])
            : topicAddress(log.topics?.[2]));
    const previous = latest.get(key);
    if (!previous || later(previous, log)) latest.set(key, log);
  }

  const candidates: HistoryCandidate[] = [];
  for (const log of latest.values()) {
    if (source === "operator") {
      const token = contractAddress(log.address);
      const spender = topicAddress(log.topics?.[2]);
      if (!token || !spender || BigInt("0x" + word(log.data, 0)) === 0n) continue;
      candidates.push({ token, spender, kind: "operator" });
      continue;
    }
    if (source === "permit2") {
      const token = topicAddress(log.topics?.[2]);
      const spender = topicAddress(log.topics?.[3]);
      const amount = BigInt("0x" + word(log.data, 0));
      if (!token || !spender || amount === 0n) continue;
      candidates.push({ token, spender, kind: "permit2" });
      continue;
    }
    const token = contractAddress(log.address);
    const spender = topicAddress(log.topics?.[2]);
    if (!token || !spender || spender === "0x" + "0".repeat(40)) continue;
    if ((log.topics?.length ?? 0) >= 4) {
      const tokenId = BigInt(log.topics?.[3] || "0x0").toString();
      candidates.push({ token, spender, kind: "nft", tokenId });
      continue;
    }
    if (BigInt("0x" + word(log.data, 0)) === 0n) continue;
    candidates.push({ token, spender, kind: "approval" });
  }
  return candidates;
}
