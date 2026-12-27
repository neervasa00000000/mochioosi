import { artwork, inscriptionImage } from "./artwork";
import { safeFetch } from "./http";
import { cached } from "./storage";
import type { ChainId } from "./chains";

export { holdingKinds, visibleHoldingKinds } from "./holding-kinds";

export type Holding = {
  image?: string;
  note?: string;
  id: string;
  name: string;
  amount: string;
  quote: number | null;
  basis: string;
};

export type HoldingPage = {
  rows: Holding[];
  next: string | null;
  currency: string;
  source: string;
};

const PAGE = 12;

function price(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function positiveAmount(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text || text === "0") return null;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? text : null;
}

async function json(url: string, init: RequestInit = {}) {
  const response = await safeFetch(url, {
    ...init,
    timeout: 12_000,
    headers: {
      Accept: "application/json",
      "User-Agent": "mochioosi/0.1",
      ...(init.headers || {}),
    },
  });
  if (!response.ok) throw new Error("Holdings provider failed");
  return response.json();
}

export function blockscoutCursor(value: string) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const type = parsed?.token_type;
    const contract = String(parsed?.token_contract_address_hash || "");
    const id = String(parsed?.token_id || "");
    if (
      (type !== "ERC-721" && type !== "ERC-1155" && type !== "ERC-404") ||
      !/^0x[0-9a-fA-F]{40}$/.test(contract) ||
      !/^\d{1,78}$/.test(id)
    )
      return null;
    return {
      token_type: type as string,
      token_contract_address_hash: contract,
      token_id: id,
    };
  } catch {
    return null;
  }
}

