import { NextResponse } from "next/server";
import { detectChain, normalizeAddress } from "@/lib/address";
import { recoverFor } from "@/lib/recover";
import { buildRecoverTransactions, ethereumRevokeCall } from "@/lib/recover-tx";
import { recheckApprovals, simulateEthereumCall } from "@/lib/recover-eth";
import { rpc } from "@/lib/rpc";
import { actionSnapshot } from "@/lib/recovery-preview";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    address?: string;
    itemIds?: string[];
    reviewed?: string[];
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
    const report =
      chain === "ethereum"
        ? { items: await recheckApprovals(address, itemIds) }
        : await recoverFor(address);
    const items = report.items.filter(
      (item) => item.actionable && itemIds.includes(item.id),
    );
    if (!items.length)
      return NextResponse.json(
        { error: "Those items are no longer available to recover." },
        { status: 409 },
      );
    if (chain === "ethereum") {
      const calls = [];
      const blocked = [];
      for (const item of items) {
        const call = ethereumRevokeCall(item);
        const simulated = await simulateEthereumCall(
          address.toLowerCase(),
          call.to,
          call.data,
        );
        if (!simulated.ok) {
          blocked.push({
            id: item.id,
            reason: simulated.reason,
          });
          continue;
        }
        calls.push({ id: item.id, to: call.to, data: call.data });
      }
      if (!calls.length)
        return NextResponse.json(
          {
            error: blocked[0]?.reason
              ? "Those revokes would fail on Ethereum: " +
                blocked[0].reason +
                "."
              : "Those items are no longer available to recover.",
          },
          { status: 409 },
        );
      return NextResponse.json({ chain, calls, blocked });
    }
    if (chain !== "solana")
      return NextResponse.json(
        { error: "This chain has no recoverable actions." },
        { status: 400 },
      );
    const reviewed = body?.reviewed;
    if (
      !Array.isArray(reviewed) ||
      reviewed.length !== items.length ||
      itemIds.length !== items.length ||
      body?.itemIds?.length !== items.length ||
      items.some((item) => !reviewed.includes(actionSnapshot(item)))
    ) {
      return NextResponse.json(
        {
          error:
            "The selected accounts or amounts changed. Refresh and review them again before signing.",
        },
        { status: 409 },
      );
    }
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
