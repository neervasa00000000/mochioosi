import { NextResponse } from "next/server";
import { addressError, detectChain, normalizeAddress } from "@/lib/address";
import { scanWallet, solanaBalancePreview } from "@/lib/scanner";
import { ProviderError, withRpcBudget } from "@/lib/rpc";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("address") ?? "";
  if (raw.length > 90)
    return NextResponse.json({ error: addressError() }, { status: 400 });
  const chain = raw.length<=90?detectChain(raw):null;
  if (!chain)
    return NextResponse.json({ error: addressError() }, { status: 400 });
  const address = normalizeAddress(raw, chain);
  const fresh = new URL(request.url).searchParams.get("refresh") === "1";
  const release = await admit(request);
  if (!release)
    return NextResponse.json(
      { error: "The scanner is busy. Please retry in a moment." },
      { status: 429, headers: { "Retry-After": "10" } },
    );
  try {
    if (chain === "solana" && new URL(request.url).searchParams.get("stage") === "balance") {
      return NextResponse.json(await withRpcBudget(() => solanaBalancePreview(address), 10000), { headers: { "Cache-Control": "no-store" } });
    }
    // Leave time for partial history, snapshot storage and serialization before the host deadline.
    const scan =
      chain === "solana"
        ? await withRpcBudget(() => scanWallet(address, fresh), 38_000)
        : await scanWallet(address, fresh);
    return NextResponse.json(scan, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof ProviderError
            ? error.message
            : "This scan could not finish. Please retry.",
      },
      { status: 502 },
    );
  } finally {
    release();
  }
}
