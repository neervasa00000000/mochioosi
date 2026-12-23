import "server-only";
import { rememberAllowedHost, safeFetch } from "./http";
import {
  ERC20_SPENDERS,
  MULTICALL3,
  NFT_OPERATORS,
  PERMIT2,
  spenderName,
} from "./recover-eth-spenders";
import { decodeAggregate3, encodeAggregate3 } from "./recover-multicall";
import type { RecoverItem } from "./recover-classify";

const APPROVAL =
  "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";
const APPROVAL_FOR_ALL =
  "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31";
const MAX_TOKENS = 80;
const MULTICALL_BATCH = 40;
const LOG_SPAN = 1400;
const LOG_WINDOWS = 18;

type Candidate = {
  token: string;
  spender: string;
  kind: "approval" | "operator" | "permit2";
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

async function ethRpc(method: string, params: unknown[]) {
  const custom = process.env.ETH_RPC_URL?.trim();
  if (custom) rememberAllowedHost(custom);
  const endpoints = (
    method === "eth_getLogs"
      ? [
          custom,
          "https://mainnet.gateway.tenderly.co",
          "https://ethereum.publicnode.com",
        ]
      : [
          custom,
          "https://ethereum.publicnode.com",
          "https://mainnet.gateway.tenderly.co",
        ]
  ).filter((value): value is string => Boolean(value));
  let lastError: unknown;
  for (const url of endpoints) {
    try {
      const response = await safeFetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "mochioosi/0.1",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        timeout: 12_000,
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
  throw lastError instanceof Error
    ? lastError
    : new Error("The Ethereum provider is unavailable.");
}

async function ethCall(to: string, data: string) {
  return (await ethRpc("eth_call", [{ to, data }, "latest"])) as string;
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
  if (!response.ok) throw new Error("The Ethereum indexer could not complete this request.");
  return (await response.json()) as T;
}

async function multicall(calls: { to: string; data: string }[]) {
  const results: { success: boolean; data: string }[] = [];
  for (let index = 0; index < calls.length; index += MULTICALL_BATCH) {
    const batch = calls.slice(index, index + MULTICALL_BATCH);
    try {
      const raw = await ethCall(MULTICALL3, encodeAggregate3(batch));
      const decoded = decodeAggregate3(raw);
      if (decoded.length !== batch.length) throw new Error("Multicall size mismatch.");
      results.push(...decoded);
    } catch {
      for (const call of batch) {
        try {
          results.push({ success: true, data: await ethCall(call.to, call.data) });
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

function readUint(data: string) {
  try {
    return BigInt(data || "0x0");
  } catch {
    return 0n;
  }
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
        "Approval checks used the first " + MAX_TOKENS + " indexed tokens.",
      );
    return tokens;
  } catch {
    warnings.push(
      "Held tokens could not be listed, so only approval history was checked.",
    );
    return [];
  }
}

async function etherscanLogs(
  address: string,
  topic0: string,
  warnings: string[],
) {
  const key = process.env.ETHERSCAN_API_KEY?.trim();
  if (!key) return [] as { address: string; topics: string[] }[];
  rememberAllowedHost("https://api.etherscan.io");
  const logs: { address: string; topics: string[] }[] = [];
  for (let page = 1; page <= 5; page++) {
    const url =
      "https://api.etherscan.io/v2/api?chainid=1&module=logs&action=getLogs" +
      "&fromBlock=0&toBlock=latest&topic0=" +
      topic0 +
      "&topic1=" +
      padAddress(address) +
      "&topic0_1_opr=and&page=" +
      page +
      "&offset=1000&apikey=" +
      encodeURIComponent(key);
    try {
      const response = await safeFetch(url, { timeout: 15_000 });
      if (!response.ok) throw new Error("Etherscan request failed.");
      const payload = (await response.json()) as {
        status?: string;
        message?: string;
        result?: { address: string; topics: string[] }[] | string;
      };
      if (!Array.isArray(payload.result)) {
        if (page === 1)
          warnings.push(
            "Etherscan approval history was unavailable, so mochioosi used on-chain checks instead.",
          );
        break;
      }
      logs.push(...payload.result);
      if (payload.result.length < 1000) break;
    } catch {
      warnings.push(
        "Etherscan approval history could not be read. The list may be incomplete.",
      );
      break;
    }
  }
  return logs;
}

async function recentLogs(address: string, warnings: string[]) {
  const latestHex = (await ethRpc("eth_blockNumber", [])) as string;
  const latest = Number.parseInt(latestHex, 16);
  const ownerTopic = padAddress(address);
  const logs: { address: string; topics: string[]; kind: "approval" | "operator" }[] =
    [];
  for (let index = 0; index < LOG_WINDOWS; index++) {
    const toBlock = latest - index * LOG_SPAN;
    const fromBlock = Math.max(0, toBlock - LOG_SPAN + 1);
    if (toBlock < 0) break;
    try {
      const [erc20, operators] = await Promise.all([
        ethRpc("eth_getLogs", [
          {
            fromBlock: "0x" + fromBlock.toString(16),
            toBlock: "0x" + toBlock.toString(16),
            topics: [APPROVAL, ownerTopic],
          },
        ]) as Promise<{ address: string; topics: string[] }[]>,
        ethRpc("eth_getLogs", [
          {
            fromBlock: "0x" + fromBlock.toString(16),
            toBlock: "0x" + toBlock.toString(16),
            topics: [APPROVAL_FOR_ALL, ownerTopic],
          },
        ]) as Promise<{ address: string; topics: string[] }[]>,
      ]);
      for (const log of erc20 ?? []) logs.push({ ...log, kind: "approval" });
      for (const log of operators ?? [])
        logs.push({ ...log, kind: "operator" });
    } catch {
      warnings.push(
        "Some recent Ethereum approval history could not be read. The list may be incomplete.",
      );
      break;
    }
  }
  return logs;
}

function addCandidate(
  map: Map<string, Candidate>,
  candidate: Candidate,
) {
  map.set(
    candidate.kind + ":" + candidate.token + ":" + candidate.spender,
    candidate,
  );
}

export async function ethereumApprovals(address: string, warnings: string[]) {
  const owner = address.toLowerCase();
  const tokens = await heldTokens(owner, warnings);
  const tokenMeta = new Map(tokens.map((token) => [token.mint, token]));
  const candidates = new Map<string, Candidate>();

  for (const token of tokens) {
    if (token.decimals === 0) {
      for (const operator of NFT_OPERATORS) {
        addCandidate(candidates, {
          token: token.mint,
          spender: operator.address,
          kind: "operator",
          symbol: token.symbol,
          name: token.name,
        });
      }
    } else {
      for (const spender of ERC20_SPENDERS) {
        addCandidate(candidates, {
          token: token.mint,
          spender: spender.address,
          kind: "approval",
          symbol: token.symbol,
          name: token.name,
        });
        if (spender.address !== PERMIT2) {
          addCandidate(candidates, {
            token: token.mint,
            spender: spender.address,
            kind: "permit2",
            symbol: token.symbol,
            name: token.name,
          });
        }
      }
    }
  }

  const history = [
    ...(await recentLogs(owner, warnings)),
    ...(await etherscanLogs(owner, APPROVAL, warnings)).map((log) => ({
      ...log,
      kind: "approval" as const,
    })),
    ...(await etherscanLogs(owner, APPROVAL_FOR_ALL, warnings)).map((log) => ({
      ...log,
      kind: "operator" as const,
    })),
  ];
  for (const log of history) {
    const spender = "0x" + (log.topics[2] || "").slice(26);
    const token = log.address?.toLowerCase();
    if (!token || !/^0x[0-9a-f]{40}$/.test(spender)) continue;
    const meta = tokenMeta.get(token);
    addCandidate(candidates, {
      token,
      spender,
      kind: log.kind,
      symbol: meta?.symbol,
      name: meta?.name,
    });
  }

  if (!process.env.ETHERSCAN_API_KEY?.trim()) {
    warnings.push(
      "Approvals are confirmed on-chain. Some older permissions to uncommon spenders may be missing from this pass.",
    );
  }

  const list = [...candidates.values()];
  const calls = list.map((candidate) => {
    if (candidate.kind === "operator")
      return operatorCall(candidate.token, owner, candidate.spender);
    if (candidate.kind === "permit2")
      return permit2Call(owner, candidate.token, candidate.spender);
    return allowanceCall(candidate.token, owner, candidate.spender);
  });
  const results = await multicall(calls);
  const now = Math.floor(Date.now() / 1000);
  const items: RecoverItem[] = [];
  for (let index = 0; index < list.length; index++) {
    const candidate = list[index];
    const result = results[index];
    if (!result?.success) {
      warnings.push("One approval could not be re-checked and was left out.");
      continue;
    }
    const label = spenderName(candidate.spender);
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
          ? (label || "This spender") +
            " still has an unlimited token allowance."
          : (label || "This spender") + " still has a live token allowance.",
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
          (label || "This spender") +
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
          (label || "This operator") +
          " can still move the collection until approval is cleared.",
      });
    }
  }
  const missing = [
    ...new Set(
      items.filter((item) => !item.symbol && item.mint).map((item) => item.mint as string),
    ),
  ].slice(0, 20);
  for (const mint of missing) {
    try {
      const info = await ethplorer<{ name?: string; symbol?: string }>(
        "/getTokenInfo/" + mint,
      );
      for (const item of items) {
        if (item.mint !== mint) continue;
        item.symbol = info.symbol || item.symbol;
        item.name = info.name || item.name;
      }
    } catch {
      /* The shortened token address is still enough to revoke. */
    }
  }
  const uniqueWarnings = [...new Set(warnings)];
  warnings.splice(0, warnings.length, ...uniqueWarnings);
  return items.sort((a, b) => Number(b.unlimited) - Number(a.unlimited));
}
