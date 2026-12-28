import "server-only";
import { PublicKey } from "@solana/web3.js";
import { accountKind } from "./account-kind";
import { WRAPPED_SOL } from "./asset-id";
import { liquidValue } from "./valuation";
import { budgetAborted, waitForRetry } from "./budget";
import {
  rpc,
  providerName,
  withRpcBudget,
  mapPool,
  ProviderError,
  dedicatedSolana,
} from "./rpc";
import { cached, saveScan, scanResult } from "./storage";
import {
  buildNetwork,
  parseTransaction,
  SOL,
  SYSTEM,
  type ParsedTransaction,
} from "./intelligence";
import { CHAINS } from "./chains";
import { detectChain, normalizeAddress } from "./address";
import { scanBitcoin, bitcoinHistory } from "./bitcoin";
import { scanEthereum, ethereumHistory } from "./ethereum";
import { nativePrices, tokenPrices } from "./prices";
import type { Asset, HistoryPage, Scan } from "./types";

const PAGE_SIZE = 20;
type SignatureRow = {
  signature: string;
  blockTime: number | null;
  slot: number;
  err: unknown;
};
type TokenAccount = {
  pubkey: string;
  account: {
    data: {
      parsed: {
        info: {
          mint: string;
          tokenAmount: {
            uiAmountString: string;
            amount: string;
            decimals: number;
          };
        };
      };
    };
  };
};
type DasAsset = {
  id: string;
  interface: string;
  content?: {
    metadata?: { name?: string; symbol?: string };
    links?: { image?: string };
  };
  token_info?: { balance?: number; decimals?: number };
};

function isNft(type?: string) {
  return ["V1_NFT", "V2_NFT", "ProgrammableNFT", "MplCoreAsset"].includes(
    type ?? "",
  );
}

function safeImage(value?: string) {
  return value?.startsWith("https://") ? value : undefined;
}

