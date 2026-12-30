"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MoreHorizontal, RefreshCw, X } from "lucide-react";
import type { Scan } from "@/lib/types";
import { detectChain } from "@/lib/address";
import { CHAINS } from "@/lib/chains";
import { Coin } from "./marks";
import { short, quantity } from "@/lib/format";

type Snapshot = {
  balance?: number;
  previous?: number;
  symbol?: string;
  checked?: string;
  label?: string;
};
type Snapshots = Record<string, Snapshot>;

export function Pulse({
  scan,
  wallets,
  open,
  remove,
  manage,
  rename,
}: {
  scan: Scan | null;
  wallets: { address: string; label: string }[];
  open: (address: string) => void;
  remove: (address: string) => void;
  manage: () => void;
  rename: (address: string, label: string) => void;
}) {
  const [snapshots, setSnapshots] = useState<Snapshots>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const parsed = JSON.parse(
        localStorage.getItem("mochioosi:pulse") || "{}",
      );
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
        setSnapshots(Object.fromEntries(Object.entries(parsed).filter(([, value]) =>
          value !== null && typeof value === "object" && !Array.isArray(value)
        ).map(([address, value]) => {
          const item = value as Record<string, unknown>;
          return [address, {
            balance: typeof item.balance === "number" ? item.balance : undefined,
            previous: typeof item.previous === "number" ? item.previous : undefined,
            symbol: typeof item.symbol === "string" ? item.symbol : undefined,
            checked: typeof item.checked === "string" ? item.checked : undefined,
            label: typeof item.label === "string" ? item.label : undefined,
          }];
        })));
    } catch {
      // A completed scan can start a fresh history.
    }
  }, [wallets]);

  useEffect(() => {
    if (
      !scan ||
      scan.completeness.history === "Loading" ||
      !wallets.some((wallet) => wallet.address === scan.address)
    )
      return;
    const native = scan.assets.find((asset) => asset.kind === "native");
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

  useEffect(() => {
    if (!editing) return;
    dialog.current?.showModal();
    nameField.current?.focus();
  }, [editing]);

  function saveName(event: FormEvent) {
    event.preventDefault();
    if (!editing || !name.trim()) return;
    try {
      rename(editing, name.trim().slice(0, 60));
      dialog.current?.close();
    } catch {
      setError("This browser could not save the wallet name.");
    }
  }

  if (scan || !wallets.length) return null;

  return (
    <section className="pulse" aria-label="Saved wallet dashboard">
      <div className="pulse-heading">
        <h2>Your wallets</h2>
        <p>Native balances · changes since your last scan</p>
        {wallets.length > 4 && (
          <button type="button" onClick={manage}>
            View all {wallets.length}
          </button>
        )}
      </div>
      <ul className="pulse-cards">
        {wallets.slice(0, 4).map((wallet) => {
          const item = snapshots[wallet.address];
          const chain = detectChain(wallet.address)!;
          const balance =
            typeof item?.balance === "number" && Number.isFinite(item.balance)
              ? item.balance
              : null;
          const change =
            balance !== null &&
            typeof item?.previous === "number" &&
            Number.isFinite(item.previous)
              ? balance - item.previous
              : null;
          const defaultLabels = [
            wallet.address,
            ...[4, 5, 6, 7, 8].map((length) => short(wallet.address, length)),
          ];
          const label = defaultLabels.includes(wallet.label)
            ? item?.label || wallet.label
            : wallet.label;
          const isAddress = [
            wallet.address,
            ...[4, 5, 6, 7, 8].map((length) => short(wallet.address, length)),
          ].includes(label);
          const title = isAddress ? short(wallet.address, 5) : label;
          const checked = item?.checked ? new Date(item.checked) : null;
          const validDate = checked && Number.isFinite(checked.getTime());
          return (
            <li className="pulse-card" key={wallet.address}>
              <button
                type="button"
                className="pulse-open"
                onClick={() => open(wallet.address)}
                aria-label={"Open and refresh " + title}
                title={wallet.address}
              >
                <span className="pulse-identity">
                  <Coin chain={chain} />
                  <strong>{title}</strong>
                </span>
                <span className="pulse-balance">
                  {balance === null
                    ? CHAINS[chain].name
                    : quantity(balance) +
                      " " +
                      (item?.symbol || CHAINS[chain].nativeSymbol)}
                  <small
                    className={
                      change && change > 0
                        ? "pulse-positive"
                        : change && change < 0
                          ? "pulse-negative"
                          : ""
                    }
                  >
                    {change === null
                      ? "First check"
                      : change === 0
                        ? "No change"
                        : (change > 0 ? "+" : "") + quantity(change)}
                  </small>
                </span>
                <span className="pulse-footer">
                  <time
                    dateTime={validDate ? checked.toISOString() : undefined}
                    title={
                      validDate
                        ? "Last checked " + checked.toLocaleString()
                        : "Not checked yet"
                    }
                  >
                    {validDate
                      ? "Checked " +
                        checked.toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })
                      : "Not checked yet"}
                  </time>
                  <span>
                    <RefreshCw size={12} /> Refresh
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="pulse-options"
                aria-label={"Options for " + title}
                onClick={() => {
                  setName(isAddress ? "" : label);
                  setError("");
                  setEditing(wallet.address);
                }}
              >
                <MoreHorizontal size={17} />
              </button>
            </li>
          );
        })}
      </ul>
      <dialog
        ref={dialog}
        className="native-dialog pulse-editor"
        aria-labelledby="wallet-settings-title"
        onClose={() => setEditing(null)}
      >
        <form className="dialog-body" onSubmit={saveName}>
          <button
            type="button"
            className="modal-close icon-button"
            aria-label="Close wallet settings"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
          <h2 id="wallet-settings-title">Wallet settings</h2>
          <p className="mono">{editing ? short(editing, 10) : ""}</p>
          <label>
            Wallet name
            <input
              ref={nameField}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              placeholder="e.g. Trading wallet"
              required
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="pulse-editor-actions">
            <button type="submit" className="primary-button">
              Save name
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                if (!editing) return;
                remove(editing);
                setSnapshots((old) => {
                  const next = { ...old };
                  delete next[editing];
                  return next;
                });
                dialog.current?.close();
              }}
            >
              Remove wallet
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
