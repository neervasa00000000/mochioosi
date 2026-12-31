"use client";

import { useEffect, useState } from "react";
import {
  isEthereumProvider,
  legacyWallets,
  type DetectedWallet,
} from "@/lib/ethereum-wallet";

/** Discovery is passive. Account access starts only after a wallet is chosen. */
export function useEthereumWallets(enabled = true) {
  const [wallets, setWallets] = useState<DetectedWallet[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let announced: DetectedWallet[] = [];
    const refresh = () =>
      setWallets(
        announced.length ? [...announced] : legacyWallets(window.ethereum),
      );
    function announce(event: Event) {
      const detail = (event as CustomEvent).detail;
      if (
        !isEthereumProvider(detail?.provider) ||
        typeof detail?.info?.name !== "string"
      )
        return;
      const name = detail.info.name
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "")
        .trim()
        .slice(0, 50);
      if (
        !name ||
        announced.some((item) => item.provider === detail.provider) ||
        announced.length >= 20
      )
        return;
      announced.push({ name, provider: detail.provider });
      refresh();
    }
    window.addEventListener("eip6963:announceProvider", announce);
    window.addEventListener("ethereum#initialized", refresh);
    window.addEventListener("focus", refresh);
    refresh();
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () => {
      window.removeEventListener("eip6963:announceProvider", announce);
      window.removeEventListener("ethereum#initialized", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled]);
  return wallets;
}
