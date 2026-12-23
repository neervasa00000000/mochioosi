import { NextResponse } from "next/server";
import { detectChain, normalizeAddress } from "@/lib/address";
import { recoverFor } from "@/lib/recover";
import {
  buildRecoverTransactions,
  encodeApproveZero,
  encodePermit2Zero,
  encodeSetApprovalForAllFalse,
} from "@/lib/recover-tx";
import { PERMIT2 } from "@/lib/recover-eth-spenders";
import { rpc } from "@/lib/rpc";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    address?: string;
    itemIds?: string[];
  } | null;
  const raw = body?.address ?? "";
  const chain = detectChain(raw);
  const itemIds = Array.isArray(body?.itemIds) ? body.itemIds.slice(0, 80) : [];
  if (!chain || !itemIds.length)
    return NextResponse.json(
      { error: "Choose a live address and at least one recoverable item." },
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
    const report = await recoverFor(address);
    const items = report.items.filter(
      (item) => item.actionable && itemIds.includes(item.id),
    );
    if (!items.length)
      return NextResponse.json(
        { error: "Those items are no longer available to recover." },
        { status: 409 },
      );
    if (chain === "ethereum") {
      return NextResponse.json({
        chain,
        calls: items.map((item) => ({
          id: item.id,
          to: item.kind === "permit2" ? PERMIT2 : item.account,
          data:
            item.kind === "operator"
              ? encodeSetApprovalForAllFalse(item.spender || "")
              : item.kind === "permit2"
                ? encodePermit2Zero(item.account, item.spender || "")
                : encodeApproveZero(item.spender || ""),
        })),
      });
    }
    if (chain !== "solana")
      return NextResponse.json(
        { error: "This chain has no recoverable actions." },
        { status: 400 },
      );
    const latest = await rpc<{ value: { blockhash: string } }>(
      "getLatestBlockhash",
      [{ commitment: "confirmed" }],
    );
    return NextResponse.json({
      chain,
      transactions: buildRecoverTransactions(
        address,
        items,
        latest.value.blockhash,
      ),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The recover transaction could not be prepared.",
      },
      { status: 502 },
    );
  } finally {
    release();
  }
}
