import "server-only";
import { rememberAllowedHost, safeFetch } from "@/lib/http";
import { ProviderError } from "@/lib/rpc";
import { WETH, ZERO } from "./rules";
import type {
  LiveWallet,
  NativeMove,
  NftMove,
  SourceStamp,
  TokenMove,
} from "./types";

const PAGE = 1000;
const MAX_ROWS = 80_000;
const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

type ExplorerRow = Record<string, string>;

function rpcUrl() {
  const custom = process.env.ETH_RPC_URL?.trim();
  if (custom) {
    rememberAllowedHost(custom);
    return custom;
  }
  return "https://ethereum.publicnode.com";
}

function stamp(name: string): SourceStamp {
  return { name, fetchedAt: new Date().toISOString() };
}

function openseaHeaders() {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "mochioosi/0.1",
  };
  const key = process.env.OPENSEA_API_KEY?.trim();
  if (key) headers["x-api-key"] = key;
  return headers;
}

async function pause(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await safeFetch(rpcUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        timeout: 12_000,
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new ProviderError(
          "The Ethereum RPC provider is rate limiting or unavailable.",
        );
        await pause(400 * 2 ** attempt);
        continue;
      }
      if (!response.ok)
        throw new ProviderError("The Ethereum RPC provider is unavailable.");
      const payload = await response.json();
      if (payload.error || payload.result === undefined)
        throw new ProviderError(
          "The Ethereum RPC provider could not complete " + method + ".",
        );
      return payload.result as T;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await pause(400 * 2 ** attempt);
    }
  }
  throw lastError instanceof ProviderError
    ? lastError
    : new ProviderError("The Ethereum RPC provider is unavailable.");
}

async function rpcBatch<T>(
  calls: { method: string; params: unknown[] }[],
): Promise<T[]> {
  if (!calls.length) return [];
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await safeFetch(rpcUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          calls.map((call, index) => ({
            jsonrpc: "2.0",
            id: index + 1,
            method: call.method,
            params: call.params,
          })),
        ),
        timeout: 20_000,
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new ProviderError(
          "The Ethereum RPC provider is rate limiting or unavailable.",
        );
        await pause(400 * 2 ** attempt);
        continue;
      }
      if (!response.ok)
        throw new ProviderError("The Ethereum RPC provider is unavailable.");
      const payload = await response.json();
      const rows = Array.isArray(payload) ? payload : [payload];
      if (rows.length !== calls.length)
        throw new ProviderError(
          "The Ethereum RPC provider returned an incomplete batch.",
        );
      const ordered = [...rows].sort((a, b) => Number(a.id) - Number(b.id));
      return ordered.map((row, index) => {
        if (row.error || row.result === undefined)
          throw new ProviderError(
            "The Ethereum RPC provider could not complete " +
              calls[index].method +
              ".",
          );
        return row.result as T;
      });
    } catch (error) {
      lastError = error;
      if (attempt < 2) await pause(400 * 2 ** attempt);
    }
  }
  throw lastError instanceof ProviderError
    ? lastError
    : new ProviderError("The Ethereum RPC provider is unavailable.");
}

function explorerUrls(query: URLSearchParams) {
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
  return urls;
}

async function explorerPage(query: URLSearchParams) {
  let lastError: unknown;
  for (const url of explorerUrls(query)) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await safeFetch(url, { timeout: 15_000 });
        if (response.status === 429 || response.status >= 500) {
          lastError = new ProviderError(
            "The Ethereum history provider is rate limiting requests.",
          );
          await pause(600 * 2 ** attempt);
          continue;
        }
        if (!response.ok) {
          lastError = new ProviderError(
            "The Ethereum history provider could not complete this request.",
          );
          continue;
        }
        const data = await response.json();
        if (Array.isArray(data.result)) return data.result as ExplorerRow[];
        if (
          data.result === null ||
          /no transactions found/i.test(String(data.message ?? ""))
        )
          return [];
        lastError = new ProviderError(
          typeof data.result === "string"
            ? data.result
            : "The Ethereum history provider returned an unexpected response.",
        );
      } catch (error) {
        lastError = error;
        await pause(400 * 2 ** attempt);
      }
    }
  }
  throw lastError instanceof ProviderError
    ? lastError
    : new ProviderError(
        "Ethereum history is temporarily unavailable. Try again in a moment.",
      );
}

