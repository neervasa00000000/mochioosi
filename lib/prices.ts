import "server-only";
import { cached } from "./storage";
import { safeFetch } from "./http";

type Pair = {
  chainId?: string;
  baseToken: { address: string; name: string; symbol: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
};

export async function nativePrices() {
  return cached("prices:native", 60, async () => {
    const result = { bitcoin: null as number | null, ethereum: null as number | null, solana: null as number | null };
    try {
      const response = await safeFetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd",
        { timeout: 8000 },
      );
      if (!response.ok) return result;
      const payload = (await response.json()) as Record<
        string,
        { usd?: number }
      >;
      for (const id of ["bitcoin", "ethereum", "solana"] as const) {
        const price = Number(payload[id]?.usd);
        if (price > 0 && Number.isFinite(price)) result[id] = price;
      }
    } catch {
      /* Native quotes are optional. */
    }
    return result;
  });
}

export async function tokenPrices(chain: "solana" | "ethereum", mints: string[]) {
  const result = new Map<
    string,
    { price: number; name: string; symbol: string; liquidityUsd: number; checkedAt: string }
  >();
  const unique = [...new Set(mints)].slice(0, 60);
  for (let index = 0; index < unique.length; index += 30) {
    const group = unique.slice(index, index + 30);
    try {
      const response = await safeFetch(
        "https://api.dexscreener.com/tokens/v1/" + chain + "/" + group.join(","),
        { timeout: 8000 },
      );
      if (!response.ok) continue;
      const pairs: Pair[] = await response.json();
      const ordered = pairs.sort(
        (a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0),
      );
      for (const pair of ordered) {
        const price = Number(pair.priceUsd);
        const address =
          chain === "ethereum"
            ? pair.baseToken.address.toLowerCase()
            : pair.baseToken.address;
        if (
          group.includes(address) &&
          !result.has(address) &&
          (pair.liquidity?.usd ?? 0) >= 10000 &&
          price > 0 &&
          Number.isFinite(price)
        ) {
          result.set(address, {
            price,
            liquidityUsd: pair.liquidity!.usd!,
            checkedAt: new Date().toISOString(),
            name: pair.baseToken.name,
            symbol: pair.baseToken.symbol,
          });
        }
      }
    } catch {
      /* Market coverage is optional. */
    }
  }
  return result;
}
