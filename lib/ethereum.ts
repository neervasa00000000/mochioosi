import "server-only";
import { liquidValue } from "./valuation";
import { CHAINS } from "./chains";
import { rememberAllowedHost, safeFetch } from "./http";
import { nativePrices, tokenPrices } from "./prices";
import { buildNetwork } from "./intelligence";
import { cached, saveScan, scanResult } from "./storage";
import { withRpcBudget } from "./budget";
import { ProviderError } from "./rpc";
import type { Activity, Asset, HistoryPage, Scan } from "./types";

import {
  feeds,
  blockPage,
  decodePositions,
  positionsAtHead,
  historyBatch,
  indexedActivity,
  combineActivity,
  type IndexedRow,
  type Feed,
  type Position,
} from "./history";

type EthplorerInfo = {
  ETH?: { balance?: number; rawBalance?: string; price?: { rate?: number } };
  contractInfo?: unknown;
  tokens?: {
    balance?: number | string;
    rawBalance?: string;
    tokenInfo?: {
      address?: string;
      name?: string;
      symbol?: string;
      decimals?: string | number;
      price?: { rate?: number } | false;
    };
  }[];
};

function rpcUrl() {
  const custom = process.env.ETH_RPC_URL?.trim();
  if (custom) {
    rememberAllowedHost(custom);
    return custom;
  }
  return "https://ethereum.publicnode.com";
}

function explorerKey() {
  return process.env.ETHPLORER_API_KEY?.trim() || "freekey";
}

async function pause(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function ethBalance(address: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await safeFetch(rpcUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_getBalance",
          params: [address, "latest"],
        }),
        timeout: 10_000,
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new ProviderError(
          "The Ethereum RPC provider is unavailable.",
        );
        await pause(400 * 2 ** attempt);
        continue;
      }
      if (!response.ok)
        throw new ProviderError("The Ethereum RPC provider is unavailable.");
      const payload = await response.json();
      if (payload.error || typeof payload.result !== "string")
        throw new ProviderError(
          "The Ethereum RPC provider could not read the balance.",
        );
      return BigInt(payload.result);
    } catch (error) {
      lastError = error;
      if (attempt < 2) await pause(400 * 2 ** attempt);
    }
  }
  throw lastError instanceof ProviderError
    ? lastError
    : new ProviderError("The Ethereum RPC provider is unavailable.");
}

async function ethplorer<T>(path: string): Promise<T> {
  const join = path.includes("?") ? "&" : "?";
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await safeFetch(
        "https://api.ethplorer.io" +
          path +
          join +
          "apiKey=" +
          encodeURIComponent(explorerKey()),
        { timeout: 12_000 },
      );
      if (response.status === 429 || response.status >= 500) {
        lastError = new ProviderError(
          "The Ethereum indexer could not complete this request.",
        );
        await pause(500 * 2 ** attempt);
        continue;
      }
      if (!response.ok)
        throw new ProviderError(
          "The Ethereum indexer could not complete this request.",
        );
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      if (attempt < 1) await pause(500 * 2 ** attempt);
    }
  }
  throw lastError instanceof ProviderError
    ? lastError
    : new ProviderError(
        "The Ethereum indexer could not complete this request.",
      );
}

function parseAmount(raw: string | undefined, decimals: number) {
  if (!raw) return { amount: 0, raw: "0" };
  const value = BigInt(raw);
  const base = 10n ** BigInt(Math.max(0, decimals));
  const whole = value / base;
  const fraction = value % base;
  const amount = Number(whole) + Number(fraction) / Number(base);
  return { amount, raw: value.toString() };
}

async function ethereumHead() {
  const response = await safeFetch(rpcUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
    timeout: 10000,
  });
  if (!response.ok) throw new ProviderError("Could not verify the latest Ethereum block.");
  const data = await response.json();
  if (data.error || typeof data.result !== "string" || !/^0x[0-9a-f]+$/i.test(data.result))
    throw new ProviderError("Could not verify the latest Ethereum block.");
  return Number(BigInt(data.result));
}

