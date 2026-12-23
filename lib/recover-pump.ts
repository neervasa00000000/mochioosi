import { rpc } from "./rpc";
import {
  PUMP_AMM_PROGRAM,
  PUMP_PROGRAM,
  type RecoverItem,
} from "./recover-classify";
import { parsePumpAccumulator, pumpAddresses } from "./recover-pump-ix";

type AccountInfo = {
  lamports: number;
  owner: string;
  data: [string, string];
};

async function loadAccumulator(wallet: string, programId: string) {
  const addresses = pumpAddresses(wallet, programId);
  const info = await rpc<{ value: AccountInfo | null }>("getAccountInfo", [
    addresses.account,
    { encoding: "base64", commitment: "confirmed" },
  ]);
  if (!info.value || info.value.owner !== programId) return null;
  const parsed = parsePumpAccumulator(
    Buffer.from(info.value.data[0], "base64"),
    programId === PUMP_PROGRAM,
  );
  if (!parsed) return null;
  return {
    programId,
    account: addresses.account,
    lamports: info.value.lamports,
    ...parsed,
  };
}

function itemFromPump(
  row: NonNullable<Awaited<ReturnType<typeof loadAccumulator>>>,
): RecoverItem {
  const cashback = Number(row.cashbackLamports) / 1e9;
  const rent = row.lamports / 1e9;
  const rewardsLeft =
    row.unclaimedTokens > 0n ||
    row.stableCashback > 0n ||
    (row.programId === PUMP_AMM_PROGRAM && row.cashbackLamports > 0n);
  const canClaimSol =
    row.programId === PUMP_PROGRAM && row.cashbackLamports > 0n;
  const canClose = !rewardsLeft;
  const venue = row.programId === PUMP_PROGRAM ? "Pump.fun" : "PumpSwap";
  return {
    id: "pump-claim:" + row.account,
    kind: "pump-claim",
    account: row.account,
    programId: row.programId,
    lamports: row.lamports,
    reclaimSol: (canClaimSol ? cashback : 0) + (canClose ? rent : 0),
    tokenAmount: String(cashback),
    closeable: canClose,
    actionable: canClaimSol || canClose,
    detail: canClose
      ? venue +
        " reward account can be closed. Cashback and the rent deposit return to the wallet."
      : canClaimSol
        ? venue +
          " cashback can be claimed now. Token incentives still on the account keep it open."
        : venue +
          " still has unclaimed rewards mochioosi cannot collect in this pass, so the account stays open.",
  };
}

export async function pumpItems(wallet: string, warnings: string[]) {
  const items: RecoverItem[] = [];
  for (const programId of [PUMP_PROGRAM, PUMP_AMM_PROGRAM]) {
    try {
      const row = await loadAccumulator(wallet, programId);
      if (!row) continue;
      items.push(itemFromPump(row));
    } catch {
      warnings.push(
        "A Pump.fun reward account could not be read. Other recover items are still shown.",
      );
    }
  }
  return items;
}