function encodeCursor(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export async function loadHoldings(
  chain: ChainId,
  address: string,
  kind: string,
  cursor: string,
): Promise<HoldingPage> {
  if (chain === "ethereum") return ethereumNfts(address, cursor);
  if (chain === "solana") return solanaNfts(address, cursor);
  if (kind === "Runes") return bitcoinRunes(address, cursor);
  if (kind === "BRC-20") return bitcoinBrc20(address, cursor);
  return bitcoinInscriptions(address, cursor);
}

async function ethereumNfts(address: string, cursor: string): Promise<HoldingPage> {
  const params = new URLSearchParams({ type: "ERC-721,ERC-1155,ERC-404" });
  const next = cursor ? blockscoutCursor(cursor) : null;
  if (cursor && !next) throw new Error("Invalid cursor");
  if (next) {
    params.set("token_type", next.token_type);
    params.set("token_contract_address_hash", next.token_contract_address_hash);
    params.set("token_id", next.token_id);
  }
  const data = await json(
    "https://eth.blockscout.com/api/v2/addresses/" +
      address +
      "/nft?" +
      params,
    { headers: { Referer: "https://eth.blockscout.com/" } },
  );
  if (!Array.isArray(data?.items)) throw new Error("Invalid NFT inventory response");
  const items = data.items;
  const rows: Holding[] = [];
  for (const item of items) {
    const contract = String(
      item?.token?.address_hash || item?.token?.address || "",
    ).toLowerCase();
    const id = String(item?.id ?? "");
    if (!/^0x[0-9a-f]{40}$/.test(contract) || !id) continue;
    const name =
      item?.metadata?.name ||
      (item?.token?.name || "NFT") + (id ? " #" + id : "");
    rows.push({
      image: artwork(
        item?.image_url,
        item?.media_url,
        item?.metadata?.image,
        item?.token?.icon_url,
      ),
      id: contract + ":" + id,
      name: String(name).slice(0, 120),
      amount: String(item?.value || "1"),
      quote: null,
      basis: "Held",
    });
  }
  const page = data?.next_page_params;
  return {
    rows,
    next: page ? encodeCursor(page) : null,
    currency: "ETH",
    source: "Blockscout",
  };
}

async function solanaNfts(address: string, cursor: string): Promise<HoldingPage> {
  const offset = Number(cursor) || 0;
  const data = await json(
    "https://api-mainnet.magiceden.dev/v2/wallets/" +
      encodeURIComponent(address) +
      "/tokens?offset=" +
      offset +
      "&limit=" +
      PAGE,
  );
  const items = Array.isArray(data) ? data : [];
  const rows: Holding[] = [];
  for (const item of items) {
    const id = String(item?.mintAddress || "");
    if (!id) continue;
    rows.push({
      image: artwork(item?.image),
      id,
      name: String(item?.name || item?.collectionName || "Solana NFT").slice(
        0,
        120,
      ),
      amount: "1",
      quote: price(item?.price),
      basis: "Listed price",
    });
  }
  return {
    rows,
    next: items.length === PAGE ? String(offset + items.length) : null,
    currency: "SOL",
    source: "Magic Eden",
  };
}

async function bitcoinWallet(address: string) {
  return cached("ow:wallet:" + address, 60, () =>
    json("https://turbo.ordinalswallet.com/wallet/" + address),
  );
}

function plainNote(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

async function inscriptionNote(id: string, type?: unknown) {
  if (typeof type === "string" && type.startsWith("image/")) return undefined;
  try {
    const text = await cached("ow:note:" + id, 3600, async () => {
      const response = await safeFetch(
        "https://ordinals.com/content/" + id,
        {
          timeout: 8000,
          headers: {
            Accept: "text/plain, application/json, text/html",
            "User-Agent": "mochioosi/0.1",
          },
        },
      );
      if (!response.ok) return "";
      return plainNote(await response.text());
    });
    return text || undefined;
  } catch {
    return undefined;
  }
}

async function bitcoinInscriptions(
  address: string,
  cursor: string,
): Promise<HoldingPage> {
  const wallet = await bitcoinWallet(address);
  const items = Array.isArray(wallet?.inscriptions) ? wallet.inscriptions : [];
  const start = Number(cursor) || 0;
  const slice = items.slice(start, start + PAGE);
  const rows: Holding[] = (
    await Promise.all(
      slice.map(async (item: {
        id?: string;
        num?: number;
        content_type?: string;
        meta?: { name?: string };
        collection?: { name?: string; floor_price?: number };
      }) => {
        const id = String(item?.id ?? "");
        if (!/^[a-f0-9]{64}i\d+$/.test(id)) return null;
        const image = artwork(inscriptionImage(id, item?.content_type));
        return {
          image,
          note: image ? undefined : await inscriptionNote(id, item?.content_type),
          id,
          name: String(
            item?.meta?.name ||
              item?.collection?.name ||
              "Inscription #" + (item?.num ?? ""),
          ).slice(0, 120),
          amount: "1",
          quote: price(item?.collection?.floor_price),
          basis: "Collection floor",
        } satisfies Holding;
      }),
    )
  ).filter((row): row is Holding => row !== null);
  return {
    rows,
    next: start + slice.length < items.length ? String(start + slice.length) : null,
    currency: "sats",
    source: "Ordinals Wallet",
  };
}

async function bitcoinRunes(address: string, cursor: string): Promise<HoldingPage> {
  const items = await cached("ow:runes:" + address, 60, () =>
    json("https://turbo.ordinalswallet.com/wallet/" + address + "/rune-balance"),
  );
  const list = Array.isArray(items) ? items : [];
  const start = Number(cursor) || 0;
  const slice = list.slice(start, start + PAGE);
  const rows: Holding[] = slice.flatMap((item: {
    rune_id?: string;
    name?: string;
    amount?: string;
    collection?: {
      icon?: string;
      floor_price?: number;
      icon_inscription?: { id?: string };
    };
  }) => {
    const amount = positiveAmount(item?.amount);
    const id = String(item?.rune_id || item?.name || "");
    if (!amount || !id) return [];
    return [
      {
        image: artwork(
          item?.collection?.icon,
          inscriptionImage(
            String(item?.collection?.icon_inscription?.id || ""),
            "image/png",
          ),
        ),
        id,
        name: String(item?.name || id).slice(0, 120),
        amount,
        quote: price(item?.collection?.floor_price),
        basis: "Collection floor",
      },
    ];
  });
  return {
    rows,
    next: start + slice.length < list.length ? String(start + slice.length) : null,
    currency: "sats",
    source: "Ordinals Wallet",
  };
}

async function bitcoinBrc20(address: string, cursor: string): Promise<HoldingPage> {
  const items = await cached("ow:brc20:" + address, 60, () =>
    json("https://turbo.ordinalswallet.com/wallet/" + address + "/brc20-balance"),
  );
  const list = (Array.isArray(items) ? items : []).filter((item: { overall_balance?: string }) =>
    positiveAmount(item?.overall_balance),
  );
  const start = Number(cursor) || 0;
  const slice = list.slice(start, start + PAGE);
  const rows: Holding[] = slice.flatMap((item: {
    ticker?: string;
    overall_balance?: string;
    collection?: { icon?: string; floor_price_per?: number };
  }) => {
    const amount = positiveAmount(item?.overall_balance);
    const id = String(item?.ticker || "");
    if (!amount || !id) return [];
    return [
      {
        image: artwork(item?.collection?.icon),
        id,
        name: id,
        amount,
        quote: price(item?.collection?.floor_price_per),
        basis: "Market price",
      },
    ];
  });
  return {
    rows,
    next: start + slice.length < list.length ? String(start + slice.length) : null,
    currency: "sats",
    source: "Ordinals Wallet",
  };
}
