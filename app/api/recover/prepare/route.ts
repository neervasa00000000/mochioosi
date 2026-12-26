import { walletBody } from "@/lib/request-body";
import { NextResponse } from "next/server";
import { detectChain, normalizeAddress } from "@/lib/address";
import { recoverFor } from "@/lib/recover";
import { buildRecoverTransactions, ethereumRevokeCall } from "@/lib/recover-tx";
import { recheckApprovals, simulateEthereumCall } from "@/lib/recover-eth";
import { rpc } from "@/lib/rpc";
import { actionSnapshot } from "@/lib/recovery-preview";
import { withRpcBudget } from "@/lib/budget";
import { admit } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const body = await walletBody(request, 65536);
  if (body instanceof Response) return body;
  const raw = body?.address ?? "";
  const chain = raw.length <= 90 ? detectChain(raw) : null;
  const itemIds = Array.isArray(body?.itemIds) ? body.itemIds : [];
  if (
    !chain ||
    !itemIds.length ||
    itemIds.length > 80 ||
    new Set(itemIds).size !== itemIds.length ||
    itemIds.some((id) => typeof id !== "string" || id.length > 200)
  )
    return NextResponse.json(
      { error: "Choose a live address and at least one recoverable item." },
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
      const report =
        chain === "ethereum"
          ? { items: await recheckApprovals(address, itemIds) }
          : await recoverFor(address);
      const items = report.items.filter(
        (item) => item.actionable && itemIds.includes(item.id),
      );
      items.sort((a, b) => itemIds.indexOf(a.id) - itemIds.indexOf(b.id));
      if (!items.length)
        return NextResponse.json(
          { error: "Those items are no longer available to recover." },
          { status: 409 },
        );
      const reviewed = body?.reviewed;
      if (
        !Array.isArray(reviewed) ||
        reviewed.length !== items.length ||
        itemIds.length !== items.length ||
        items.some((item) => !reviewed.includes(actionSnapshot(item)))
      ) {
        return NextResponse.json(
          {
            error:
              "The selected accounts, approvals or amounts changed. Refresh and review them again before signing.",
          },
          { status: 409 },
        );
      }
      if (chain === "ethereum") {
        const calls = [];
        for (const item of items) {
          const call = ethereumRevokeCall(item);
          const simulated = await simulateEthereumCall(
            address,
            call.to,
            call.data,
          );
          if (!simulated.ok)
            return NextResponse.json(
              {
                error:
                  "Revoke check failed for " +
                  item.account +
                  ". " +
                  simulated.reason,
              },
              { status: 409 },
            );
          calls.push({ id: item.id, ...call });
        }
        return NextResponse.json({ chain, calls });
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
    }, 42000);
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
