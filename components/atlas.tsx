"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity as ActivityIcon,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Compass,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Info,
  Layers3,
  LoaderCircle,
  Network as NetworkIcon,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { buildNetwork, sharedFunderEvidence } from "@/lib/intelligence";
import { addressError, detectChain, validAddress } from "@/lib/address";
import {
  CHAINS,
  explorerAddressUrl,
  explorerTxUrl,
} from "@/lib/chains";
import { quantity, relativeTime, short, usd } from "@/lib/format";
import type { Activity, HistoryPage, Scan } from "@/lib/types";
import { RecoverPanel } from "./recover";

const Network = dynamic(
  () => import("./network").then((module) => module.Network),
  {
    ssr: false,
    loading: () => (
      <div className="network-placeholder">
        <LoaderCircle className="spin" size={16} />
        <span>Preparing network…</span>
      </div>
    ),
  },
);

type Tab = "overview" | "network" | "assets" | "activity" | "recover";
type Saved = { address: string; label: string };

export function Atlas() {
  const [scan, setScan] = useState<Scan | null>(null);
  const [input, setInput] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [selected, setSelected] = useState("");
  const [showServices, setShowServices] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expanding, setExpanding] = useState(false);
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [copied, setCopied] = useState(false);
  const [activityFilter, setActivityFilter] = useState("all");
  const [expandedAddresses, setExpandedAddresses] = useState<string[]>([]);
  const [assetFilter, setAssetFilter] = useState("all");
  const [assetQuery, setAssetQuery] = useState("");

  const controller = useRef<AbortController | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);

  const busy = loading || expanding || paging;
  const node =
    scan?.nodes.find((item) => item.address === selected) ?? scan?.nodes[0];
  const quoted =
    scan?.assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0) ?? 0;
  const pricedCount =
    scan?.assets.filter((asset) => asset.value !== null).length ?? 0;
  const candidates =
    scan?.nodes.filter(
      (item) => item.role !== "origin" && item.role !== "service",
    ).length ?? 0;
  const inspected = scan?.activities.length ?? 0;
  const shownNodes =
    scan?.nodes.filter((item) => showServices || item.role !== "service") ?? [];
  const isSaved = Boolean(
    scan && saved.some((item) => item.address === scan.address),
  );

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem("mochioosi:saved") ??
          localStorage.getItem("wallet-atlas:saved") ??
          "[]",
      );
      if (Array.isArray(stored)) {
        setSaved(
          stored
            .filter(
              (item) =>
                typeof item?.label === "string" && validAddress(item?.address),
            )
            .slice(0, 20),
        );
      }
    } catch {
      /* A fresh browser can start without saved addresses. */
    }
    return () => controller.current?.abort();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (helpOpen) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [helpOpen]);

  async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
    const response = await fetch(path, { signal });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "The request could not be completed.");
    }
    return payload;
  }

  async function investigate(address: string) {
    address = address.trim();
    if (!validAddress(address)) {
      setError(addressError());
      return;
    }
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setLoading(true);
    setError("");
    try {
      const result = await request<Scan>(
        "/api/scan?address=" + encodeURIComponent(address),
        abort.signal,
      );
      if (abort.signal.aborted) return;
      setScan(result);
      setSelected(address);
      setExpandedAddresses([]);
      setActivityFilter("all");
      setAssetFilter("all");
      setAssetQuery("");
      setTab("overview");
      setInput(address);
    } catch (cause) {
      if (!abort.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Scan failed.");
      }
    } finally {
      if (!abort.signal.aborted) setLoading(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void investigate(input);
  }

  async function expand() {
    if (!node || busy || expandedAddresses.includes(node.address)) return;
    if (!scan || scan.mode !== "live") {
      setNotice("Scan a live address to trace counterparties.");
      return;
    }
    setExpanding(true);
    setError("");
    const abort = new AbortController();
    controller.current = abort;
    try {
      const next = await request<Scan>(
        "/api/scan?address=" + encodeURIComponent(node.address),
        abort.signal,
      );
      setScan((previous) => {
        if (!previous) return previous;
        const byAddress = new Map(
          previous.nodes.map((item) => [item.address, item]),
        );
        for (const item of next.nodes) {
          const old = byAddress.get(item.address);
          if (!old) {
            byAddress.set(item.address, {
              ...item,
              role: item.role === "origin" ? "unverified" : item.role,
              label: "Connected address",
            });
          }
        }
        const byEdge = new Map(previous.edges.map((item) => [item.id, item]));
        for (const edge of next.edges) {
          const old = byEdge.get(edge.id);
          if (!old) {
            byEdge.set(edge.id, edge);
          } else {
            const signatures = [
              ...new Set([...old.signatures, ...edge.signatures]),
            ];
            byEdge.set(edge.id, {
              ...edge,
              sol: Math.max(edge.sol, old.sol),
              signatures,
              count: signatures.length,
            });
          }
        }
        const nodes = [...byAddress.values()].slice(0, 48);
        const ids = new Set(nodes.map((item) => item.address));
        const edges = [...byEdge.values()].filter(
          (item) => ids.has(item.source) && ids.has(item.target),
        );
        return {
          ...previous,
          nodes: sharedFunderEvidence(nodes, edges),
          warnings: [
            ...new Set([
              ...previous.warnings,
              ...next.warnings.map((w) => short(next.address) + ": " + w),
            ]),
          ],
        };
      });
      setExpandedAddresses((previous) => [...previous, node.address]);
      setNotice("Added recent connections for " + short(node.address) + ".");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Expansion failed.");
    } finally {
      setExpanding(false);
    }
  }

  async function loadMore() {
    if (!scan?.nextCursor || busy) return;
    const current = scan;
    setPaging(true);
    setError("");
    try {
      const page = await request<HistoryPage>(
        "/api/transactions?address=" +
          current.address +
          "&before=" +
          current.nextCursor,
      );
      setScan((previous) => {
        if (!previous) return previous;
        const activities = [
          ...new Map(
            [...previous.activities, ...page.activities].map((item) => [
              item.signature,
              item,
            ]),
          ).values(),
        ];
        const roles = Object.fromEntries(
          previous.nodes
            .filter((item) => item.role !== "origin")
            .map((item) => [item.address, item.role]),
        ) as Record<string, "wallet" | "service" | "unverified">;
        const chain = CHAINS[previous.chain];
        const network = buildNetwork(
          previous.address,
          activities,
          roles,
          false,
          chain.nativeMint,
          chain.dust,
        );
        const existingNodes = new Map(
          previous.nodes.map((item) => [item.address, item]),
        );
        for (const item of network.nodes) existingNodes.set(item.address, item);
        const existingEdges = new Map(
          previous.edges.map((item) => [item.id, item]),
        );
        for (const edge of network.edges) existingEdges.set(edge.id, edge);
        return {
          ...previous,
          activities,
          nodes: [...existingNodes.values()],
          edges: [...existingEdges.values()],
          nextCursor: page.nextCursor,
          oldestReached: page.oldestReached,
          warnings: [...new Set([...previous.warnings, ...page.warnings])],
        };
      });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "History could not load.",
      );
    } finally {
      setPaging(false);
    }
  }

  function reset() {
    if (busy) return;
    setScan(null);
    setSelected("");
    setExpandedAddresses([]);
    setInput("");
    setError("");
    setTab("overview");
  }

  function toggleSave() {
    if (!scan || scan.mode !== "live") {
      setNotice("Scan a live wallet to save its address.");
      return;
    }
    const next = isSaved
      ? saved.filter((item) => item.address !== scan.address)
      : [
          ...saved,
          { address: scan.address, label: short(scan.address, 6) },
        ].slice(-20);
    try {
      localStorage.setItem("mochioosi:saved", JSON.stringify(next));
      setSaved(next);
      setNotice(
        isSaved
          ? "Removed from saved addresses."
          : "Address saved in this browser.",
      );
    } catch {
      setNotice("This browser could not save the address.");
    }
  }

  function removeSaved(address: string) {
    const next = saved.filter((item) => item.address !== address);
    try {
      localStorage.setItem("mochioosi:saved", JSON.stringify(next));
      setSaved(next);
    } catch {
      setNotice("This browser could not update saved addresses.");
    }
  }

  async function copyAddress(address: string) {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice("Copy the full address from the evidence panel.");
    }
  }

  function exportScan() {
    if (!scan) return;
    const blob = new Blob([JSON.stringify(scan, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "mochioosi-" + scan.address.slice(0, 8) + ".json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const filteredActivities = useMemo(
    () =>
      (scan?.activities ?? []).filter(
        (item) =>
          activityFilter === "all" ||
          item.kind === activityFilter ||
          item.status === activityFilter,
      ),
    [scan, activityFilter],
  );

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    return (scan?.assets ?? []).filter((item) => {
      if (assetFilter !== "all" && item.kind !== assetFilter) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.mint.toLowerCase().includes(q)
      );
    });
  }, [scan, assetFilter, assetQuery]);

  const topCounterparties = useMemo(
    () =>
      (scan?.nodes ?? [])
        .filter((item) => item.role !== "origin" && item.role !== "service")
        .slice()
        .sort((a, b) => b.transactionCount - a.transactionCount)
        .slice(0, 6),
    [scan],
  );

  const selectedSignatures = new Set(
    node?.evidence.flatMap((item) => item.signatures) ?? [],
  );
  const selectedActivity = (scan?.activities ?? []).filter((item) =>
    selectedSignatures.has(item.signature),
  );

  const detectedChain = detectChain(input);
  const chainInfo = CHAINS[scan?.chain ?? detectedChain ?? "solana"];
  const searchChainLabel = detectedChain
    ? CHAINS[detectedChain].name
    : "Auto";

  const isOutsideDialog = (event: React.PointerEvent<HTMLDialogElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  const recoverLabel =
    scan?.chain === "ethereum"
      ? "Revoke"
      : scan?.chain === "bitcoin"
        ? "Recover"
        : "Get SOL back";

  return (
    <div className="workbench-shell">
      {/* Left Command Rail */}
      <aside className="command-rail" aria-label="Wallet command rail">
        <div className="rail-brand">
          <a
            className="wordmark"
            href="/"
            aria-label="mochioosi home"
            onClick={(event) => {
              if (scan) {
                event.preventDefault();
                reset();
              }
            }}
          >
            <span className="logo-mark" aria-hidden="true">
              <span className="logo-dot" />
            </span>
            <span>mochioosi</span>
          </a>
          <button
            type="button"
            className="rail-help-btn"
            onClick={() => setHelpOpen(true)}
            aria-label="How mochioosi works"
            title="How mochioosi works"
          >
            <HelpCircle size={16} />
          </button>
        </div>

        <form className="rail-search" onSubmit={submit}>
          <div className="rail-search-head">
            <label htmlFor="wallet-address">Address</label>
            <span
              className={"rail-chain-tag" + (detectedChain ? " active" : "")}
            >
              {searchChainLabel}
            </span>
          </div>
          <div className="rail-input-wrap">
            <Search size={15} className="rail-search-icon" />
            <input
              id="wallet-address"
              placeholder="SOL, BTC, or ETH address…"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              spellCheck={false}
              autoComplete="off"
              disabled={busy}
            />
            {input && !busy && (
              <button
                type="button"
                className="rail-clear-btn"
                aria-label="Clear address"
                onClick={() => setInput("")}
              >
                <X size={13} />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="rail-scan-btn"
            disabled={busy || !input.trim()}
          >
            {loading ? (
              <LoaderCircle className="spin" size={14} />
            ) : (
              <ArrowRight size={14} />
            )}
            <span>{loading ? "Scanning…" : "Scan address"}</span>
          </button>
        </form>

        {scan && (
          <nav className="rail-nav" aria-label="Workspace views">
            <div className="rail-section-label">Workspace</div>
            <div
              role="tablist"
              aria-orientation="vertical"
              className="rail-tablist"
              onKeyDown={(event) => {
                if (
                  !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)
                )
                  return;
                event.preventDefault();
                const tabs: Tab[] = [
                  "overview",
                  "network",
                  "assets",
                  "activity",
                  "recover",
                ];
                const current = tabs.indexOf(tab);
                const index =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? tabs.length - 1
                      : (current +
                          (event.key === "ArrowDown" ? 1 : tabs.length - 1)) %
                        tabs.length;
                setTab(tabs[index]);
                event.currentTarget
                  .querySelectorAll<HTMLButtonElement>('[role="tab"]')
                  [index]?.focus();
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === "overview"}
                tabIndex={tab === "overview" ? 0 : -1}
                onClick={() => setTab("overview")}
              >
                <Compass size={15} />
                <span>Overview</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "network"}
                tabIndex={tab === "network" ? 0 : -1}
                onClick={() => setTab("network")}
              >
                <NetworkIcon size={15} />
                <span>Connections</span>
                <span className="rail-pill">{candidates}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "assets"}
                tabIndex={tab === "assets" ? 0 : -1}
                onClick={() => setTab("assets")}
              >
                <Layers3 size={15} />
                <span>Assets</span>
                <span className="rail-pill">{scan.assets.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "activity"}
                tabIndex={tab === "activity" ? 0 : -1}
                onClick={() => setTab("activity")}
              >
                <ActivityIcon size={15} />
                <span>Activity</span>
                <span className="rail-pill">{inspected}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "recover"}
                tabIndex={tab === "recover" ? 0 : -1}
                onClick={() => setTab("recover")}
              >
                <Unlock size={15} />
                <span>{recoverLabel}</span>
              </button>
            </div>
          </nav>
        )}

        <div className="rail-saved">
          <div className="rail-section-label">
            Saved wallets {saved.length ? `(${saved.length})` : ""}
          </div>
          {saved.length > 0 ? (
            <ul className="rail-saved-list">
              {saved.map((item) => (
                <li
                  key={item.address}
                  className={
                    scan?.address === item.address ? "active-saved" : ""
                  }
                >
                  <button
                    type="button"
                    className="rail-saved-open"
                    disabled={busy}
                    onClick={() => void investigate(item.address)}
                  >
                    <Wallet size={13} />
                    <span className="mono">{item.label}</span>
                  </button>
                  <button
                    type="button"
                    className="rail-saved-del"
                    onClick={() => removeSaved(item.address)}
                    aria-label={"Remove " + item.label}
                    title="Remove"
                  >
                    <Trash2 size={12} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rail-saved-empty">
              Saved addresses appear here for 1-click re-scanning.
            </p>
          )}
        </div>

        <div className="rail-footer">
          <span>
            <ShieldCheck size={13} />
            Keys stay in wallet
          </span>
          <span className="rail-maker">by neervasa00000000</span>
        </div>
      </aside>

      {/* Main Workspace Canvas */}
      <main className="workspace-canvas">
        <div aria-live="polite">
          {loading && (
            <div className="canvas-banner loading">
              <LoaderCircle className="spin" size={15} />
              <span>
                Reading balances, transactions, and counterparties…
              </span>
            </div>
          )}
        </div>

        {error && (
          <div className="canvas-banner error" role="alert">
            <Info size={16} />
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {!scan && !loading && (
          <div className="launchpad">
            <header className="launchpad-head">
              <span className="eyebrow">SOLANA · BITCOIN · ETHEREUM</span>
              <h1>Forensic wallet reader &amp; cleanup workbench.</h1>
              <p>
                Paste any public address in the left rail to inspect its real
                holdings, trace signature-backed counterparties, and reclaim
                locked SOL or clear Ethereum approvals.
              </p>
            </header>

            <section
              className="pipeline-strip"
              aria-label="How a scan works"
            >
              <div className="pipeline-step">
                <span className="step-index">01</span>
                <div>
                  <strong>Read Public Ledger</strong>
                  <p>
                    Fetches native balances, tokens, NFTs, and recent
                    transactions without ever asking for a private key.
                  </p>
                </div>
              </div>
              <div className="pipeline-step">
                <span className="step-index">02</span>
                <div>
                  <strong>Verify Evidence</strong>
                  <p>
                    Maps direct transfers and co-signers with clickable
                    signatures and 1-hop expansion.
                  </p>
                </div>
              </div>
              <div className="pipeline-step">
                <span className="step-index">03</span>
                <div>
                  <strong>Recover or Revoke</strong>
                  <p>
                    Close empty SOL accounts, unwrap wSOL, claim Pump.fun
                    cashback, or revoke live Ethereum approvals.
                  </p>
                </div>
              </div>
            </section>

            <section className="chain-matrix" aria-label="Supported chains">
              <div className="chain-cell">
                <span className="chain-tag">SOL</span>
                <strong>Solana</strong>
                <p>
                  Balances, SPL tokens, NFTs, connection graph, and SOL rent /
                  wSOL / delegate / Pump.fun recovery.
                </p>
              </div>
              <div className="chain-cell">
                <span className="chain-tag">ETH</span>
                <strong>Ethereum</strong>
                <p>
                  ETH &amp; ERC-20 holdings, connection graph, and ERC-20 /
                  NFT / Permit2 approval revocation.
                </p>
              </div>
              <div className="chain-cell">
                <span className="chain-tag">BTC</span>
                <strong>Bitcoin</strong>
                <p>
                  UTXO balance, recent transfer activity, and counterparty
                  inspection.
                </p>
              </div>
            </section>
          </div>
        )}

        {scan && (
          <div className="workspace-inner">
            {/* Sticky Wallet Identity Header */}
            <header className="wallet-bar">
              <div className="wallet-bar-left">
                <span className="chain-badge">{chainInfo.name}</span>
                <div className="wallet-bar-addr">
                  <span className="mono">{short(scan.address, 8)}</span>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => void copyAddress(scan.address)}
                    aria-label="Copy starting address"
                    title="Copy full address"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>
                <span className="wallet-bar-time">
                  Scanned{" "}
                  {new Date(scan.scannedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <div className="wallet-bar-actions">
                <button
                  type="button"
                  className={"secondary-button" + (isSaved ? " active" : "")}
                  onClick={toggleSave}
                >
                  <Bookmark size={14} />
                  <span>{isSaved ? "Saved" : "Save"}</span>
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={exportScan}
                >
                  <Download size={14} />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={reset}
                  disabled={busy}
                >
                  <RotateCcw size={14} />
                  <span>Reset</span>
                </button>
              </div>
            </header>

            {tab === "overview" && (
              <div className="overview-view">
                <section className="kpi-strip" aria-label="Scan summary">
                  <div className="kpi-box">
                    <span className="kpi-label">Priced balance</span>
                    <strong className="mono">
                      {pricedCount ? usd(quoted) : "Unpriced"}
                    </strong>
                    <span className="kpi-sub">
                      {pricedCount} of {scan.assets.length} assets priced
                    </span>
                  </div>
                  <div className="kpi-box">
                    <span className="kpi-label">Connections</span>
                    <strong className="mono">{candidates}</strong>
                    <span className="kpi-sub">
                      {expandedAddresses.length
                        ? `${expandedAddresses.length} expanded`
                        : "1-hop observed"}
                    </span>
                  </div>
                  <div className="kpi-box">
                    <span className="kpi-label">Transactions</span>
                    <strong className="mono">{inspected}</strong>
                    <span className="kpi-sub">
                      {scan.oldestReached
                        ? "End of history"
                        : "Older pages available"}
                    </span>
                  </div>
                </section>

                <div className="overview-grid">
                  <div className="overview-main">
                    {/* Top Holdings */}
                    <section className="panel-card">
                      <div className="panel-heading">
                        <div>
                          <h2>Top holdings</h2>
                          <p>Highest-value and native assets in this scan.</p>
                        </div>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => setTab("assets")}
                        >
                          <span>All {scan.assets.length} assets</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                      <div className="mini-list">
                        {scan.assets.slice(0, 5).map((asset) => (
                          <div key={asset.mint} className="mini-row">
                            <div className="asset-name">
                              <span className={"asset-avatar " + asset.kind}>
                                {asset.symbol.slice(0, 1)}
                              </span>
                              <div>
                                <strong>{asset.name}</strong>
                                <span>{asset.symbol}</span>
                              </div>
                            </div>
                            <div className="mini-row-right">
                              <strong className="mono">
                                {usd(asset.value)}
                              </strong>
                              <span className="mono">
                                {quantity(asset.balance)} {asset.symbol}
                              </span>
                            </div>
                          </div>
                        ))}
                        {scan.assets.length === 0 && (
                          <p className="empty-message">No assets found.</p>
                        )}
                      </div>
                    </section>

                    {/* Recent Activity */}
                    <section className="panel-card">
                      <div className="panel-heading">
                        <div>
                          <h2>Recent activity</h2>
                          <p>Latest transfers and swaps.</p>
                        </div>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => setTab("activity")}
                        >
                          <span>All {inspected} txs</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                      <ActivityTable
                        activities={scan.activities.slice(0, 5)}
                        address={scan.address}
                        example={false}
                        chain={scan.chain}
                      />
                    </section>
                  </div>

                  <div className="overview-side">
                    {/* Top Counterparties */}
                    <section className="panel-card">
                      <div className="panel-heading">
                        <div>
                          <h2>Top counterparties</h2>
                          <p>Click any address to inspect evidence.</p>
                        </div>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => setTab("network")}
                        >
                          <span>Graph</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                      <div className="mini-list">
                        {topCounterparties.map((cp) => (
                          <button
                            key={cp.address}
                            type="button"
                            className="mini-row clickable"
                            onClick={() => {
                              setSelected(cp.address);
                              setTab("network");
                            }}
                          >
                            <div>
                              <strong className="mono">
                                {short(cp.address, 6)}
                              </strong>
                              <span>
                                {cp.evidence[0]?.label ?? "Observed connection"}
                              </span>
                            </div>
                            <div className="mini-row-right">
                              <strong className="mono">
                                {cp.transactionCount} txs
                              </strong>
                              <span>{relativeTime(cp.lastSeen)}</span>
                            </div>
                          </button>
                        ))}
                        {topCounterparties.length === 0 && (
                          <p className="empty-message">
                            No counterparties in this page.
                          </p>
                        )}
                      </div>
                    </section>

                    {/* Action Callout for Solana / Ethereum */}
                    {scan.chain !== "bitcoin" && (
                      <section className="panel-card action-callout">
                        <h2>
                          {scan.chain === "ethereum"
                            ? "Review live approvals"
                            : "Reclaim locked SOL"}
                        </h2>
                        <p>
                          {scan.chain === "ethereum"
                            ? "Check ERC-20, NFT, and Permit2 allowances and revoke spenders from your connected wallet."
                            : "Scan for empty token accounts, wrapped SOL, idle stake, and Pump.fun cashback."}
                        </p>
                        <button
                          type="button"
                          className="primary-button"
                          onClick={() => setTab("recover")}
                        >
                          <Unlock size={14} />
                          <span>Open {recoverLabel}</span>
                        </button>
                      </section>
                    )}

                    {/* Coverage */}
                    <details className="coverage">
                      <summary>
                        <Info size={14} />
                        <span>Scan coverage</span>
                        {scan.warnings.length > 0 && (
                          <span className="coverage-badge warn">
                            {scan.warnings.length} notices
                          </span>
                        )}
                      </summary>
                      <div className="coverage-body">
                        {Object.entries(scan.completeness).map(
                          ([key, value]) => (
                            <p key={key}>
                              <strong>
                                {key.charAt(0).toUpperCase() + key.slice(1)}.
                              </strong>{" "}
                              {value}
                            </p>
                          ),
                        )}
                        {scan.warnings.map((warning) => (
                          <p className="warning" key={warning}>
                            {warning}
                          </p>
                        ))}
                      </div>
                    </details>
                  </div>
                </div>
              </div>
            )}

            {tab === "network" && (
              <div className="network-view">
                <section
                  className="network-layout"
                  aria-label="Wallet network"
                >
                  <div className="graph-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Connections graph</h2>
                        <p>
                          Select any node to inspect its signatures and net
                          flow.
                        </p>
                      </div>
                      <label className="toggle-label">
                        <input
                          type="checkbox"
                          checked={showServices}
                          onChange={(event) =>
                            setShowServices(event.target.checked)
                          }
                        />
                        <span>Show service accounts</span>
                      </label>
                    </div>
                    <Network
                      nodes={scan.nodes}
                      edges={scan.edges}
                      selected={selected}
                      showServices={showServices}
                      onSelect={setSelected}
                    />
                    <div className="graph-legend">
                      <span>
                        <i className="legend-origin" />
                        Starting wallet
                      </span>
                      <span>
                        <i className="legend-wallet" />
                        Connected address
                      </span>
                      <span>
                        <i className="legend-signer" />
                        Co-signing link
                      </span>
                      <span className="drag-hint">
                        Drag to pan · Scroll to zoom
                      </span>
                    </div>
                  </div>

                  <aside
                    className="evidence-panel"
                    aria-label="Selected address evidence"
                  >
                    <div className="evidence-header">
                      <h2 className="mono">
                        {node ? short(node.address, 6) : "Choose an address"}
                      </h2>
                      <span className="role-label">
                        {node?.role === "origin"
                          ? "Starting point"
                          : node?.role === "service"
                            ? "Service / program account"
                            : node?.role === "wallet"
                              ? scan.chain === "solana"
                                ? "System-owned account · identity unverified"
                                : "Externally owned account · identity unverified"
                              : "Account type unverified"}
                      </span>
                    </div>

                    {node && (
                      <button
                        type="button"
                        className="full-address"
                        onClick={() => void copyAddress(node.address)}
                        title="Copy full address"
                      >
                        <span>{node.address}</span>
                        <Copy size={12} />
                      </button>
                    )}

                    <div className="evidence-list">
                      {node?.evidence.length ? (
                        node.evidence.map((item, index) => (
                          <div
                            className="evidence-item"
                            key={item.type + index}
                          >
                            <span className="evidence-check">
                              <Check size={13} />
                            </span>
                            <div>
                              <strong>{item.label}</strong>
                              <p>{item.detail}</p>
                              <div className="evidence-links">
                                {item.signatures
                                  .slice(0, 3)
                                  .map((signature) => (
                                    <a
                                      key={signature}
                                      href={explorerTxUrl(
                                        scan.chain,
                                        signature,
                                      )}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      {short(signature)}
                                      <ExternalLink size={10} />
                                    </a>
                                  ))}
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="muted evidence-empty">
                          {node?.role === "origin"
                            ? "Select a connected address on the graph or table to inspect the signatures."
                            : "No transfer evidence was recorded for this address."}
                        </p>
                      )}
                    </div>

                    {node?.role !== "origin" && (
                      <div className="evidence-flow">
                        <div>
                          <span>
                            Sent to{" "}
                            {short(node?.referenceAddress ?? scan.address)}
                          </span>
                          <strong className="mono">
                            {quantity(node?.sentSol ?? 0)} {scan.nativeSymbol}
                          </strong>
                        </div>
                        <div>
                          <span>
                            Received from{" "}
                            {short(node?.referenceAddress ?? scan.address)}
                          </span>
                          <strong className="mono">
                            {quantity(node?.receivedSol ?? 0)}{" "}
                            {scan.nativeSymbol}
                          </strong>
                        </div>
                      </div>
                    )}

                    {node &&
                      node.role !== "origin" &&
                      node.role !== "service" && (
                        <button
                          type="button"
                          className="expand-button"
                          onClick={expand}
                          disabled={
                            busy ||
                            expandedAddresses.includes(node.address) ||
                            scan.nodes.length >= 48
                          }
                        >
                          {expanding ? (
                            <LoaderCircle className="spin" size={15} />
                          ) : (
                            <Plus size={15} />
                          )}
                          <span>
                            {expandedAddresses.includes(node.address)
                              ? "Address expanded"
                              : expanding
                                ? "Tracing connections…"
                                : "Expand this address"}
                          </span>
                          <ArrowRight size={14} />
                        </button>
                      )}

                    {scan.mode === "live" && node && (
                      <a
                        className="explorer-link"
                        href={explorerAddressUrl(scan.chain, node.address)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span>View on {chainInfo.explorerName}</span>
                        <ArrowUpRight size={13} />
                      </a>
                    )}

                    <p className="evidence-footnote">
                      <Info size={13} />
                      <span>
                        A connection is observed activity, not proof of
                        ownership.
                      </span>
                    </p>
                  </aside>
                </section>

                {selectedActivity.length > 0 && (
                  <details className="coverage" open>
                    <summary>
                      <span>Transactions supporting this connection</span>
                      <span className="coverage-badge mono">
                        {selectedActivity.length}
                      </span>
                    </summary>
                    <ActivityTable
                      activities={selectedActivity}
                      address={scan.address}
                      example={false}
                      chain={scan.chain}
                    />
                  </details>
                )}

                <section className="connections-table panel-card">
                  <div className="panel-heading">
                    <div>
                      <h2>Connected addresses</h2>
                      <p>Select a row to inspect the evidence.</p>
                    </div>
                    <span className="subtle-counter mono">
                      {shownNodes.length - 1} shown
                    </span>
                  </div>
                  <div
                    className="table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Connected addresses"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>Address</th>
                          <th>Observed relationship</th>
                          <th>Transactions</th>
                          <th>Reference</th>
                          <th>Sent to reference</th>
                          <th>Last observed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shownNodes
                          .filter((item) => item.role !== "origin")
                          .map((item) => (
                            <tr
                              key={item.address}
                              className={
                                selected === item.address ? "selected-row" : ""
                              }
                            >
                              <td>
                                <button
                                  type="button"
                                  className="table-address"
                                  onClick={() => setSelected(item.address)}
                                >
                                  <span
                                    className={"table-node " + item.role}
                                  />
                                  <span>{short(item.address, 5)}</span>
                                  <ArrowUpRight size={12} />
                                </button>
                              </td>
                              <td>
                                <span className="relationship-label">
                                  {item.evidence.find(
                                    (e) => e.type === "reciprocal",
                                  )?.label ??
                                    item.evidence[0]?.label ??
                                    "Observed connection"}
                                </span>
                                {item.role === "service" && (
                                  <span className="service-label">Service</span>
                                )}
                              </td>
                              <td className="mono">
                                {item.transactionCount || "—"}
                              </td>
                              <td className="mono">
                                {short(item.referenceAddress)}
                              </td>
                              <td className="mono">
                                {quantity(item.sentSol)} {scan.nativeSymbol}
                              </td>
                              <td>{relativeTime(item.lastSeen)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  {shownNodes.length <= 1 && (
                    <p className="empty-message">
                      No counterparties in these transactions. Load older pages
                      in Activity to inspect an earlier period.
                    </p>
                  )}
                </section>
              </div>
            )}

            {tab === "assets" && (
              <section className="panel-card">
                <div className="panel-heading">
                  <div>
                    <h2>Assets</h2>
                    <p>Current estimates. NFTs stay unpriced.</p>
                  </div>
                  <div className="assets-controls">
                    <div className="inline-search">
                      <Search size={13} />
                      <input
                        type="search"
                        placeholder="Filter symbol or mint…"
                        value={assetQuery}
                        onChange={(e) => setAssetQuery(e.target.value)}
                        aria-label="Filter assets by name or symbol"
                      />
                    </div>
                    <div
                      className="filter-pills"
                      role="group"
                      aria-label="Filter assets"
                    >
                      {(
                        [
                          ["all", "All"],
                          ["native", scan.nativeSymbol],
                          ["token", "Tokens"],
                          ["nft", "NFTs"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={
                            "filter-pill" +
                            (assetFilter === value ? " active" : "")
                          }
                          aria-pressed={assetFilter === value}
                          onClick={() => setAssetFilter(value)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div
                  className="table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Wallet assets"
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Asset</th>
                        <th>Balance</th>
                        <th>Price</th>
                        <th>Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAssets.map((asset) => (
                        <tr key={asset.mint}>
                          <td>
                            <div className="asset-name">
                              <span className={"asset-avatar " + asset.kind}>
                                {asset.symbol.slice(0, 1)}
                              </span>
                              <div>
                                <strong>{asset.name}</strong>
                                <span>
                                  {asset.symbol}
                                  {asset.kind === "native"
                                    ? ""
                                    : " · " + asset.kind.toUpperCase()}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="mono">{quantity(asset.balance)}</td>
                          <td className="mono">{usd(asset.price)}</td>
                          <td className="value-cell mono">
                            {usd(asset.value)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!filteredAssets.length && (
                  <p className="empty-message">
                    No matching assets in this scan.
                  </p>
                )}
              </section>
            )}

            {tab === "activity" && (
              <section className="panel-card">
                <div className="panel-heading">
                  <div>
                    <h2>Activity</h2>
                    <p>Transfers and swaps from the inspected pages.</p>
                  </div>
                  <div
                    className="filter-pills"
                    role="group"
                    aria-label="Filter transactions"
                  >
                    {(
                      [
                        ["all", "All"],
                        ["transfer", "Transfers"],
                        ["swap", "Swaps"],
                        ["failed", "Failed"],
                        ["unavailable", "Unavailable"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={
                          "filter-pill" +
                          (activityFilter === value ? " active" : "")
                        }
                        aria-pressed={activityFilter === value}
                        onClick={() => setActivityFilter(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <ActivityTable
                  activities={filteredActivities}
                  address={scan.address}
                  example={false}
                  chain={scan.chain}
                />
                {!filteredActivities.length && (
                  <p className="empty-message">
                    No matching transactions in these pages.
                  </p>
                )}
                {scan.nextCursor && (
                  <div className="load-more">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={loadMore}
                      disabled={busy}
                    >
                      {paging && <LoaderCircle className="spin" size={14} />}
                      <span>Load older transactions</span>
                    </button>
                  </div>
                )}
              </section>
            )}

            {tab === "recover" && (
              <RecoverPanel
                scan={scan}
                onNotice={setNotice}
                onError={setError}
              />
            )}
          </div>
        )}
      </main>

      {notice && (
        <div className="toast" role="status">
          <Check size={15} />
          <span>{notice}</span>
        </div>
      )}

      <dialog
        ref={dialogRef}
        className="native-dialog"
        aria-labelledby="dialog-title"
        onClose={() => setHelpOpen(false)}
        onPointerDown={(event) => {
          pressedOutsideRef.current = isOutsideDialog(event);
        }}
        onPointerUp={(event) => {
          if (pressedOutsideRef.current && isOutsideDialog(event)) {
            setHelpOpen(false);
          }
          pressedOutsideRef.current = false;
        }}
      >
        <div className="dialog-body">
          <button
            type="button"
            className="modal-close icon-button"
            aria-label="Close dialog"
            onClick={() => setHelpOpen(false)}
          >
            <X size={18} />
          </button>
          <h1 id="dialog-title">How mochioosi works</h1>
          <p>
            Paste a public Solana, Bitcoin, or Ethereum address in the left
            rail. mochioosi reads current balances and recent transactions, then
            maps direct transfers and shared signers.
          </p>
          <ol>
            <li>Use Overview for holdings, activity, and top counterparties.</li>
            <li>Open Connections to inspect signatures and expand 1 hop.</li>
            <li>Use Activity to load older transaction pages.</li>
            <li>
              On Solana, Get SOL back closes empty accounts, claims rewards,
              and revokes delegates. On Ethereum, Revoke clears token, NFT, and
              Permit2 approvals. The matching wallet signs every action.
            </li>
          </ol>
          <p>
            Tiny transfers are treated as possible dust. A connection is a lead,
            not proof of ownership.
          </p>
          <form method="dialog">
            <button type="submit" className="primary-button modal-done">
              Close
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}

function ActivityTable({
  activities,
  address,
  example,
  chain,
}: {
  activities: Activity[];
  address: string;
  example: boolean;
  chain: Scan["chain"];
}) {
  return (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label="Wallet activity"
    >
      <table>
        <thead>
          <tr>
            <th>Activity</th>
            <th>Transaction</th>
            <th>Wallet transfer</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          {activities.map((item) => {
            const flow = item.transfers.find(
              (t) => t.source === address || t.destination === address,
            );
            const outgoing = flow?.source === address;
            return (
              <tr key={item.signature}>
                <td>
                  <div className="activity-type">
                    <span
                      className={outgoing ? "flow-icon outgoing" : "flow-icon"}
                    >
                      {outgoing ? (
                        <ArrowUpRight size={15} />
                      ) : (
                        <ArrowDownLeft size={15} />
                      )}
                    </span>
                    <div>
                      <strong>
                        {item.status === "success"
                          ? item.kind === "swap"
                            ? "Swap detected"
                            : item.description
                          : item.status === "failed"
                            ? "Failed transaction"
                            : "Details unavailable"}
                      </strong>
                      <span>{item.status}</span>
                    </div>
                  </div>
                </td>
                <td>
                  {example ? (
                    <span className="mono">
                      {item.signature.replace(
                        "example-transaction-",
                        "Example #",
                      )}
                    </span>
                  ) : (
                    <a
                      className="tx-link"
                      href={explorerTxUrl(chain, item.signature)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {short(item.signature, 5)}
                      <ExternalLink size={12} />
                    </a>
                  )}
                </td>
                <td className="mono">
                  {flow ? (
                    <span className={outgoing ? "amount-out" : "amount-in"}>
                      {outgoing ? "−" : "+"}
                      {quantity(flow.amount)} {flow.symbol}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td>{relativeTime(item.timestamp)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
