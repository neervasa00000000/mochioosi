import { artwork, inscriptionImage } from "@/lib/artwork";
import { detectChain } from "@/lib/address";
import { safeFetch } from "@/lib/http";
import { admit } from "@/lib/limits";
import { cached } from "@/lib/storage";
import { nativePrices } from "@/lib/prices";

type Holding = {
  image?: string;
  id: string;
  name: string;
  amount: string;
  quote: number | null;
  basis: string;
};
const limit = 12;
function price(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}
async function json(url: string, init: RequestInit = {}) {
  const response = await safeFetch(url, { ...init, timeout: 8000 });
  if (!response.ok) throw new Error();
  return response.json();
}
function units(raw: string, decimals: number) {
  if (
    !/^\d+$/.test(raw) ||
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 38
  )
    throw new Error();
  const n = raw.padStart(decimals + 1, "0");
  return decimals
    ? n.slice(0, -decimals) +
        ("." + n.slice(-decimals)).replace(/0+$/, "").replace(/\.$/, "")
    : n;
}
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams,
    address = q.get("address") || "",
    kind = q.get("kind") || "",
    cursor = q.get("cursor") || "";
  const chain = address.length <= 90 && detectChain(address);
  if (
    !chain ||
    !(
      chain === "bitcoin" ? ["Runes", "BRC-20", "Inscriptions"] : ["NFTs"]
    ).includes(kind) ||
    cursor.length > 512 ||
    (chain !== "ethereum" && !/^\d{0,9}$/.test(cursor))
  )
    return Response.json(
      { error: "Invalid holdings request." },
      { status: 400 },
    );
  const key =
    chain === "bitcoin"
      ? (kind === "Inscriptions" && process.env.BESTINSLOT_API_KEY) ||
        process.env.UNISAT_API_KEY
      : chain === "ethereum"
        ? process.env.ALCHEMY_API_KEY
        : process.env.HELIUS_API_KEY;
  if (!key)
    return Response.json(
      {
        error:
          kind +
          " inventory is unavailable because its data provider has not been configured.",
      },
      { status: 503 },
    );
  const done = await admit(request);
  if (!done)
    return Response.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429 },
    );
  try {
    const page = await cached(
      "holdings:v2:" + [address, kind, cursor].join("|"),
      60,
      async () => {
        let rows: Holding[] = [],
          next: string | null = null;
        const start = Number(cursor) || 0;
        let currency = "sats",
          source = "UniSat";
        if (chain === "ethereum") {
          currency = "ETH";
          source = "Alchemy / OpenSea";
          const params = new URLSearchParams({
            owner: address,
            pageSize: String(limit),
            withMetadata: "true",
          });
          if (cursor) params.set("pageKey", cursor);
          const data = await json(
            "https://eth-mainnet.g.alchemy.com/nft/v3/" +
              encodeURIComponent(key) +
              "/getNFTsForOwner?" +
              params,
          );
          for (const n of data.ownedNfts)
            rows.push({
              image: artwork(
                n.image?.thumbnailUrl,
                n.image?.cachedUrl,
                n.image?.originalUrl,
                n.raw?.metadata?.image,
              ),
              id: n.contract.address + ":" + n.tokenId,
              name: n.name || (n.contract.name || "NFT") + " #" + n.tokenId,
              amount: String(n.balance ?? 1),
              quote: price(n.contract.openSeaMetadata?.floorPrice),
              basis: "Collection floor",
            });
          next = data.pageKey || null;
        } else if (chain === "solana") {
          currency = "SOL";
          source = "Helius / Magic Eden";
          const data = await json(
            "https://mainnet.helius-rpc.com/?api-key=" +
              encodeURIComponent(key),
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "getAssetsByOwner",
                params: {
                  ownerAddress: address,
                  page: start + 1,
                  limit,
                  displayOptions: { showFungible: false },
                },
              }),
            },
          );
          const items = data.result.items;
          rows = await Promise.all(
            items
              .filter((n: { interface: string }) =>
                [
                  "V1_NFT",
                  "V2_NFT",
                  "ProgrammableNFT",
                  "MplCoreAsset",
                  "LEGACY_NFT",
                ].includes(n.interface),
              )
              .map(
                async (n: {
                  id: string;
                  content?: {
                    metadata?: { name?: string };
                    links?: { image?: string };
                    files?: { mime?: string; uri?: string; cdn_uri?: string }[];
                  };
                }) => {
                  const base = "https://api-mainnet.magiceden.dev/v2/";
                  let quote = null,
                    basis = "Item asking price";
                  try {
                    const token = await json(
                      base + "tokens/" + encodeURIComponent(n.id),
                    );
                    if (token.mintAddress === n.id) {
                      quote = price(token.price);
                      if (!quote && token.collection) {
                        const floor = await cached(
                          "me-floor:" + token.collection,
                          120,
                          async () =>
                            price(
                              (
                                await json(
                                  base +
                                    "collections/" +
                                    encodeURIComponent(token.collection) +
                                    "/stats",
                                )
                              ).floorPrice,
                            ),
                        );
                        quote = floor ? floor / 1e9 : null;
                        basis = "Collection floor";
                      }
                    }
                  } catch {
                    /* Keep inventory when marketplace coverage is unavailable. */
                  }
                  return {
                    image: artwork(
                      n.content?.files?.find((f) =>
                        f.mime?.startsWith("image/"),
                      )?.cdn_uri,
                      n.content?.links?.image,
                      n.content?.files?.find((f) =>
                        f.mime?.startsWith("image/"),
                      )?.uri,
                    ),
                    id: n.id,
                    name: n.content?.metadata?.name || "Solana NFT",
                    amount: "1",
                    quote,
                    basis,
                  };
                },
              ),
          );
          if (items.length === limit) next = String(start + 1);
        } else if (kind === "Inscriptions" && process.env.BESTINSLOT_API_KEY) {
          source = "Best in Slot";
          const batch = 100;
          const params = new URLSearchParams({
            address,
            sort_by: "inscr_num",
            order: "asc",
            offset: String(start),
            count: String(batch),
            exclude_brc20: "true",
          });
          const result = await json(
            "https://api.bestinslot.xyz/v3/wallet/inscriptions?" + params,
            { headers: { "x-api-key": key } },
          );
          for (const n of result.data) {
            if (typeof n.inscription_id !== "string") throw new Error();
            rows.push({
              image: inscriptionImage(n.inscription_id, n.content_type),
              id: n.inscription_id,
              name:
                n.inscription_name || "Inscription #" + n.inscription_number,
              amount: "1",
              quote: price(n.last_sale_price),
              basis: "Past sale",
            });
          }
          if (rows.length === batch) next = String(start + batch);
        } else {
          const headers = {
            Authorization: "Bearer " + key,
            "Content-Type": "application/json",
          };
          const ins = kind === "Inscriptions",
            rune = kind === "Runes";
          const path = ins
            ? "inscription-data?cursor=" + start + "&size=" + limit
            : (rune ? "runes/balance-list" : "brc20/summary") +
              "?start=" +
              start +
              "&limit=" +
              limit +
              (rune ? "" : "&tick_filter=56&exclude_zero=true");
          const base = "https://open-api.unisat.io";
          const result = await json(
            base + "/v1/indexer/address/" + address + "/" + path,
            { headers },
          );
          if (result.code !== 0) throw new Error();
          const items = ins ? result.data.inscription : result.data.detail;
          for (const n of items) {
            if (ins && n.brc20) continue;
            const id = ins ? n.inscriptionId : rune ? n.runeid : n.ticker;
            if (typeof id !== "string" || !id) throw new Error();
            rows.push({
              image: ins
                ? inscriptionImage(id, n.contentType)
                : artwork(n.image_url, n.icon),
              id,
              name: ins
                ? "Inscription #" + n.inscriptionNumber
                : rune
                  ? n.spacedRune || n.rune
                  : n.ticker,
              amount: ins
                ? "1"
                : rune
                  ? units(n.amount, n.divisibility)
                  : String(n.overallBalance),
              quote: null,
              basis: "Market price",
            });
          }
          if (!ins)
            await Promise.all(
              rows.map(async (row) => {
                const protocol = rune ? "runes" : "brc20";
                const tick = rune ? row.name.replaceAll("•", "") : row.name;
                try {
                  const data = await json(
                    base +
                      "/v3/market/" +
                      protocol +
                      "/auction/" +
                      protocol +
                      "_types_specified",
                    {
                      method: "POST",
                      headers,
                      body: JSON.stringify({ tick, timeType: "day1" }),
                    },
                  );
                  if (
                    data.code === 0 &&
                    String(data.data.tick).replaceAll("•", "").toLowerCase() ===
                      tick.toLowerCase()
                  )
                    row.quote = price(data.data.curPrice);
                } catch {
                  /* Some tokens have no market. */
                }
              }),
            );
          if (start + items.length < result.data.total) {
            if (!items.length) throw new Error();
            next = String(start + items.length);
          }
        }
        const fx = (await nativePrices())[chain];
        return {
          rows,
          next,
          currency,
          source,
          usdRate: fx === null ? null : currency === "sats" ? fx / 1e8 : fx,
          checked: new Date().toISOString(),
        };
      },
    );
    return Response.json(page);
  } catch {
    return Response.json(
      { error: "The holdings provider couldn’t return this page. Try again." },
      { status: 502 },
    );
  } finally {
    done();
  }
}
