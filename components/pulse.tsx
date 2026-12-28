"use client";
import { useEffect, useState } from "react";
import type { Scan } from "@/lib/types";
import { short, quantity } from "@/lib/format";

type Snapshot = {
  balance: number;
  previous?: number;
  symbol: string;
  checked: string;
  label?: string;
};
type Snapshots = Record<string, Snapshot>;
export function Pulse({
  scan,
  wallets,
  open,
  remove,
}: {
  scan: Scan | null;
  wallets: { address: string; label: string }[];
  open: (address: string) => void;
  remove: (address: string) => void;
}) {
  const [snapshots, setSnapshots] = useState<Snapshots>({});
  useEffect(() => {
    try {
      const parsed = JSON.parse(
        localStorage.getItem("mochioosi:pulse") || "{}",
      );
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
        setSnapshots(parsed);
    } catch {
      /* A scan can start a fresh history. */
    }
  }, [wallets]);
  useEffect(() => {
    if (
      !scan ||
      scan.completeness.history === "Loading" ||
      !wallets.some((w) => w.address === scan.address)
    )
      return;
    const native = scan.assets.find((a) => a.kind === "native");
    if (!native) return;
    setSnapshots((old) => {
      if (old[scan.address]?.checked === scan.scannedAt) return old;
      const next = {
        ...old,
        [scan.address]: {
          balance: native.balance,
          previous: old[scan.address]?.balance,
          symbol: native.symbol,
          checked: scan.scannedAt,
          label: old[scan.address]?.label,
        },
      };
      try {
        localStorage.setItem("mochioosi:pulse", JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [scan, wallets]);
  if (scan || !wallets.length) return null;
  return (
    <section className="pulse" aria-label="Saved wallet dashboard">
      <h2>Your wallets</h2>
      <p>Native balance only · changes between your scans.</p>
      <ul>
        {wallets.map((wallet) => {
          const item = snapshots[wallet.address];
          const valid =
            item &&
            Number.isFinite(item.balance) &&
            typeof item.checked === "string";
          const change =
            valid && Number.isFinite(item.previous)
              ? item.balance - item.previous!
              : null;
          return (
            <li key={wallet.address}>
              <button type="button" onClick={() => open(wallet.address)}>
                <strong>{item?.label || wallet.label}</strong>
                <small>{short(wallet.address, 7)}</small>
              </button>
              <div>
                {valid ? (
                  <>
                    <span>
                      {quantity(item.balance)} {item.symbol}
                    </span>
                    <small>
                      {change === null
                        ? "First recorded scan"
                        : (change > 0 ? "+" : "") +
                          quantity(change) +
                          " " +
                          item.symbol +
                          " since previous scan"}
                    </small>
                    <small>
                      Last checked {new Date(item.checked).toLocaleString()}
                    </small>
                  </>
                ) : (
                  <small>Open to record a balance</small>
                )}
              </div>
              <button type="button" onClick={() => open(wallet.address)}>Refresh</button>
              <button
                type="button"
                onClick={() => {
                  const label = window.prompt(
                    "Wallet name",
                    item?.label || wallet.label,
                  );
                  if (!label?.trim()) return;
                  setSnapshots((old) => {
                    const next = {
                      ...old,
                      [wallet.address]: {
                        ...old[wallet.address],
                        label: label.trim().slice(0, 60),
                      },
                    };
                    try {
                      localStorage.setItem(
                        "mochioosi:pulse",
                        JSON.stringify(next),
                      );
                    } catch {}
                    return next;
                  });
                }}
              >
                Rename
              </button>
              <button type="button" onClick={() => {
                remove(wallet.address);
                setSnapshots(old => {
                  const next = { ...old }; delete next[wallet.address]; return next;
                });
              }} aria-label={"Remove " + (item?.label || wallet.label)}>Remove</button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
