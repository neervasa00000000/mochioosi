import "server-only";
import { rememberAllowedHost, safeFetch } from "./http";
import { MULTICALL3, PERMIT2, spenderName } from "./recover-eth-spenders";
import {
  APPROVAL_FOR_ALL_TOPIC,
  APPROVAL_TOPIC,
  PERMIT2_APPROVAL_TOPIC,
  candidatesFromLogs,
  type HistoryCandidate,
  type HistoryLog,
} from "./recover-eth-logs";
import { decodeAggregate3, encodeAggregate3 } from "./recover-multicall";
import type { RecoverItem } from "./recover-classify";
import { ethereumRevokeCall, readRevertReason } from "./recover-tx";

const MAX_TOKENS = 80;
const MULTICALL_BATCH = 40;

type Candidate = HistoryCandidate & {
  symbol?: string;
  name?: string;
};

type EthplorerInfo = {
  tokens?: {
    tokenInfo?: {
      address?: string;
      name?: string;
      symbol?: string;
      decimals?: string | number;
    };
  }[];
};

function explorerKey() {
  return process.env.ETHPLORER_API_KEY?.trim() || "freekey";
}

function padAddress(address: string) {
  return "0x" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

function padUint(value: string) {
  return BigInt(value).toString(16).padStart(64, "0");
}

async function ethRpc(method: string, params: unknown[]) {
  const custom = process.env.ETH_RPC_URL?.trim();
  if (custom) rememberAllowedHost(custom);
  const endpoints = (
    method === "eth_getLogs"
      ? [custom, "https://mainnet.gateway.tenderly.co"]
      : [
          custom,
          "https://ethereum.publicnode.com",
          "https://mainnet.gateway.tenderly.co",
        ]
  ).filter((value): value is string => Boolean(value));
  let lastError: unknown;
  for (const url of endpoints) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await safeFetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "mochioosi/0.1",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          timeout: method === "eth_getLogs" ? 15_000 : 12_000,
        });
        if (!response.ok) {
          lastError = new Error("Ethereum RPC request failed.");
          continue;
        }
        const payload = await response.json();
        if (payload.error) {
          lastError = new Error(payload.error.message || "Ethereum RPC error.");
          continue;
        }
        return payload.result;
      } catch (error) {
        lastError = error;
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("The Ethereum provider is unavailable.");
}

async function ethCall(to: string, data: string) {
  return (await ethRpc("eth_call", [{ to, data }, "latest"])) as string;
}

function isRevert(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /execution reverted|revert/i.test(message);
}

export async function simulateEthereumCall(
  from: string,
  to: string,
  data: string,
) {
  const custom = process.env.ETH_RPC_URL?.trim();
  if (custom) rememberAllowedHost(custom);
  const endpoints = [
    custom,
    "https://ethereum.publicnode.com",
    "https://mainnet.gateway.tenderly.co",
  ].filter((value): value is string => Boolean(value));

  for (const url of endpoints) {
    try {
      const response = await safeFetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "mochioosi/0.1",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_call",
          params: [{ from, to, data, value: "0x0" }, "latest"],
        }),
        timeout: 12_000,
      });
      if (!response.ok) continue;
      const payload = (await response.json()) as {
        result?: string;
        error?: { message?: string; data?: string };
      };
      if (payload.error) {
        const message = payload.error.message || "";
        const detail =
          typeof payload.error.data === "string" ? payload.error.data : "";
        if (isRevert(message) || detail.startsWith("0x08c379a0"))
          return {
            ok: false as const,
            reason: readRevertReason(message, detail),
          };
        continue;
      }
      if (typeof payload.result !== "string") continue;
      if (payload.result !== "0x" && !/^0x0{63}1$/i.test(payload.result))
        return {
          ok: false as const,
          reason: "Contract did not return a successful result.",
        };
      return { ok: true as const };
    } catch (error) {
      if (isRevert(error))
        return {
          ok: false as const,
          reason: readRevertReason(error instanceof Error ? error.message : ""),
        };
    }
  }
  return {
    ok: false as const,
    reason: "Simulation unavailable. Refresh before signing.",
  };
}

