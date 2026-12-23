import "server-only";
import { CHAINS } from "./chains";
import { rememberAllowedHost, safeFetch } from "./http";
import { nativePrices, tokenPrices } from "./prices";
import { buildNetwork } from "./intelligence";
import { cached, saveScan } from "./storage";
import { withRpcBudget } from "./budget";
import { ProviderError } from "./rpc";
import type { Activity, Asset, HistoryPage, Scan, Transfer } from "./types";

const PAGE_SIZE = 20;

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

type EthTx = {
  timestamp: number;
  from: string;
  to: string;
  hash: string;
  value: number;
  success?: boolean;
};

type TokenOp = {
  timestamp: number;
  transactionHash: string;
  from: string;
  to: string;
  value: string;
  type?: string;
  tokenInfo?: {
    address?: string;
    symbol?: string;
    decimals?: string | number;
  };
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
        lastError = new ProviderError("The Ethereum RPC provider is unavailable.");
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
  for (let attempt = 0; attempt < 4; attempt++) {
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
      if (attempt < 3) await pause(500 * 2 ** attempt);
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

export async function ethereumHistory(
  address: string,
  before?: string,
): Promise<HistoryPage> {
  return cached("eth-history:" + address + ":" + (before ?? "latest"), 45, () =>
    withRpcBudget(async () => {
      const stamp = before ? "&timestamp=" + encodeURIComponent(before) : "";
      const [txs, history] = await Promise.all([
        ethplorer<EthTx[]>(
          "/getAddressTransactions/" +
            address +
            "?limit=" +
            PAGE_SIZE +
            stamp,
        ),
        ethplorer<{ operations?: TokenOp[] }>(
          "/getAddressHistory/" +
            address +
            "?limit=" +
            PAGE_SIZE +
            "&type=transfer" +
            stamp,
        ).catch(() => ({ operations: [] as TokenOp[] })),
      ]);
      const byHash = new Map<string, Activity>();
      for (const tx of txs) {
        const from = tx.from?.toLowerCase() ?? "";
        const to = tx.to?.toLowerCase() ?? "";
        const transfers: Transfer[] = [];
        if (from && to && tx.value > 0) {
          transfers.push({
            source: from,
            destination: to,
            mint: "ETH",
            amount: tx.value,
            symbol: "ETH",
          });
        }
        const failed = tx.success === false;
        byHash.set(tx.hash, {
          signature: tx.hash,
          timestamp: tx.timestamp ?? null,
          slot: 0,
          status: failed ? "failed" : "success",
          kind:
            transfers.some(
              (transfer) =>
                transfer.source === address || transfer.destination === address,
            )
              ? "transfer"
              : "activity",
          description: failed
            ? "Transaction failed"
            : transfers.length
              ? "ETH transfer"
              : "Contract interaction",
          signers: from ? [from] : [],
          transfers: failed ? [] : transfers,
          programs: to ? [to] : [],
        });
      }
      for (const op of history.operations ?? []) {
        const hash = op.transactionHash;
        const activity = byHash.get(hash) ?? {
          signature: hash,
          timestamp: op.timestamp ?? null,
          slot: 0,
          status: "success" as const,
          kind: "transfer" as const,
          description: "Token transfer",
          signers: [],
          transfers: [],
          programs: [],
        };
        const decimals = Number(op.tokenInfo?.decimals ?? 18);
        const parsed = parseAmount(
          op.value,
          Number.isFinite(decimals) ? decimals : 18,
        );
        const mint = op.tokenInfo?.address?.toLowerCase() ?? "";
        const from = op.from?.toLowerCase();
        const to = op.to?.toLowerCase();
        if (from && to && mint && parsed.amount > 0) {
          activity.transfers.push({
            source: from,
            destination: to,
            mint,
            amount: parsed.amount,
            symbol: op.tokenInfo?.symbol || mint.slice(0, 6),
          });
          if (activity.status === "success") {
            activity.kind = "transfer";
            if (activity.description === "Contract interaction")
              activity.description = "Token transfer";
          }
        }
        byHash.set(hash, activity);
      }
      const activities = [...byHash.values()]
        .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
        .slice(0, PAGE_SIZE);
      const oldest = activities.at(-1)?.timestamp;
      return {
        address,
        chain: "ethereum",
        activities,
        nextCursor:
          activities.length >= PAGE_SIZE && oldest ? String(oldest) : null,
        oldestReached: activities.length < PAGE_SIZE,
        warnings: [],
      };
    }),
  );
}

export async function scanEthereum(address: string): Promise<Scan> {
  return cached("scan:ethereum:" + address, 45, () =>
    withRpcBudget(async () => {
      const warnings: string[] = [];
      const [info, history, quotes, wei] = await Promise.all([
        ethplorer<EthplorerInfo>("/getAddressInfo/" + address),
        ethereumHistory(address),
        nativePrices(),
        ethBalance(address).catch(() => null),
      ]);
      const raw =
        wei !== null
          ? wei.toString()
          : (info.ETH?.rawBalance ?? "0");
      if (wei === null)
        warnings.push(
          "ETH balance came from the indexer because the RPC balance read failed.",
        );
      const native = parseAmount(raw, 18);
      const price =
        quotes.ethereum ??
        (typeof info.ETH?.price?.rate === "number" ? info.ETH.price.rate : null);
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
      for (const row of info.tokens ?? []) {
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
        const tokenPrice =
          row.tokenInfo?.price && typeof row.tokenInfo.price.rate === "number"
            ? row.tokenInfo.price.rate
            : null;
        assets.push({
          mint,
          symbol: row.tokenInfo?.symbol || mint.slice(0, 6),
          name: row.tokenInfo?.name || "Token " + mint.slice(0, 6),
          balance: parsed.amount,
          rawBalance: parsed.raw,
          decimals: Number.isFinite(decimals) ? decimals : 18,
          price: tokenPrice,
          value: tokenPrice === null ? null : parsed.amount * tokenPrice,
          kind: parsed.amount === 1 && decimals === 0 ? "nft" : "token",
        });
      }
      if ((info.tokens?.length ?? 0) >= 100)
        warnings.push("Token balances are limited to the first 100 indexed assets.");
      const missing = assets
        .filter((asset) => asset.kind === "token" && asset.price === null)
        .map((asset) => asset.mint);
      if (missing.length) {
        const quotesByMint = await tokenPrices("ethereum", missing);
        for (const asset of assets) {
          const quote = quotesByMint.get(asset.mint);
          if (!quote) continue;
          asset.price = quote.price;
          asset.value = asset.balance * quote.price;
          asset.name = quote.name;
          asset.symbol = quote.symbol;
        }
      }
      if (assets.some((asset) => asset.kind !== "nft" && asset.price === null))
        warnings.push(
          "Some assets have no market quote. The displayed value totals quoted balances only.",
        );
      warnings.push(...history.warnings);
      const classifications: Record<string, "service" | "wallet" | "unverified"> =
        {};
      const isContract =
        Boolean(info.contractInfo) &&
        typeof info.contractInfo === "object" &&
        Object.keys(info.contractInfo as object).length > 0;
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
          ? "Dedicated Ethereum RPC + Ethplorer"
          : "Public Ethereum RPC + Ethplorer",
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
            "Up to 20 recent ETH transactions and token transfers per page.",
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
