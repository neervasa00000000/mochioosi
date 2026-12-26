import { detectChain, normalizeAddress } from "@/lib/address";
import { holdingKinds, loadHoldings } from "@/lib/holdings";
import { admit } from "@/lib/limits";
import { nativePrices } from "@/lib/prices";
import { cached } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const raw = q.get("address") || "";
  const kind = q.get("kind") || "";
  const cursor = q.get("cursor") || "";
  const chain = raw.length <= 90 ? detectChain(raw) : null;
  if (
    !chain ||
    !holdingKinds(chain).includes(kind) ||
    cursor.length > 512 ||
    (chain === "ethereum"
      ? cursor !== "" && !/^[A-Za-z0-9_-]+$/.test(cursor)
      : !/^\d{0,9}$/.test(cursor))
  )
    return Response.json(
      { error: "Invalid holdings request." },
      { status: 400 },
    );
  const address = normalizeAddress(raw, chain);
  const done = await admit(request);
  if (!done)
    return Response.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429 },
    );
  try {
    const page = await cached(
      "holdings:v6:" + [address, kind, cursor].join("|"),
      60,
      async () => {
        const loaded = await loadHoldings(chain, address, kind, cursor);
        const fx = (await nativePrices())[chain];
        return {
          ...loaded,
          usdRate:
            fx === null ? null : loaded.currency === "sats" ? fx / 1e8 : fx,
          checked: new Date().toISOString(),
        };
      },
    );
    return Response.json(page, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      { error: "The holdings index couldn’t return this page. Try again." },
      { status: 502 },
    );
  } finally {
    done();
  }
}
