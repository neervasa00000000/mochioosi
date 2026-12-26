import type { RecoverItem } from "./recover-classify";

export function solAmount(value: number) {
  return value.toLocaleString("en-US", { maximumFractionDigits: 9 }) + " SOL";
}

export function estimatedUsd(sol: number, price: number | null) {
  if (!price || price <= 0 || !Number.isFinite(price)) return "USD unavailable";
  const value = sol * price;
  if (value > 0 && value < 0.01) return "<$0.01";
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

// Closing an account already releases all its rent and removes its delegate.
function closes(item: RecoverItem) {
  return ["burn", "close", "unwrap"].includes(item.kind);
}

export function selectActions(
  items: RecoverItem[],
  current: string[],
  ids: string[],
  checked: boolean,
) {
  const selected = new Set(current);
  const added = items.filter(
    (item) => item.actionable && ids.includes(item.id),
  );
  for (const item of added) {
    if (!checked) {
      selected.delete(item.id);
      continue;
    }
    for (const other of items) {
      if (other.account === item.account && (closes(item) || closes(other)))
        selected.delete(other.id);
    }
    selected.add(item.id);
  }
  return [...selected];
}

// Compare the reviewed amounts and destinations with the fresh server report.
export function actionSnapshot(item: RecoverItem) {
  return JSON.stringify([
    item.id,
    item.kind,
    item.spender,
    item.tokenId,
    item.allowance,
    item.unlimited,
    item.account,
    item.mint,
    item.programId,
    item.rawAmount,
    item.lamports,
    item.decimals,
    item.delegate,
    item.reclaimSol,
    item.closeable,
    item.tokenAmount,
  ]);
}
