import { NextResponse } from "next/server";
import { addressError, detectChain, normalizeAddress } from "@/lib/address";
import { recoverFor } from "@/lib/recover";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("address") ?? "";
  const chain = detectChain(raw);
  if (!chain || raw.length > 90)
    return NextResponse.json({ error: addressError() }, { status: 400 });
  const release = admit();
  if (!release)
    return NextResponse.json(
      { error: "The scanner is busy. Please retry in a moment." },
      { status: 429, headers: { "Retry-After": "10" } },
    );
  try {
    return NextResponse.json(await recoverFor(normalizeAddress(raw, chain)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Recoverable accounts could not be loaded." },
      { status: 502 },
    );
  } finally {
    release();
  }
}