async function feedPage(address: string, feed: Feed, pos: Position) {
  const [end, page] = pos;
  const query = new URLSearchParams({
    module: "account",
    action: feed,
    address,
    startblock: "0",
    endblock: String(end),
    page: String(page),
    offset: String(historyBatch),
    sort: "desc",
  });
  const key = process.env.ETHERSCAN_API_KEY?.trim();
  const urls = [
    "https://api.routescan.io/v2/network/mainnet/evm/1/etherscan/api?" + query,
  ];
  if (key)
    urls.push(
      "https://api.etherscan.io/v2/api?chainid=1&" +
        query +
        "&apikey=" +
        encodeURIComponent(key),
    );
  for (const url of urls) {
    try {
      const res = await safeFetch(url, { timeout: 11000 });
      if (!res.ok) continue;
      const data = await res.json();
      if (
        !Array.isArray(data.result) ||
        !(
          data.status === "1" ||
          (data.result.length === 0 &&
            /no transactions found/i.test(data.message))
        )
      )
        continue;
      return blockPage(data.result as IndexedRow[], pos);
    } catch {
      continue;
    }
  }
  throw new ProviderError(
    "Ethereum history is temporarily unavailable. Resume to retry the same page.",
  );
}

export async function ethereumHistory(
  address: string,
  before?: string,
  fresh = false,
): Promise<HistoryPage> {
  return scanResult(
    fresh,
    "eth-history-v3:" + address + ":" + (before ?? "latest"),
    45,
    () =>
      withRpcBudget(async () => {
        const positions = !before || /^\d+$/.test(before)
          ? positionsAtHead(before, await ethereumHead())
          : decodePositions(before);
        const results = await Promise.allSettled(
          feeds.map((feed, i) =>
            positions[i] ? feedPage(address, feed, positions[i]!) : null,
          ),
        );
        const rows: Activity[] = [];
        let progress = false;
        const failed: string[] = [];
        for (const [i, result] of results.entries()) {
          if (result.status === "rejected") {
            failed.push(feeds[i]);
            continue;
          }
          if (!result.value) continue;
          progress = true;
          positions[i] = result.value.next;
          for (const row of result.value.rows)
            rows.push(indexedActivity(row, feeds[i]));
        }
        if (!progress)
          throw new ProviderError(
            "Ethereum history is temporarily unavailable. Resume to retry the same page.",
          );
        const nextCursor = positions.some(Boolean)
          ? Buffer.from(JSON.stringify(positions)).toString("base64url")
          : null;
        return {
          address,
          chain: "ethereum" as const,
          activities: combineActivity([], rows, true),
          nextCursor,
          oldestReached: !nextCursor,
          warnings: failed.length
            ? ["Ethereum feeds awaiting retry: " + failed.join(", ") + "."]
            : [],
        };
      }),
  );
}

