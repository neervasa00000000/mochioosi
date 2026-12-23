import { NextResponse } from "next/server";
import { detectChain, normalizeAddress } from "@/lib/address";
import { inspectSignedRecoverTransaction } from "@/lib/recover-tx";
import { rpc } from "@/lib/rpc";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    address?: string;
    signedTransaction?: string;
  } | null;
  const raw = body?.address ?? "";
  const signed = body?.signedTransaction ?? "";
  const chain = detectChain(raw);
  if (chain !== "solana" || signed.length < 80 || signed.length > 2000)
    return NextResponse.json(
      { error: "A signed Solana recover transaction is required." },
      { status: 400 },
    );
  const address = normalizeAddress(raw, chain);
  const release = admit();
  if (!release)
    return NextResponse.json(
      { error: "The scanner is busy. Please retry in a moment." },
      { status: 429 },
    );
  try {
    inspectSignedRecoverTransaction(signed, address);
    const signature = await rpc<string>("sendTransaction", [
      signed,
      { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed" },
    ]);
    return NextResponse.json({ signature });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The signed transaction could not be sent.",
      },
      { status: 502 },
    );
  } finally {
    release();
  }
}
