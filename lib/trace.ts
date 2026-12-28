import type { ChainId } from "./chains";
import type { Activity } from "./types";
import type { Leg } from "./flows";

const ETH_ZERO = "0x0000000000000000000000000000000000000000";
const SOL_SYSTEM = "11111111111111111111111111111111";

export function terminalAddress(chain: ChainId, address: string) {
  if (chain === "ethereum") return [ETH_ZERO, "0x000000000000000000000000000000000000dead"].includes(address.toLowerCase());
  if (chain === "solana") return address === SOL_SYSTEM;
  return false;
}

export function terminalLabel(chain: ChainId, address: string) {
  if (!terminalAddress(chain, address)) return "";
  return chain === "ethereum" ? (address.toLowerCase() === ETH_ZERO ? "the zero address" : "the burn address") : "the system program";
}

export function outgoingAfter(
  legs: Leg[],
  from: string,
  mint: string,
  after: number | null,
  min = 0,
) {
  return legs
    .filter(
      (leg) =>
        leg.source === from &&
        leg.destination !== from &&
        leg.mint === mint &&
        leg.amount >= min &&
        after !== null &&
        leg.time !== null &&
        leg.time > after,
    )
    .sort(
      (a, b) =>
        (a.time ?? Number.MAX_SAFE_INTEGER) -
          (b.time ?? Number.MAX_SAFE_INTEGER) || b.amount - a.amount,
    );
}

export function seedTransfer(legs: Leg[], focus: string, mint = "") {
  return legs
    .filter((leg) => leg.source === focus && (!mint || leg.mint === mint))
    .sort((a, b) => (b.time ?? 0) - (a.time ?? 0))[0];
}

export function spendsOutput(previous: Leg, next: Leg, activities: Activity[]) {
  return Boolean(previous.outpoints?.length &&
    activities.find(tx => tx.signature === next.signature)?.spentOutpoints?.some(point => previous.outpoints!.includes(point)));
}
