import { Buffer } from "buffer";
import type { Activity, HistoryPage, Scan } from "./types";

export const feeds = [
  "txlist",
  "tokentx",
  "txlistinternal",
  "tokennfttx",
  "token1155tx",
] as const;
export type Feed = (typeof feeds)[number];
export type Position = [number, number];
export type Positions = (Position | null)[];
export const initialPositions = (): Positions => feeds.map(() => [99999999, 1]);
export const historyBatch = 100;

export function decodePositions(cursor?: string): Positions {
  if (!cursor || /^\d+$/.test(cursor)) return initialPositions();
  const decoded = JSON.parse(Buffer.from(cursor.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
  if (Number.isSafeInteger(decoded?.block_number)) return initialPositions();
  if (
    !Array.isArray(decoded) ||
    decoded.length !== feeds.length ||
    !decoded.some(Boolean) ||
    !decoded.every(
      (pos) =>
        pos === null ||
        (Array.isArray(pos) &&
          pos.length === 2 &&
          pos.every(Number.isSafeInteger) &&
          pos[0] >= 0 &&
          pos[0] <= 99999999 &&
          pos[1] > 0),
    )
  )
    throw new Error("Invalid Ethereum history position.");
  return decoded;
}

export function positionsAtHead(cursor: string | undefined, head: number): Positions {
  const positions = decodePositions(cursor);
  if (cursor && !/^\d+$/.test(cursor)) return positions;
  if (!Number.isSafeInteger(head) || head < 0 || head > 99999999)
    throw new Error("Invalid Ethereum head.");
  return positions.map(() => [head, 1]);
}

export type IndexedRow = {
  blockNumber: string;
  timeStamp: string;
  hash: string;
  from: string;
  to: string;
  value?: string;
  isError?: string;
  txreceipt_status?: string;
  contractAddress?: string;
  tokenDecimal?: string;
  tokenSymbol?: string;
  tokenID?: string;
  tokenValue?: string;
};

// Return whole blocks. If one block fills a page, paginate within the same query.
export function blockPage(
  rows: IndexedRow[],
  [end, page]: Position,
): { rows: IndexedRow[]; next: Position | null } {
  if (
    !Array.isArray(rows) ||
    rows.some(
      (r, i) =>
        !/^0x[\da-f]{64}$/i.test(r.hash) ||
        !/^\d+$/.test(r.blockNumber) ||
        !Number.isSafeInteger(+r.timeStamp) ||
        +r.timeStamp <= 0 ||
        +r.blockNumber > (i ? +rows[i - 1].blockNumber : end),
    )
  )
    throw new Error("Invalid Ethereum page");
  if (!rows.length) return { rows, next: null };
  const last = Number(rows.at(-1)!.blockNumber);
  // Even a short response gets an explicit probe for earlier blocks.
  if (rows.length < historyBatch)
    return { rows, next: last > 0 ? [last - 1, 1] : null };
  const whole = rows.filter((row) => Number(row.blockNumber) > last);
  if (!whole.length) return { rows, next: [end, page + 1] };
  return { rows: whole, next: [last, 1] };
}

export function indexedActivity(row: IndexedRow, feed: Feed): Activity {
  const native = feed === "txlist" || feed === "txlistinternal";
  const failed = row.isError === "1" || row.txreceipt_status === "0";
  const from = row.from?.toLowerCase(),
    to = row.to?.toLowerCase();
  const mint = native ? "ETH" : row.contractAddress?.toLowerCase();
  const decimals = native
    ? 18
    : feed === "tokentx"
      ? Number(row.tokenDecimal)
      : 0;
  const raw =
    feed === "tokennfttx"
      ? "1"
      : feed === "token1155tx"
        ? row.tokenValue
        : row.value;
  const amount = Number(raw) / 10 ** decimals;
  const symbol = native
    ? "ETH"
    : (row.tokenSymbol || mint?.slice(0, 8) || "Token") +
      (row.tokenID ? " #" + row.tokenID : "");
  const transfers =
    !failed && from && to && mint && Number.isFinite(amount) && amount > 0
      ? [{ source: from, destination: to, mint, amount, symbol }]
      : [];
  return {
    signature: row.hash.toLowerCase(),
    timestamp: +row.timeStamp,
    slot: +row.blockNumber,
    status: failed
      ? feed === "txlistinternal"
        ? "unavailable"
        : "failed"
      : "success",
    kind: transfers.length ? "transfer" : "activity",
    description:
      feed === "txlistinternal"
        ? "Internal call"
        : !native
          ? "Token transfer"
          : transfers.length
            ? "ETH transfer"
            : "Contract interaction",
    signers: feed === "txlist" && from ? [from] : [],
    programs: feed === "txlist" && to ? [to] : [],
    transfers,
  };
}

export function combineActivity(
  activities: Activity[],
  incoming: Activity[],
  ethereum: boolean,
) {
  const map = new Map(activities.map((row) => [row.signature, row]));
  for (const row of incoming) {
    const old = map.get(row.signature);
    if (!old || old.status === "unavailable") {
      map.set(row.signature, row);
      continue;
    }
    if (!ethereum || row.status === "unavailable") continue;
    const failed = old.status === "failed" || row.status === "failed";
    const transfers = failed ? [] : [...old.transfers, ...row.transfers];
    map.set(row.signature, {
      ...old,
      status: failed ? "failed" : "success",
      transfers,
      kind: transfers.length ? "transfer" : "activity",
      description: old.transfers.length ? old.description : row.description,
      signers: [...new Set([...old.signers, ...row.signers])],
      programs: [...new Set([...old.programs, ...row.programs])],
    });
  }
  return [...map.values()].sort(
    (a, b) =>
      (b.timestamp ?? Infinity) - (a.timestamp ?? Infinity) || b.slot - a.slot,
  );
}

export function historyDate(timestamp: number) {
  return new Date(timestamp * 1000).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function checkPage(
  page: HistoryPage,
  address: string,
  cursor: string | null,
  seen: Set<string>,
) {
  if (
    page.address !== address ||
    !Array.isArray(page.activities) ||
    (!page.nextCursor && !page.oldestReached)
  )
    throw new Error("The provider didn’t confirm the end of this history.");
  if (
    page.nextCursor &&
    (page.nextCursor === cursor || seen.has(page.nextCursor))
  )
    throw new Error("The provider repeated a page. History is incomplete.");
}

export function advanceAccount(scan: Scan): Scan {
  if (!scan.oldestReached) return scan;
  const [account, ...remaining] = scan.tokenAccounts ?? [];
  if (!account) return { ...scan, historyAccount: undefined };
  return {
    ...scan,
    historyAccount: account,
    tokenAccounts: remaining,
    nextCursor: null,
    oldestReached: false,
  };
}
