import { Buffer } from "buffer";
import { Transaction } from "@solana/web3.js";
import type { RecoverItem } from "./recover-classify";
import { buildRecoverTransactions, ethereumRevokeCall } from "./recover-tx";
import { PERMIT2 } from "./recover-eth-spenders";

type Call = { id: string; to: string; data: string };
const changed =
  "Transaction differs from the review. Refresh and check the selected actions again.";
export function reviewedCalls(items: RecoverItem[], calls?: Call[]) {
  if (!items.length || !Array.isArray(calls) || calls.length !== items.length)
    throw new Error(changed);
  return items.map((item, i) => {
    if (
      !item.actionable ||
      !["approval", "permit2", "operator"].includes(item.kind) ||
      !/^0x[0-9a-f]{40}$/.test(item.account) ||
      item.account !== item.mint ||
      !/^0x[0-9a-f]{40}$/.test(item.spender ?? "")
    )
      throw new Error(changed);
    const expected = ethereumRevokeCall(item);
    const call = calls[i];
    if (
      call?.id !== item.id ||
      call.to !== expected.to ||
      call.data !== expected.data
    )
      throw new Error(changed);
    return expected;
  });
}

export function reviewedSolana(
  owner: string,
  items: RecoverItem[],
  encoded?: string[],
) {
  if (!Array.isArray(encoded) || !encoded.length) throw new Error(changed);
  const hash = Transaction.from(
    Buffer.from(encoded[0], "base64"),
  ).recentBlockhash;
  if (!hash) throw new Error(changed);
  const local = buildRecoverTransactions(owner, items, hash);
  if (
    local.length !== encoded.length ||
    local.some((tx, i) => tx !== encoded[i])
  )
    throw new Error(changed);
  return local;
}

export function permissionRead(item: RecoverItem, owner: string) {
  const addr = (address: string) => address.slice(2).padStart(64, "0");
  const args = addr(owner) + addr(item.spender!);
  if (item.kind === "permit2")
    return {
      to: PERMIT2,
      data:
        "0x927da105" + addr(owner) + addr(item.account) + addr(item.spender!),
    };
  if (item.tokenId)
    return {
      to: item.account,
      data: "0x081812fc" + BigInt(item.tokenId).toString(16).padStart(64, "0"),
    };
  return {
    to: item.account,
    data: (item.kind === "operator" ? "0xe985e9c5" : "0xdd62ed3e") + args,
  };
}
export function permissionValue(item: RecoverItem, result: unknown) {
  const length = item.kind === "permit2" ? 192 : 64;
  if (
    typeof result !== "string" ||
    !/^0x[0-9a-f]+$/i.test(result) ||
    result.length !== length + 2
  )
    throw new Error("Wallet could not verify this approval.");
  return BigInt(result.slice(0, 66));
}