export async function scanEthereum(address: string, fresh = false): Promise<Scan> {
  return scanResult(fresh, "scan:ethereum-v4:" + address, 45, () =>
    withRpcBudget(async () => {
      const warnings: string[] = [];
      const [info, history, quotes, wei] = await Promise.all([
        ethplorer<EthplorerInfo>("/getAddressInfo/" + address).catch(
          () => null,
        ),
        ethereumHistory(address, undefined, fresh).catch((): HistoryPage => ({
          address,
          chain: "ethereum",
          activities: [],
          nextCursor: null,
          oldestReached: false,
          warnings: ["Ethereum feeds awaiting retry: first page."],
        })),
        nativePrices(),
        ethBalance(address).catch(() => null),
      ]);
      if (!info?.ETH && wei === null) warnings.push("ETH balance unavailable.");
      if (!info?.ETH) warnings.push("Token balances could not be loaded.");
      const raw =
        wei !== null ? wei.toString() : (info?.ETH?.rawBalance ?? "0");
      if (wei === null && info?.ETH)
        warnings.push(
          "ETH balance came from the indexer because the RPC balance read failed.",
        );
      const native = parseAmount(raw, 18);
      const price =
        quotes.ethereum ??
        (typeof info?.ETH?.price?.rate === "number"
          ? info?.ETH.price.rate
          : null);
      const assets: Asset[] = [
        {
          mint: "ETH",
          symbol: "ETH",
          name: "Ether",
          balance: native.amount,
          rawBalance: native.raw,
          decimals: 18,
          price,
          value: price === null ? null : native.amount * price,
          kind: "native",
        },
      ];
      if (wei === null && !info?.ETH) assets.length = 0;
      for (const row of info?.tokens ?? []) {
        const mint = row.tokenInfo?.address?.toLowerCase();
        if (!mint) continue;
        const decimals = Number(row.tokenInfo?.decimals ?? 18);
        const rawBalance = String(row.rawBalance ?? "");
        const parsed = /^\d+$/.test(rawBalance)
          ? parseAmount(rawBalance, Number.isFinite(decimals) ? decimals : 18)
          : {
              amount: Number(row.balance ?? 0),
              raw: rawBalance || String(row.balance ?? 0),
            };
        if (!(parsed.amount > 0)) continue;
        const tokenPrice = null;
        assets.push({
          mint,
          symbol: row.tokenInfo?.symbol || mint.slice(0, 6),
          name: row.tokenInfo?.name || "Token " + mint.slice(0, 6),
          balance: parsed.amount,
          rawBalance: parsed.raw,
          decimals: Number.isFinite(decimals) ? decimals : 18,
          price: tokenPrice,
          value: tokenPrice === null ? null : parsed.amount * tokenPrice,
          kind: "token",
        });
      }
      if ((info?.tokens?.length ?? 0) >= 100)
        warnings.push(
          "Token balances are limited to the first 100 indexed assets.",
        );
      const missing = assets
        .filter((asset) => asset.kind === "token" && asset.price === null)
        .map((asset) => asset.mint);
      if (missing.length) {
        const quotesByMint = await tokenPrices("ethereum", missing);
        for (const asset of assets) {
          const quote = quotesByMint.get(asset.mint);
          if (!quote) continue;
          asset.priceConfidence = "market";
          asset.liquidityUsd = quote.liquidityUsd;
          asset.quoteCheckedAt = quote.checkedAt;
          asset.price = quote.price;
          asset.value = liquidValue(asset.balance, quote.price, quote.liquidityUsd);
          if (asset.value === null) asset.exclusion = "liquidity";
          asset.name = quote.name;
          asset.symbol = quote.symbol;
        }
      }
      if (["0x0000000000000000000000000000000000000000", "0x000000000000000000000000000000000000dead"].includes(address.toLowerCase())) {
        warnings.push("Known burn address. Holdings are not available to spend; portfolio values are excluded.");
        for (const asset of assets) { asset.value = null; asset.exclusion = "burn"; }
      }
      if (assets.some((asset) => asset.kind !== "nft" && asset.price === null))
        warnings.push(
          "Some assets have no market quote. The displayed value totals quoted balances only.",
        );
      warnings.push(...history.warnings);
      const classifications: Record<
        string,
        "service" | "wallet" | "unverified"
      > = {};
      const isContract =
        Boolean(info?.contractInfo) &&
        typeof info?.contractInfo === "object" &&
        Object.keys(info?.contractInfo as object).length > 0;
      if (isContract) classifications[address] = "service";
      const network = buildNetwork(
        address,
        history.activities,
        classifications,
        false,
        CHAINS.ethereum.nativeMint,
        CHAINS.ethereum.dust,
      );
      if (isContract) {
        network.nodes[0].label = "Starting contract";
        warnings.push(
          "The starting address is a contract. It may be a token, pool, or service rather than a wallet.",
        );
      }
      if (network.dustExcluded)
        warnings.push(
          network.dustExcluded +
            " native transfers below 0.00001 ETH excluded from discovery as possible dust.",
        );
      const scan: Scan = {
        address,
        chain: "ethereum",
        nativeSymbol: "ETH",
        mode: "live",
        scannedAt: new Date().toISOString(),
        provider: process.env.ETH_RPC_URL
          ? "Dedicated Ethereum RPC + Ethplorer + Routescan"
          : "Public Ethereum RPC + Ethplorer + Routescan",
        assets: assets.sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
        activities: history.activities,
        nodes: network.nodes,
        edges: network.edges,
        nextCursor: history.nextCursor,
        oldestReached: history.oldestReached,
        warnings,
        completeness: {
          assets:
            "Current ETH from RPC when available, plus indexed ERC-20 balances.",
          history:
            "ETH, internal calls, tokens and NFTs load separately. Earlier transfers can appear anywhere in the list as each search catches up.",
          network:
            "Up to 16 counterparties from native and token transfers. Expansion inspects another address’s recent activity.",
          classifications:
            "Contract addresses are flagged as services. Exchange deposit wallets can remain unlabelled.",
        },
      };
      try {
        await saveScan(scan);
      } catch {
        scan.warnings.push(
          "The scan loaded, but its optional database snapshot could not be saved.",
        );
      }
      return scan;
    }),
  );
}
