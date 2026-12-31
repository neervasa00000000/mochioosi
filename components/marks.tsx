import { BrandMascot } from "./brand-mascot";
import { useId } from "react";
import type { ChainId } from "@/lib/chains";

export function Coin({ chain }: { chain: ChainId }) {
  const gradient = useId();
  return (
    <svg viewBox="0 0 32 32" width="21" height="21" aria-hidden="true">
      {chain === "ethereum" ? (
        <>
          <circle cx="16" cy="16" r="16" fill="#627eea" />
          <path fill="#fff" d="M16 4 9 16l7 4zm0 18-7-4.5L16 28z" />
          <path fill="#bbc9ff" d="m16 4 7 12-7 4zm0 18 7-4.5L16 28z" />
        </>
      ) : chain === "bitcoin" ? (
        <>
          <circle cx="16" cy="16" r="16" fill="#f7931a" />
          <path
            transform="rotate(14 16 16)"
            fill="white"
            fillRule="evenodd"
            d="M9 8h4V5h2v3h2V5h2v3c6 1 6 6 3 7.5 4 1.5 4 8-3 8.5v3h-2v-3h-2v3h-2v-3H9v-2h2V10H9zm6 2.5v4c6 0 6-4 0-4zm0 6.5v4.5c7 0 7-4.5 0-4.5z"
          />
        </>
      ) : (
        <>
          <circle cx="16" cy="16" r="16" fill="#181820" />
          <linearGradient id={gradient} x1="0" x2=".25" y1="1" y2="0">
            <stop stopColor="#a455ff" />
            <stop offset="1" stopColor="#42ffd2" />
          </linearGradient>
          <path
            fill={`url(#${gradient})`}
            d="M10 8h16l-4 4H6zm-4 6h16l4 4H10zm4 6h16l-4 4H6z"
          />
        </>
      )}
    </svg>
  );
}

type FoxMood = "idle" | "loading" | "success" | "error";

export function Fox({
  mood = "idle",
  brand = false,
  large = false,
}: {
  mood?: FoxMood;
  brand?: boolean;
  large?: boolean;
}) {
  const size = brand ? "mochi-mark" : large ? "scout" : "scout-mini";
  return (
    <BrandMascot
      className={size + " mascot-" + mood}
      animated={brand || large}
    />
  );
}