async function allExplorerRows(
  action: string,
  address: string,
  extra: Record<string, string> = {},
) {
  const rows: ExplorerRow[] = [];
  let endblock = 99_999_999;
  let page = 1;
  while (true) {
    const query = new URLSearchParams({
      module: "account",
      action,
      address,
      startblock: "0",
      endblock: String(endblock),
      page: String(page),
      offset: String(PAGE),
      sort: "desc",
      ...extra,
    });
    const batch = await explorerPage(query);
    if (!batch.length) break;
    for (const row of batch) {
      if (!/^0x[0-9a-fA-F]{64}$/.test(row.hash || ""))
        throw new ProviderError(
          "The Ethereum history provider returned an invalid transaction.",
        );
    }
    const last = Number(batch.at(-1)?.blockNumber);
    if (!Number.isSafeInteger(last) || last < 0)
      throw new ProviderError(
        "The Ethereum history provider returned an invalid block number.",
      );
    if (batch.length < PAGE) {
      rows.push(...batch);
      if (last <= 0) break;
      endblock = last - 1;
      page = 1;
      continue;
    }
    const whole = batch.filter((row) => Number(row.blockNumber) > last);
    if (!whole.length) {
      rows.push(...batch);
      page += 1;
    } else {
      rows.push(...whole);
      endblock = last;
      page = 1;
    }
    if (rows.length > MAX_ROWS)
      throw new ProviderError(
        "This wallet has more history than the checker can load completely. No allowlist result is shown for partial data.",
      );
  }
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = [
      row.hash,
      row.contractAddress,
      row.tokenID,
      row.from,
      row.to,
      row.value,
      row.tokenValue,
      row.traceId,
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function ethUsd() {
  const response = await safeFetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
    { timeout: 10_000 },
  );
  if (!response.ok)
    throw new ProviderError(
      "The ETH/USD price could not be fetched. No allowlist result is shown without a live price.",
    );
  const payload = (await response.json()) as { ethereum?: { usd?: number } };
  const price = Number(payload.ethereum?.usd);
  if (!(price > 0) || !Number.isFinite(price))
    throw new ProviderError(
      "The ETH/USD price response was incomplete. No allowlist result is shown.",
    );
  return price;
}

function asAddress(value: string | undefined) {
  const address = String(value || "").toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(address) ? address : "";
}

function asTime(value: string | undefined) {
  const time = Number(value);
  if (!Number.isSafeInteger(time) || time <= 0)
    throw new ProviderError(
      "The Ethereum history provider returned a transaction without a timestamp.",
    );
  return time;
}

async function explorerAsc(
  action: string,
  address: string,
  extra: Record<string, string> = {},
) {
  const query = new URLSearchParams({
    module: "account",
    action,
    address,
    startblock: "0",
    endblock: "99999999",
    page: "1",
    offset: "20",
    sort: "asc",
    ...extra,
  });
  return explorerPage(query);
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += limit) {
    const slice = items.slice(i, i + limit);
    out.push(...(await Promise.all(slice.map(mapper))));
  }
  return out;
}

