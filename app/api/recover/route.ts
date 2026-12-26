import { NextResponse } from "next/server";
import { addressError, detectChain, normalizeAddress } from "@/lib/address";
import { recoverFor } from "@/lib/recover";
import { approvalPage } from "@/lib/recover-eth";
import { withRpcBudget } from "@/lib/budget";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("address") ?? "";
  const chain = raw.length<=90?detectChain(raw):null;
  const end = new URL(request.url).searchParams.get("toBlock");
  if (
    !chain ||
    raw.length > 90 ||
    (end !== null &&
      (chain !== "ethereum" || !/^(latest|[0-9]{1,8})$/.test(end)))
  )
    return NextResponse.json({ error: addressError() }, { status: 400 });
  const release = await admit(request);
  if (!release)
    return NextResponse.json(
      { error: "The scanner is busy. Please retry in a moment." },
      { status: 429, headers: { "Retry-After": "10" } },
    );
  try {
    return NextResponse.json(
      end !== null
        ? await withRpcBudget(() => approvalPage(raw.toLowerCase(), end), 45000)
        : await recoverFor(normalizeAddress(raw, chain)),
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return NextResponse.json(
      { error: "Recoverable accounts could not be loaded." },
      { status: 502 },
    );
  } finally {
    release();
  }
}