async function ethplorer<T>(path: string): Promise<T> {
  const join = path.includes("?") ? "&" : "?";
  const response = await safeFetch(
    "https://api.ethplorer.io" +
      path +
      join +
      "apiKey=" +
      encodeURIComponent(explorerKey()),
    { timeout: 12_000 },
  );
  if (!response.ok)
    throw new Error("The Ethereum indexer could not complete this request.");
  return (await response.json()) as T;
}

async function multicall(calls: { to: string; data: string }[]) {
  const results: { success: boolean; data: string }[] = [];
  for (let index = 0; index < calls.length; index += MULTICALL_BATCH) {
    const batch = calls.slice(index, index + MULTICALL_BATCH);
    try {
      const raw = await ethCall(MULTICALL3, encodeAggregate3(batch));
      const decoded = decodeAggregate3(raw);
      if (decoded.length !== batch.length)
        throw new Error("Multicall size mismatch.");
      results.push(...decoded);
    } catch {
      for (const call of batch) {
        try {
          results.push({
            success: true,
            data: await ethCall(call.to, call.data),
          });
        } catch {
          results.push({ success: false, data: "0x" });
        }
      }
    }
  }
  return results;
}

function allowanceCall(token: string, owner: string, spender: string) {
  return {
    to: token,
    data:
      "0xdd62ed3e" + padAddress(owner).slice(2) + padAddress(spender).slice(2),
  };
}

function operatorCall(token: string, owner: string, operator: string) {
  return {
    to: token,
    data:
      "0xe985e9c5" + padAddress(owner).slice(2) + padAddress(operator).slice(2),
  };
}

function permit2Call(owner: string, token: string, spender: string) {
  return {
    to: PERMIT2,
    data:
      "0x927da105" +
      padAddress(owner).slice(2) +
      padAddress(token).slice(2) +
      padAddress(spender).slice(2),
  };
}

function approvedCall(token: string, tokenId: string) {
  return { to: token, data: "0x081812fc" + padUint(tokenId) };
}

function ownerCall(token: string, tokenId: string) {
  return { to: token, data: "0x6352211e" + padUint(tokenId) };
}

function readUint(data: string) {
  try {
    return BigInt(data || "0x0");
  } catch {
    return 0n;
  }
}

function readText(data: string) {
  const hex = (data || "").replace(/^0x/, "");
  if (hex.length < 128) return "";
  try {
    const length = Number.parseInt(hex.slice(64, 128), 16);
    if (!Number.isFinite(length) || length <= 0 || length > 64) return "";
    const text = Buffer.from(hex.slice(128, 128 + length * 2), "hex")
      .toString("utf8")
      .replace(/\0/g, "")
      .trim();
    return text;
  } catch {
    return "";
  }
}

function readAddress(data: string) {
  const hex = (data || "").toLowerCase().replace(/^0x/, "");
  if (hex.length < 40) return "";
  const address = "0x" + hex.slice(-40);
  return /^0x[0-9a-f]{40}$/.test(address) ? address : "";
}

function readPermit2(data: string) {
  const hex = data.replace(/^0x/, "").padStart(192, "0");
  return {
    amount: BigInt("0x" + hex.slice(0, 64)),
    expiration: Number.parseInt(hex.slice(64, 128), 16),
  };
}

async function heldTokens(address: string, warnings: string[]) {
  try {
    const info = await ethplorer<EthplorerInfo>("/getAddressInfo/" + address);
    const tokens = [];
    for (const row of info.tokens ?? []) {
      const mint = row.tokenInfo?.address?.toLowerCase();
      if (!mint || !/^0x[0-9a-f]{40}$/.test(mint)) continue;
      tokens.push({
        mint,
        symbol: row.tokenInfo?.symbol || mint.slice(0, 6),
        name: row.tokenInfo?.name || "Token",
        decimals: Number(row.tokenInfo?.decimals ?? 18),
      });
      if (tokens.length >= MAX_TOKENS) break;
    }
    if ((info.tokens?.length ?? 0) > MAX_TOKENS)
      warnings.push(
        "Preview labels use the first " + MAX_TOKENS + " indexed tokens.",
      );
    return tokens;
  } catch {
    warnings.push("Some token names may be unavailable.");
    return [];
  }
}