export async function loadLiveWallet(
  wallet: string,
  otherApplicants: string[] = [],
): Promise<LiveWallet> {
  const fetchedAt = new Date().toISOString();
  const sources: SourceStamp[] = [];
  const [balanceHex, nonceHex, price] = await Promise.all([
    rpc<string>("eth_getBalance", [wallet, "latest"]),
    rpc<string>("eth_getTransactionCount", [wallet, "latest"]),
    ethUsd(),
  ]);
  sources.push(
    stamp(
      process.env.ETH_RPC_URL
        ? "Dedicated Ethereum RPC"
        : "Public Ethereum RPC (publicnode)",
    ),
  );
  sources.push(stamp("CoinGecko ETH/USD"));
  if (typeof balanceHex !== "string" || typeof nonceHex !== "string")
    throw new ProviderError("The Ethereum RPC balance or nonce was incomplete.");

  const historySource = process.env.ETHERSCAN_API_KEY
    ? "Routescan / Etherscan history"
    : "Routescan Ethereum history";
  const [internal, nft721, nft1155, weth, firstNormal, firstInternal, firstNft, first1155] =
    await Promise.all([
      allExplorerRows("txlistinternal", wallet),
      allExplorerRows("tokennfttx", wallet),
      allExplorerRows("token1155tx", wallet),
      allExplorerRows("tokentx", wallet, { contractaddress: WETH }),
      explorerAsc("txlist", wallet),
      explorerAsc("txlistinternal", wallet),
      explorerAsc("tokennfttx", wallet),
      explorerAsc("token1155tx", wallet),
    ]);
  const normal = otherApplicants.length
    ? await allExplorerRows("txlist", wallet)
    : firstNormal;
  sources.push(stamp(historySource));

  const nativeMoves: NativeMove[] = [];
  for (const row of [...normal, ...internal]) {
    if (row.isError === "1" || row.txreceipt_status === "0") continue;
    const from = asAddress(row.from);
    const to = asAddress(row.to);
    if (!from || !to) continue;
    nativeMoves.push({
      hash: row.hash.toLowerCase(),
      timestamp: asTime(row.timeStamp),
      from,
      to,
      valueWei: BigInt(row.value || "0"),
    });
  }

  const nftMoves: NftMove[] = [];
  for (const row of nft721) {
    const from = asAddress(row.from);
    const to = asAddress(row.to);
    const contract = asAddress(row.contractAddress);
    if (!from || !to || !contract || !row.tokenID) continue;
    nftMoves.push({
      hash: row.hash.toLowerCase(),
      timestamp: asTime(row.timeStamp),
      contract,
      tokenId: row.tokenID,
      from,
      to,
      name: (row.tokenName || row.tokenSymbol || "NFT") + " #" + row.tokenID,
      standard: "ERC-721",
      amount: 1n,
    });
  }
  for (const row of nft1155) {
    const from = asAddress(row.from);
    const to = asAddress(row.to);
    const contract = asAddress(row.contractAddress);
    if (!from || !to || !contract || !row.tokenID) continue;
    nftMoves.push({
      hash: row.hash.toLowerCase(),
      timestamp: asTime(row.timeStamp),
      contract,
      tokenId: row.tokenID,
      from,
      to,
      name: (row.tokenName || row.tokenSymbol || "NFT") + " #" + row.tokenID,
      standard: "ERC-1155",
      amount: BigInt(row.tokenValue || "1"),
    });
  }

  const wethMoves: TokenMove[] = [];
  for (const row of weth) {
    const from = asAddress(row.from);
    const to = asAddress(row.to);
    const contract = asAddress(row.contractAddress);
    if (!from || !to || contract !== WETH) continue;
    wethMoves.push({
      hash: row.hash.toLowerCase(),
      timestamp: asTime(row.timeStamp),
      from,
      to,
      contract,
      value: BigInt(row.value || "0"),
    });
  }

  const heldMap = new Map<
    string,
    { contract: string; tokenId: string; name: string; amount: bigint }
  >();
  const ordered = [...nftMoves].sort(
    (a, b) => a.timestamp - b.timestamp || a.hash.localeCompare(b.hash),
  );
  for (const move of ordered) {
    const key = move.contract + ":" + move.tokenId;
    const current = heldMap.get(key) ?? {
      contract: move.contract,
      tokenId: move.tokenId,
      name: move.name,
      amount: 0n,
    };
    if (move.to === wallet) current.amount += move.amount;
    if (move.from === wallet) current.amount -= move.amount;
    current.name = move.name;
    heldMap.set(key, current);
  }
  const held = [...heldMap.values()].filter((item) => item.amount > 0n);

  const firstCandidates = [
    ...[...firstNormal, ...firstInternal, ...normal, ...internal]
      .filter((row) => row.isError !== "1" && row.txreceipt_status !== "0")
      .map((row) => ({
        hash: String(row.hash || "").toLowerCase(),
        timestamp: Number(row.timeStamp),
      })),
    ...[...firstNft, ...first1155, ...nft721, ...nft1155].map((row) => ({
      hash: String(row.hash || "").toLowerCase(),
      timestamp: Number(row.timeStamp),
    })),
  ]
    .filter(
      (row) =>
        /^0x[0-9a-f]{64}$/.test(row.hash) &&
        Number.isSafeInteger(row.timestamp) &&
        row.timestamp > 0,
    )
    .sort((a, b) => a.timestamp - b.timestamp);
  const first = firstCandidates[0] ?? null;

  const inboundRows = [...firstNormal, ...firstInternal, ...normal, ...internal]
    .filter((row) => row.isError !== "1" && row.txreceipt_status !== "0")
    .map((row) => ({
      from: asAddress(row.from),
      to: asAddress(row.to),
      hash: String(row.hash || "").toLowerCase(),
      timestamp: Number(row.timeStamp),
      valueWei: BigInt(row.value || "0"),
    }))
    .filter(
      (move) =>
        move.to === wallet &&
        move.valueWei > 0n &&
        move.from &&
        move.from !== wallet,
    )
    .sort((a, b) => a.timestamp - b.timestamp);
  const funder = inboundRows[0]
    ? {
        address: inboundRows[0].from,
        hash: inboundRows[0].hash,
        timestamp: inboundRows[0].timestamp,
      }
    : null;

  if (!otherApplicants.length) {
    const hashes = [...new Set(nftMoves.map((move) => move.hash))];
    const payments: {
      hash: string;
      tx: { from?: string; to?: string; value?: string } | null;
      receipt: { logs?: { address?: string; topics?: string[]; data?: string }[] } | null;
    }[] = [];
    for (let i = 0; i < hashes.length; i += 25) {
      const slice = hashes.slice(i, i + 25);
      const txs = await rpcBatch<{ from?: string; to?: string; value?: string } | null>(
        slice.map((hash) => ({
          method: "eth_getTransactionByHash",
          params: [hash],
        })),
      );
      const receipts = await rpcBatch<{
        logs?: { address?: string; topics?: string[]; data?: string }[];
      } | null>(
        slice.map((hash) => ({
          method: "eth_getTransactionReceipt",
          params: [hash],
        })),
      );
      slice.forEach((hash, index) => {
        payments.push({ hash, tx: txs[index], receipt: receipts[index] });
      });
    }
    sources.push(stamp("Ethereum RPC transaction receipts"));
    for (const payment of payments) {
      const from = asAddress(payment.tx?.from);
      const to = asAddress(payment.tx?.to);
      const valueWei = BigInt(payment.tx?.value || "0");
      const timestamp =
        nftMoves.find((move) => move.hash === payment.hash)?.timestamp ?? 0;
      if (from && to && valueWei > 0n && timestamp) {
        nativeMoves.push({
          hash: payment.hash,
          timestamp,
          from,
          to,
          valueWei,
        });
      }
      for (const log of payment.receipt?.logs ?? []) {
        if ((log.address || "").toLowerCase() !== WETH) continue;
        if ((log.topics?.[0] || "").toLowerCase() !== TRANSFER_TOPIC) continue;
        const logFrom = asAddress("0x" + (log.topics?.[1] || "").slice(26));
        const logTo = asAddress("0x" + (log.topics?.[2] || "").slice(26));
        if (!logFrom || !logTo || !timestamp) continue;
        wethMoves.push({
          hash: payment.hash,
          timestamp,
          from: logFrom,
          to: logTo,
          contract: WETH,
          value: BigInt(log.data || "0x0"),
        });
      }
    }
  }

  return {
    wallet,
    fetchedAt,
    sources,
    firstTx: first
      ? {
          hash: first.hash,
          timestamp: first.timestamp,
          href: "https://etherscan.io/tx/" + first.hash,
        }
      : null,
    nonce: Number(BigInt(nonceHex)),
    balanceWei: BigInt(balanceHex),
    ethUsd: price,
    nftMoves,
    nativeMoves,
    wethMoves,
    held,
    funder: funder && funder.address !== ZERO ? funder : null,
  };
}

