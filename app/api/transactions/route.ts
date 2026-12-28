import { NextResponse } from "next/server";
import {
  detectChain,
  normalizeAddress,
  validCursor,
  validSolanaAddress,
} from "@/lib/address";
import { historyFor, solanaTokenAccounts } from "@/lib/scanner";
import { ProviderError, withRpcBudget } from "@/lib/rpc";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const raw = params.get("address") ?? "";
  const cursor = params.get("before") || null;
  const chain = raw.length<=90?detectChain(raw):null;
  const account = params.get("account");
  if (
    !chain ||
    (account !== null &&
      (chain !== "solana" || !validSolanaAddress(account))) ||
    raw.length > 90 ||
    !validCursor(cursor, chain)
  ) {
    return NextResponse.json(
      { error: "The address or transaction cursor is invalid." },
      { status: 400 },
    );
  }
  const address = normalizeAddress(raw, chain);
  const release = await admit(request);
  if (!release)
    return NextResponse.json(
      { error: "The scanner is busy. Please retry in a moment." },
      { status: 429 },
    );
  try {
    if (params.get("accounts") === "1") {
      if (chain !== "solana" || account)
        return NextResponse.json(
          { error: "Token accounts can be listed only for a Solana wallet." },
          { status: 400 },
        );
      return NextResponse.json(
        {
          address,
          tokenAccounts: await withRpcBudget(
            () => solanaTokenAccounts(address),
            20000,
          ),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      await withRpcBudget(
        () => historyFor(address, cursor ?? undefined, account ?? undefined, params.get("refresh") === "1"),
        42000,
      ),
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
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