async function approvalLogs(
  address: string,
  topic0: string,
  from: number,
  to: number,
) {
  const query = new URLSearchParams({
    module: "logs",
    action: "getLogs",
    fromBlock: String(from),
    toBlock: String(to),
    topic0,
    topic1: padAddress(address),
    topic0_1_opr: "and",
    page: "1",
    offset: "1000",
  });
  if (topic0 === PERMIT2_APPROVAL_TOPIC) query.set("address", PERMIT2);
  const urls = [
    "https://api.routescan.io/v2/network/mainnet/evm/1/etherscan/api?" + query,
  ];
  const key = process.env.ETHERSCAN_API_KEY?.trim();
  if (key)
    urls.push(
      "https://api.etherscan.io/v2/api?chainid=1&" +
        query +
        "&apikey=" +
        encodeURIComponent(key),
    );
  for (const url of urls) {
    try {
      const response = await safeFetch(url, { timeout: 12000 });
      if (!response.ok) continue;
      const payload = await response.json();
      if (
        Array.isArray(payload.result) &&
        (payload.status === "1" ||
          (!payload.result.length &&
            /no (logs|records) found/i.test(payload.message)))
      )
        return payload.result as HistoryLog[];
    } catch {
      continue;
    }
  }
  // An explorer outage must not be the only path to approval history.
  // RPC uses the same event signature and indexed owner filter.
  const filter = {
    fromBlock: "0x" + from.toString(16),
    toBlock: "0x" + to.toString(16),
    topics: [topic0, padAddress(address)],
    ...(topic0 === PERMIT2_APPROVAL_TOPIC ? { address: PERMIT2 } : {}),
  };
  const logs = await ethRpc("eth_getLogs", [filter]);
  if (!Array.isArray(logs)) throw new Error("Approval range unavailable");
  return logs as HistoryLog[];
}

async function routescanApprovals(address: string, warnings: string[]) {
  const candidates: Candidate[] = [];
  let next = "";
  for (let page = 0; page < 3; page++) {
    const url =
      "https://api.routescan.io/v2/network/mainnet/evm/1/address/" +
      address +
      "/erc20-approvals?limit=100&sort=timestamp,desc" +
      (next ? "&next=" + encodeURIComponent(next) : "");
    const response = await safeFetch(url, {
      timeout: 15_000,
      headers: { "User-Agent": "mochioosi/0.1", Accept: "application/json" },
    });
    if (!response.ok) throw new Error("Token approval index request failed.");
    const payload = (await response.json()) as {
      items?: {
        tokenAddress?: string;
        tokenSymbol?: string;
        tokenName?: string;
        currentAllowance?: string;
        spender?: { id?: string };
      }[];
      link?: { next?: string };
    };
    for (const row of payload.items ?? []) {
      const token = row.tokenAddress?.toLowerCase() || "";
      const spender = row.spender?.id?.toLowerCase() || "";
      if (!/^0x[0-9a-f]{40}$/.test(token) || !/^0x[0-9a-f]{40}$/.test(spender))
        continue;
      if (!row.currentAllowance || row.currentAllowance === "0") continue;
      candidates.push({
        token,
        spender,
        kind: "approval",
        symbol: row.tokenSymbol,
        name: row.tokenName,
      });
    }
    next = payload.link?.next || "";
    if (!next) break;
  }
  if (next)
    warnings.push(
      "Quick preview covers the first 300 indexed entries. The block scan checks older permissions.",
    );
  return candidates;
}

function addCandidate(map: Map<string, Candidate>, candidate: Candidate) {
  const key =
    candidate.kind +
    ":" +
    candidate.token +
    ":" +
    candidate.spender +
    ":" +
    (candidate.tokenId || "");
  const previous = map.get(key);
  map.set(key, {
    ...candidate,
    symbol: candidate.symbol || previous?.symbol,
    name: candidate.name || previous?.name,
  });
}

function spenderLabel(address: string) {
  return spenderName(address) || address.slice(0, 8) + "…" + address.slice(-4);
}

