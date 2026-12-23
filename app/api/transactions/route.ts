import { NextResponse } from "next/server";
import {
  detectChain,
  normalizeAddress,
  validCursor,
} from "@/lib/address";
import { historyFor } from "@/lib/scanner";
import { ProviderError } from "@/lib/rpc";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const raw = params.get("address") ?? "";
  const cursor = params.get("before");
  const chain = detectChain(raw);
  if (!chain || raw.length > 90 || !validCursor(cursor, chain)) {
    return NextResponse.json(
      { error: "The address or transaction cursor is invalid." },
      { status: 400 },
    );
  }
  const address = normalizeAddress(raw, chain);
  const release = admit();
  if (!release)
    return NextResponse.json(
      { error: "The scanner is busy. Please retry in a moment." },
      { status: 429 },
    );
  try {
    return NextResponse.json(await historyFor(address, cursor ?? undefined), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof ProviderError
            ? error.message
            : "Transaction history could not be loaded.",
      },
      { status: 502 },
    );
  } finally {
    release();
  }
}