async function assetsFor(address: string, warnings: string[]) {
  const [native, quotes, spl, token2022, dasResult] = await Promise.all([
    rpc<{ value: number }>("getBalance", [
      address,
      { commitment: "confirmed" },
    ]),
    nativePrices(),
    rpc<{ value: TokenAccount[] }>("getTokenAccountsByOwner", [
      address,
      { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
      { encoding: "jsonParsed", commitment: "confirmed" },
    ]).catch(() => {
      warnings.push(
        "Balances for SPL Token accounts could not be loaded. The portfolio is incomplete.",
      );
      return { value: [] as TokenAccount[] };
    }),
    rpc<{ value: TokenAccount[] }>("getTokenAccountsByOwner", [
      address,
      { programId: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" },
      { encoding: "jsonParsed", commitment: "confirmed" },
    ]).catch(() => {
      warnings.push(
        "Balances for Token-2022 accounts could not be loaded. The portfolio is incomplete.",
      );
      return { value: [] as TokenAccount[] };
    }),
    process.env.HELIUS_API_KEY
      ? (async () => {
          const items: DasAsset[] = [];
          try {
            for (let page = 1; page <= 2; page++) {
              const data = await rpc<{ items: DasAsset[]; total: number }>(
                "getAssetsByOwner",
                [
                  {
                    ownerAddress: address,
                    page,
                    limit: 1000,
                    options: { showFungible: true },
                  },
                ],
              );
              items.push(...data.items);
              if (page * 1000 >= data.total || data.items.length < 1000) break;
              if (page === 2)
                warnings.push(
                  "Asset metadata is limited to the first 2,000 DAS results.",
                );
            }
          } catch {
            warnings.push(
              "Helius asset metadata was unavailable. Token balances are still checked through native RPC.",
            );
          }
          return items;
        })()
      : Promise.resolve([] as DasAsset[]),
  ]);
  if (!process.env.HELIUS_API_KEY) {
    warnings.push(
      "This provider does not include NFT names, images or compressed NFTs.",
    );
  }
  const solPrice = quotes.solana;
  const result: Asset[] = [
    {
      mint: SOL,
      symbol: "SOL",
      name: "Solana",
      balance: native.value / 1e9,
      rawBalance: String(native.value),
      decimals: 9,
      price: solPrice,
      value: solPrice === null ? null : (native.value / 1e9) * solPrice,
      kind: "native",
    },
  ];
  const tokenAccounts = [...spl.value, ...token2022.value];
  for (const account of tokenAccounts) {
    const { mint, tokenAmount } = account.account.data.parsed.info;
    const amount = Number(tokenAmount.uiAmountString);
    if (!(amount > 0)) continue;
    const existing = result.find((asset) => asset.mint === mint && asset.kind !== "native");
    if (existing) {
      existing.rawBalance = (
        BigInt(existing.rawBalance) + BigInt(tokenAmount.amount)
      ).toString();
      existing.balance += amount;
      continue;
    }
    const metadata = dasResult.find((item) => item.id === mint);
    result.push({
      mint,
      symbol: mint === WRAPPED_SOL ? "WSOL" : metadata?.content?.metadata?.symbol || mint.slice(0, 5),
      name: mint === WRAPPED_SOL ? "Wrapped SOL" : metadata?.content?.metadata?.name || "Token " + mint.slice(0, 5),
      balance: amount,
      rawBalance: tokenAmount.amount,
      decimals: tokenAmount.decimals,
      price: null,
      value: null,
      image: safeImage(metadata?.content?.links?.image),
      kind: isNft(metadata?.interface) ? "nft" : "token",
    });
  }
  for (const item of dasResult) {
    if (
      isNft(item.interface) &&
      !result.some((asset) => asset.mint === item.id)
    ) {
      result.push({
        mint: item.id,
        symbol: "NFT",
        name: item.content?.metadata?.name || "Unnamed collectible",
        balance: 1,
        rawBalance: "1",
        decimals: 0,
        price: null,
        value: null,
        kind: "nft",
        image: safeImage(item.content?.links?.image),
      });
    }
  }
  const priceMap = await tokenPrices(
    "solana",
    result.filter((asset) => asset.kind !== "nft").map((asset) => asset.kind === "native" ? WRAPPED_SOL : asset.mint),
  );
  for (const asset of result) {
    if (asset.kind === "nft" || asset.kind === "native") continue;
    const quote = priceMap.get(asset.mint);
    if (!quote) continue;
    asset.priceConfidence = "market";
    asset.liquidityUsd = quote.liquidityUsd;
    asset.quoteCheckedAt = quote.checkedAt;
    asset.price = quote.price;
    asset.value = liquidValue(asset.balance, quote.price, quote.liquidityUsd);
          if (asset.value === null) asset.exclusion = "liquidity";
    if (asset.mint !== WRAPPED_SOL) {
      asset.name = quote.name;
      asset.symbol = quote.symbol;
    }
  }
  if (result.some((asset) => asset.kind !== "nft" && asset.price === null)) {
    warnings.push(
      "Some assets have no market quote. The displayed value totals quoted balances only.",
    );
  }
  return {
    assets: result.sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
    tokenAccounts: tokenAccounts.map((account) => account.pubkey),
  };
}

async function signaturesFor(
  address: string,
  before?: string,
  limit = PAGE_SIZE,
) {
  const read = () =>
    rpc<SignatureRow[]>("getSignaturesForAddress", [
      address,
      { limit, before, commitment: "confirmed" },
    ]);
  try {
    return await read();
  } catch (error) {
    if (!(await waitForRetry(1000))) throw error;
    return read();
  }
}

async function loadTransaction(signature: string) {
  let version = 1;
  for (;;) {
    try {
      return await rpc<ParsedTransaction | null>("getTransaction", [
        signature,
        {
          encoding: "jsonParsed",
          maxSupportedTransactionVersion: version,
          commitment: "confirmed",
        },
      ]);
    } catch (error) {
      if (
        error instanceof ProviderError &&
        error.code === -32015 &&
        version < 4
      ) {
        version += 1;
        continue;
      }
      throw error;
    }
  }
}

export async function solanaTokenAccounts(address: string) {
  return cached("token-accounts:" + address, 45, () =>
    withRpcBudget(async () => {
      const [spl, token2022] = await Promise.all([
        rpc<{ value: TokenAccount[] }>("getTokenAccountsByOwner", [
          address,
          { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
          { encoding: "jsonParsed", commitment: "confirmed" },
        ]).catch(() => ({ value: [] as TokenAccount[] })),
        rpc<{ value: TokenAccount[] }>("getTokenAccountsByOwner", [
          address,
          { programId: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" },
          { encoding: "jsonParsed", commitment: "confirmed" },
        ]).catch(() => ({ value: [] as TokenAccount[] })),
      ]);
      return [
        ...new Set(
          [...spl.value, ...token2022.value].map((account) => account.pubkey),
        ),
      ];
    }),
  );
}

export async function historyFor(
  address: string,
  before?: string,
  account?: string,
  fresh = false,
): Promise<HistoryPage> {
  const chain = detectChain(address);
  const normalized = chain ? normalizeAddress(address, chain) : address;
  if (chain === "bitcoin") return bitcoinHistory(normalized, before, fresh);
  if (chain === "ethereum") return ethereumHistory(normalized, before, fresh);
  return solanaHistory(normalized, before, account, fresh);
}

async function solanaHistory(
  address: string,
  before?: string,
  account = address,
  fresh = false,
): Promise<HistoryPage> {
  return scanResult(
    fresh,
    "history-v3:" + address + ":" + (before ?? "latest") + ":" + account,
    45,
    () =>
      withRpcBudget(async () => {
        const rows = await signaturesFor(account, before);
        if (!Array.isArray(rows) || rows.some((row) => !row.signature))
          throw new ProviderError("Solana returned an invalid signature page.");
        const inspected = rows;
        let unavailable = 0;
        const activities = await mapPool(
          inspected,
          dedicatedSolana() ? 4 : 1,
          async (row) => {
            try {
              let raw = await loadTransaction(row.signature);
              if (!raw?.meta && (await waitForRetry(400))) {
                raw = await loadTransaction(row.signature);
              }
              const activity = parseTransaction(row.signature, raw, address);
              if (activity.status === "unavailable") unavailable++;
              return {
                ...activity,
                timestamp: activity.timestamp ?? row.blockTime,
                slot: activity.slot || row.slot,
              };
            } catch (error) {
              try {
                if (!(await waitForRetry(900))) throw error;
                const raw = await loadTransaction(row.signature);
                const activity = parseTransaction(row.signature, raw, address);
                if (activity.status === "unavailable") unavailable++;
                return {
                  ...activity,
                  timestamp: activity.timestamp ?? row.blockTime,
                  slot: activity.slot || row.slot,
                };
              } catch {
                unavailable++;
                return {
                  ...parseTransaction(row.signature, null, address),
                  timestamp: row.blockTime,
                  slot: row.slot,
                };
              }
            }
          },
        );
        // Keep signatures that outlasted the request budget for the next request.
        if (budgetAborted()) {
          while (activities.at(-1)?.status === "unavailable") {
            rows.pop();
            activities.pop();
            unavailable--;
          }
          if (!activities.length)
            throw new ProviderError(
              "Solana history timed out. Resume to retry this page.",
            );
        }
        return {
          address,
          chain: "solana" as const,
          activities,
          nextCursor: rows.length ? rows.at(-1)!.signature : null,
          oldestReached: rows.length === 0,
          warnings: unavailable
            ? [
                unavailable +
                  " transaction(s) have unavailable details and contribute no relationship evidence.",
              ]
            : [],
        };
      }),
    (page) =>
      page.activities.every((activity) => activity.status !== "unavailable"),
  );
}

async function classify(addresses: string[], warnings: string[]) {
  const classifications: Record<string, "service" | "wallet" | "unverified"> =
    {};
  if (!addresses.length) return classifications;
  try {
    const data = await rpc<{
      value: ({ owner: string; executable: boolean } | null)[];
    }>("getMultipleAccounts", [
      addresses,
      {
        encoding: "base64",
        commitment: "confirmed",
        dataSlice: { offset: 0, length: 0 },
      },
    ]);
    data.value.forEach((account, index) => {
      classifications[addresses[index]] = !account
        ? "unverified"
        : account.executable || account.owner !== SYSTEM
          ? "service"
          : "wallet";
    });
  } catch {
    warnings.push("Counterparty account classifications were unavailable.");
  }
  return classifications;
}

async function solanaAccountKind(address: string) {
  try {
    const result = await rpc<{ value: Parameters<typeof accountKind>[0] }>("getAccountInfo", [address, { encoding: "jsonParsed", commitment: "confirmed" }]);
    const kind = accountKind(result.value);
    return kind === "wallet" && !PublicKey.isOnCurve(new PublicKey(address).toBytes()) ? "unsupported" : kind;
  } catch { return "unknown" as const; }
}

export async function solanaBalancePreview(address: string): Promise<Scan> {
  const [native, kind] = await Promise.all([rpc<{ value: number }>("getBalance", [address, { commitment: "confirmed" }]), solanaAccountKind(address)]);
  return {
    accountKind: kind, address, chain: "solana", nativeSymbol: "SOL", mode: "live", scannedAt: new Date().toISOString(),
    provider: providerName(), assets: [{ mint: SOL, symbol: "SOL", name: "Solana", kind: "native",
      balance: native.value / 1e9, rawBalance: String(native.value), decimals: 9, price: null, value: null }],
    activities: [], nodes: [], edges: [], nextCursor: null, oldestReached: false,
    warnings: ["Loading tokens, prices and transaction history."],
    completeness: { assets: "Native SOL loaded. Token balances and quotes are loading.", history: "Loading", network: "Loading", classifications: "Loading" },
  };
}

const pending = new Map<string, Promise<Scan>>();
export async function scanWallet(address: string, fresh = false): Promise<Scan> {
  const chain = detectChain(address);
  if (!chain) throw new Error("Unsupported address.");
  const normalized = normalizeAddress(address, chain);
  if (chain === "bitcoin") return scanBitcoin(normalized, fresh);
  if (chain === "ethereum") return scanEthereum(normalized, fresh);
  const existing = pending.get(normalized);
  if (existing && !fresh) return existing;
  const promise = scanResult(
    fresh,
    "scan-v3:" + normalized,
    45,
    () =>
      withRpcBudget(async () => {
        const warnings: string[] = [];
        const historyPromise = solanaHistory(normalized, undefined, normalized, fresh).catch((): HistoryPage => ({
            address: normalized,
            chain: "solana",
            activities: [],
            nextCursor: null,
            oldestReached: false,
            warnings: [
              "Transaction history is unavailable. Wallet discovery is incomplete.",
            ],
          }));
        const [assetResult, history, kind] = await Promise.all([assetsFor(normalized, warnings), historyPromise, solanaAccountKind(normalized)]);
        warnings.push(...history.warnings);
        const candidates = buildNetwork(normalized, history.activities);
        const roles = await classify(
          candidates.nodes.map((n) => n.address),
          warnings,
        );
        const network = buildNetwork(
          normalized,
          history.activities,
          roles,
          false,
          CHAINS.solana.nativeMint,
          CHAINS.solana.dust,
        );
        if (roles[normalized] === "service") {
          network.nodes[0].label = "Starting service / program account";
          warnings.push(
            "The starting address is executable or owned by a program. It may be a token account, pool or program rather than a wallet.",
          );
        }
        if (network.dustExcluded)
          warnings.push(
            network.dustExcluded +
              " native transfers below 0.00001 SOL excluded from discovery as possible dust.",
          );
        const scan: Scan = {
          accountKind: kind,
          tokenAccounts: [...new Set(assetResult.tokenAccounts)],
          address: normalized,
          chain: "solana",
          nativeSymbol: "SOL",
          mode: "live",
          scannedAt: new Date().toISOString(),
          provider: providerName(),
          assets: assetResult.assets,
          activities: history.activities,
          nodes: network.nodes,
          edges: network.edges,
          nextCursor: history.nextCursor,
          oldestReached: history.oldestReached,
          warnings,
          completeness: {
            assets: process.env.HELIUS_API_KEY
              ? "Current native/token balances and up to 2,000 DAS assets."
              : "Current SOL, SPL and Token-2022 accounts. Compressed NFTs need Helius.",
            history:
              "Wallet signatures and currently visible token accounts are paged separately. Closed accounts and records missing from the RPC archive may be absent.",
            network:
              "Up to 16 counterparties per scan. Expansion inspects another address’s recent activity.",
            classifications:
              "Executable and non-system-owned accounts are flagged. Exchange deposit wallets and pools can remain unlabelled.",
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
    (scan) =>
      scan.activities.every((activity) => activity.status !== "unavailable"),
  );
  pending.set(normalized, promise);
  try {
    return await promise;
  } finally {
    if (pending.get(normalized) === promise) pending.delete(normalized);
  }
}