export async function ethereumApprovals(address: string, warnings: string[]) {
  const owner = address.toLowerCase();
  const tokens = await heldTokens(owner, warnings);
  const tokenMeta = new Map(tokens.map((token) => [token.mint, token]));
  const candidates = new Map<string, Candidate>();

  const historyCandidates = await routescanApprovals(owner, warnings).catch(
    () => {
      warnings.push(
        "The initial approval index is unavailable. Check the block scan below for permissions.",
      );
      return [];
    },
  );
  for (const candidate of historyCandidates) {
    const meta = tokenMeta.get(candidate.token);
    addCandidate(candidates, {
      ...candidate,
      symbol: candidate.symbol || meta?.symbol,
      name: candidate.name || meta?.name,
    });
  }

  return verifyApprovals(owner, [...candidates.values()], warnings);
}

export async function approvalPage(owner: string, end: string) {
  const to =
    end === "latest"
      ? Number(await ethRpc("eth_blockNumber", []))
      : Number(end);
  if (!Number.isSafeInteger(to) || to < 0 || (end === "latest" && !to))
    throw new Error("Invalid block");
  let from = Math.max(0, to - 99999);
  while (true) {
    const logs = await Promise.all(
      [APPROVAL_TOPIC, APPROVAL_FOR_ALL_TOPIC, PERMIT2_APPROVAL_TOPIC].map(
        (topic) => approvalLogs(owner, topic, from, to),
      ),
    );
    if (logs.some((rows) => rows.length >= 1000)) {
      if (from === to) throw new Error("Too many events in this block");
      from = Math.ceil((from + to) / 2);
      continue;
    }
    const candidates = [
      ...candidatesFromLogs(logs[0], "approval"),
      ...candidatesFromLogs(logs[1], "operator"),
      ...candidatesFromLogs(logs[2], "permit2"),
    ];
    if (candidates.length > 40 && from < to) {
      from = Math.ceil((from + to) / 2);
      continue;
    }
    const warnings: string[] = [];
    const items = await verifyApprovals(owner, candidates, warnings);
    return {
      items,
      warnings,
      nextBlock: from === 0 ? null : from - 1,
      from,
      to,
    };
  }
}

export async function recheckApprovals(owner: string, ids: string[]) {
  const candidates: Candidate[] = [];
  for (const id of new Set(ids)) {
    if (typeof id !== "string" || id.length > 180) continue;
    const match =
      /^(approval|operator|permit2|nft):(0x[0-9a-f]{40}):(0x[0-9a-f]{40})(?::([0-9]{1,78}))?$/.exec(
        id,
      );
    if (!match) continue;
    const [, kind, token, spender, tokenId] = match;
    if (
      (kind === "nft") !== Boolean(tokenId) ||
      (tokenId && BigInt(tokenId) >= 2n ** 256n)
    )
      continue;
    candidates.push({
      kind: kind as Candidate["kind"],
      token,
      spender,
      tokenId,
    });
  }
  return verifyApprovals(owner, candidates, [], true);
}