export async function loadFloors(
  items: { contract: string; tokenId: string }[],
  ethUsdPrice: number,
) {
  const floors = new Map<string, { eth: number | null; usd: number | null }>();
  const collections = new Map<string, string | null>();
  const unique = [
    ...new Map(items.map((item) => [item.contract, item])).values(),
  ].slice(0, 120);
  const fetchedAt = new Date().toISOString();
  for (const item of unique) {
    if (!collections.has(item.contract)) {
      const response = await safeFetch(
        "https://api.opensea.io/api/v2/chain/ethereum/contract/" + item.contract,
        {
          timeout: 10_000,
          headers: openseaHeaders(),
        },
      );
      if (response.status === 404 || response.status === 400) {
        collections.set(item.contract, null);
      } else if (response.status === 429) {
        throw new ProviderError(
          "OpenSea rate limited the floor-price lookup. Try again shortly. No allowlist result is shown for partial data.",
        );
      } else if (!response.ok) {
        collections.set(item.contract, null);
      } else {
        const payload = (await response.json()) as { collection?: string };
        collections.set(item.contract, payload.collection || null);
      }
    }
    const slug = collections.get(item.contract);
    let eth: number | null = null;
    if (slug) {
      const stats = await safeFetch(
        "https://api.opensea.io/api/v2/collections/" +
          encodeURIComponent(slug) +
          "/stats",
        {
          timeout: 10_000,
          headers: openseaHeaders(),
        },
      );
      if (stats.status === 429)
        throw new ProviderError(
          "OpenSea rate limited the floor-price lookup. Try again shortly. No allowlist result is shown for partial data.",
        );
      if (stats.ok) {
        const payload = (await stats.json()) as {
          total?: { floor_price?: number };
        };
        const floor = Number(payload.total?.floor_price);
        if (floor > 0 && Number.isFinite(floor)) eth = floor;
      }
    }
    for (const held of items.filter((row) => row.contract === item.contract)) {
      floors.set(held.contract + ":" + held.tokenId, {
        eth,
        usd: eth === null ? null : eth * ethUsdPrice,
      });
    }
    if (eth && eth > 0) break;
  }
  return { floors, source: { name: "OpenSea collection floor", fetchedAt } };
}
