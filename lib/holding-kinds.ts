import type { ChainId } from "./chains";

export function holdingKinds(chain: ChainId) {
  return chain === "bitcoin" ? ["Runes", "BRC-20", "Inscriptions"] : ["NFTs"];
}

export function visibleHoldingKinds(chain: ChainId, filter: string) {
  if (filter === "native") return [];
  if (chain === "bitcoin") {
    if (filter === "nft") return ["Inscriptions"];
    if (filter === "token") return ["Runes", "BRC-20"];
    return holdingKinds(chain);
  }
  if (filter === "token") return [];
  return ["NFTs"];
}