async function verifyApprovals(
  owner: string,
  list: Candidate[],
  warnings: string[],
  prepare = false,
) {
  const calls = list.flatMap((candidate) => {
    if (candidate.kind === "operator")
      return [operatorCall(candidate.token, owner, candidate.spender)];
    if (candidate.kind === "permit2")
      return [permit2Call(owner, candidate.token, candidate.spender)];
    if (candidate.kind === "nft" && candidate.tokenId)
      return [
        approvedCall(candidate.token, candidate.tokenId),
        ownerCall(candidate.token, candidate.tokenId),
      ];
    return [allowanceCall(candidate.token, owner, candidate.spender)];
  });
  const results = await multicall(calls);
  const now = Math.floor(Date.now() / 1000);
  const items: RecoverItem[] = [];
  let cursor = 0;
  for (const candidate of list) {
    const label = spenderLabel(candidate.spender);
    if (candidate.kind === "nft" && candidate.tokenId) {
      const approved = results[cursor];
      const owned = results[cursor + 1];
      cursor += 2;
      if (!approved?.success || !owned?.success) {
        warnings.push("One approval could not be re-checked and was left out.");
        continue;
      }
      if (
        readAddress(approved.data) !== candidate.spender ||
        readAddress(owned.data) !== owner
      )
        continue;
      items.push({
        id:
          "nft:" +
          candidate.token +
          ":" +
          candidate.spender +
          ":" +
          candidate.tokenId,
        kind: "operator",
        account: candidate.token,
        mint: candidate.token,
        symbol: candidate.symbol,
        name: candidate.name,
        spender: candidate.spender,
        tokenId: candidate.tokenId,
        lamports: 0,
        reclaimSol: 0,
        actionable: true,
        detail:
          label +
          " can still move NFT #" +
          candidate.tokenId +
          " until that approval is cleared.",
      });
      continue;
    }

    const result = results[cursor];
    cursor += 1;
    if (!result?.success) {
      warnings.push("One approval could not be re-checked and was left out.");
      continue;
    }
    if (candidate.kind === "approval") {
      const amount = readUint(result.data);
      if (amount === 0n) continue;
      const unlimited = amount > 2n ** 255n;
      items.push({
        id: "approval:" + candidate.token + ":" + candidate.spender,
        kind: "approval",
        account: candidate.token,
        mint: candidate.token,
        symbol: candidate.symbol,
        name: candidate.name,
        spender: candidate.spender,
        allowance: amount.toString(),
        unlimited,
        lamports: 0,
        reclaimSol: 0,
        actionable: true,
        detail: unlimited
          ? label + " still has an unlimited token allowance."
          : label + " still has a live token allowance.",
      });
    } else if (candidate.kind === "permit2") {
      const permit = readPermit2(result.data);
      if (permit.amount === 0n || permit.expiration <= now) continue;
      const unlimited = permit.amount === 2n ** 160n - 1n;
      items.push({
        id: "permit2:" + candidate.token + ":" + candidate.spender,
        kind: "permit2",
        account: candidate.token,
        mint: candidate.token,
        symbol: candidate.symbol,
        name: candidate.name,
        spender: candidate.spender,
        allowance: permit.amount.toString(),
        unlimited,
        lamports: 0,
        reclaimSol: 0,
        actionable: true,
        detail:
          label +
          " can still pull this token through Permit2 until the approval is revoked.",
      });
    } else {
      if (readUint(result.data) === 0n) continue;
      items.push({
        id: "operator:" + candidate.token + ":" + candidate.spender,
        kind: "operator",
        account: candidate.token,
        mint: candidate.token,
        symbol: candidate.symbol,
        name: candidate.name,
        spender: candidate.spender,
        lamports: 0,
        reclaimSol: 0,
        actionable: true,
        detail:
          label + " can still move the collection until approval is cleared.",
      });
    }
  }
  if (prepare) return items;
  const missing = [
    ...new Set(
      items
        .filter((item) => !item.symbol && item.mint)
        .map((item) => item.mint as string),
    ),
  ].slice(0, 20);
  for (const mint of missing) {
    let symbol = "";
    let name = "";
    try {
      const info = await ethplorer<{ name?: string; symbol?: string }>(
        "/getTokenInfo/" + mint,
      );
      symbol = info.symbol || "";
      name = info.name || "";
    } catch {
      /* Fall through to the contract's own name and symbol. */
    }
    if (!symbol || !name) {
      try {
        const [rawName, rawSymbol] = await Promise.all([
          ethCall(mint, "0x06fdde03"),
          ethCall(mint, "0x95d89b41"),
        ]);
        name = name || readText(rawName);
        symbol = symbol || readText(rawSymbol);
      } catch {
        /* The token address is still enough to revoke. */
      }
    }
    for (const item of items) {
      if (item.mint !== mint) continue;
      item.symbol = symbol || item.symbol;
      item.name = name || item.name;
    }
  }
  for (const item of items) {
    if (!item.actionable) continue;
    const call = ethereumRevokeCall(item);
    const simulated = await simulateEthereumCall(owner, call.to, call.data);
    if (simulated.ok) continue;
    item.actionable = false;
    item.detail =
      (item.name || item.symbol || "This contract") +
      " · " +
      simulated.reason +
      ".";
    warnings.push(
      (item.symbol || item.name || "One collection") +
        " could not pass the simulation check.",
    );
  }
  const uniqueWarnings = [...new Set(warnings)];
  warnings.splice(0, warnings.length, ...uniqueWarnings);
  return items.sort((a, b) => Number(b.unlimited) - Number(a.unlimited));
}
