import { walletBody } from "@/lib/request-body";
import { NextResponse } from "next/server";
import { detectChain, normalizeAddress } from "@/lib/address";
import { inspectSignedRecoverTransaction } from "@/lib/recover-tx";
import { rpc } from "@/lib/rpc";
import { withRpcBudget } from "@/lib/budget";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const body = await walletBody(request, 4096);
  if (body instanceof Response) return body;
  const raw = body?.address ?? "";
  const signed = body?.signedTransaction ?? "";
  const chain = raw.length <= 90 ? detectChain(raw) : null;
  if (
    chain !== "solana" ||
    typeof signed !== "string" ||
    signed.length < 80 ||
    signed.length > 2000
  )
    return NextResponse.json(
      { error: "A signed Solana recover transaction is required." },
      { status: 400 },
    );
  const address = normalizeAddress(raw, chain);
  const release = await admit(request);
  if (!release)
    return NextResponse.json(
      { error: "The scanner is busy. Please retry in a moment." },
      { status: 429 },
    );
  try {
    return await withRpcBudget(async () => {
      inspectSignedRecoverTransaction(signed, address);
      const signature = await rpc<string>("sendTransaction", [
        signed,
        {
          encoding: "base64",
          skipPreflight: false,
          preflightCommitment: "confirmed",
        },
      ]);
      // Submission alone does not mean a transaction landed.
      for (let attempt = 0; attempt < 12; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const status = await rpc<{
          value: ({ err: unknown; confirmationStatus?: string } | null)[];
        }>("getSignatureStatuses", [[signature]]).catch(() => null);
        if (!status) break;
        const tx = status.value[0];
        if (tx?.err)
          return NextResponse.json(
            { error: "Transaction failed on Solana. Check " + signature },
            { status: 409 },
          );
        if (
          tx &&
          ["confirmed", "finalized"].includes(tx.confirmationStatus ?? "")
        )
          return NextResponse.json({ signature, confirmed: true });
      }
      return NextResponse.json(
        { signature, confirmed: false },
        { status: 202 },
      );
    }, 42000);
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
