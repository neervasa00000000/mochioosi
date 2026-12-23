"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  Info,
  Layers3,
  LoaderCircle,
  Network as NetworkIcon,
  Plus,
  Search,
  ShieldCheck,
  Wallet,
  X,
  Bookmark,
  RotateCcw,
  Activity as ActivityIcon,
  Unlock,
} from "lucide-react";
import dynamic from "next/dynamic";
import { buildNetwork, sharedFunderEvidence } from "@/lib/intelligence";
import { addressError, detectChain, validAddress } from "@/lib/address";
import {
  CHAINS,
  explorerAddressUrl,
  explorerTxUrl,
} from "@/lib/chains";
import { short, usd, quantity, relativeTime } from "@/lib/format";
import type { Activity, HistoryPage, Scan, WalletNode } from "@/lib/types";
import { RecoverPanel } from "./recover";

const Network = dynamic(
  () => import("./network").then((module) => module.Network),
  {
    ssr: false,
    loading: () => (
      <div className="network-placeholder">
        <LoaderCircle className="spin" />
        Preparing network
      </div>
    ),
  },
);
type Tab = "network" | "assets" | "activity" | "recover";
type Saved = { address: string; label: string };

export function Atlas() {
  const [scan, setScan] = useState<Scan | null>(null);
  const [input, setInput] = useState("");
  const [tab, setTab] = useState<Tab>("network");
  const [selected, setSelected] = useState("");
  const [showServices, setShowServices] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expanding, setExpanding] = useState(false);
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [help, setHelp] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [copied, setCopied] = useState(false);
  const [activityFilter, setActivityFilter] = useState("all");
  const [expandedAddresses, setExpandedAddresses] = useState<string[]>([]);
  const [assetFilter, setAssetFilter] = useState("all");
  const controller = useRef<AbortController | null>(null);
  const dialog = useRef<HTMLElement>(null);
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

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem("wallet-atlas:saved") ?? "[]",
      );
      if (Array.isArray(stored))
        setSaved(
          stored
            .filter(
              (item) =>
                typeof item?.label === "string" && validAddress(item?.address),
            )
            .slice(0, 20),
        );
    } catch {
      /* A fresh browser can start without saved addresses. */
    }
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    if (notice) {
      const timeout = setTimeout(() => setNotice(""), 5000);
      return () => clearTimeout(timeout);
    }
  }, [notice]);

  useEffect(() => {
    if (!help && !savedOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setHelp(false);
        setSavedOpen(false);
      }
      if (event.key !== "Tab" || !dialog.current) return;
      const controls = [
        ...dialog.current.querySelectorAll<HTMLElement>(
          "button:not(:disabled), a[href], input, select",
        ),
      ];
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      previousFocus?.focus();
    };
  }, [help, savedOpen]);

  async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
    const response = await fetch(path, { signal });
    const payload = await response.json();
    if (!response.ok)
      throw new Error(payload.error || "The request could not be completed.");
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
      setTab("network");
      setInput(address);
      setSavedOpen(false);
    } catch (cause) {
      if (!abort.signal.aborted)
        setError(cause instanceof Error ? cause.message : "Scan failed.");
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
          if (!old)
            byAddress.set(item.address, {
              ...item,
              role: item.role === "origin" ? "unverified" : item.role,
              label: "Connected address",
            });
        }
        const byEdge = new Map(previous.edges.map((item) => [item.id, item]));
        for (const edge of next.edges) {
          const old = byEdge.get(edge.id);
          if (!old) byEdge.set(edge.id, edge);
          else
            byEdge.set(edge.id, {
              ...edge,
              sol: Math.max(edge.sol, old.sol),
              signatures: [...new Set([...old.signatures, ...edge.signatures])],
              count: new Set([...old.signatures, ...edge.signatures]).size,
            });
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
    setTab("network");
  }
  function save() {
    if (!scan || scan.mode !== "live") {
      setNotice("Scan a live wallet to save its address.");
      return;
    }
    const next = saved.some((item) => item.address === scan.address)
      ? saved
      : [
          ...saved,
          { address: scan.address, label: short(scan.address, 6) },
        ].slice(-20);
    try {
      localStorage.setItem("wallet-atlas:saved", JSON.stringify(next));
      setSaved(next);
      setNotice("Address saved in this browser.");
    } catch {
      setNotice("This browser could not save the address.");
    }
  }
  function removeSaved(address: string) {
    const next = saved.filter((item) => item.address !== address);
    try {
      localStorage.setItem("wallet-atlas:saved", JSON.stringify(next));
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
    anchor.download = "wallet-atlas-" + scan.address.slice(0, 8) + ".json";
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
  const filteredAssets = (scan?.assets ?? []).filter(
    (item) => assetFilter === "all" || item.kind === assetFilter,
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

  return (
    <div className="atlas-app">
      <aside className="sidebar">
        <a className="wordmark" href="/" aria-label="Wallet Atlas home">
          <span className="logo-mark">
            <NetworkIcon size={23} />
          </span>
          <span>
            Wallet<span className="wordmark-light">Atlas</span>
          </span>
        </a>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav aria-label="Workspace">
          <button
            aria-label="Investigate wallets"
            className="nav-item active"
            onClick={() => {
              setTab("network");
              setSavedOpen(false);
            }}
          >
            <NetworkIcon size={18} />
            Investigate <span className="nav-active-dot" />
          </button>
          <button
            aria-label="Saved addresses"
            className="nav-item"
            onClick={() => setSavedOpen(true)}
          >
            <Bookmark size={18} />
            Saved addresses <span className="nav-count">{saved.length}</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="read-only">
            <ShieldCheck size={19} />
            <div>
              <strong>Keys stay in your wallet</strong>
              <span>Public scans, signed recovery</span>
            </div>
          </div>
          <button className="nav-item" onClick={() => setHelp(true)}>
            <Info size={18} />
            How Atlas works <ArrowUpRight size={14} />
          </button>
          <div className="sidebar-footer">
            <span className="avatar">WA</span>
            <div>
              Local workspace<span>BTC · ETH · SOL</span>
            </div>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={13} />
            <strong>Wallet investigation</strong>
          </div>
          <div className="chain-status">
            <span />
            {scan || detectedChain
              ? chainInfo.name
              : "Solana, Bitcoin, Ethereum"}
          </div>
        </header>
        <div className="page-content">
          <div className="page-intro">
            <div>
              <h1>Look up a wallet</h1>
              <p>
                Paste an address to see balances, connections, and SOL you can
                get back.
              </p>
            </div>
            <button
              className="text-button about-button"
              onClick={() => setHelp(true)}
            >
              How it works <ArrowUpRight size={15} />
            </button>
          </div>
          <form className="search-form" onSubmit={submit}>
            <Search size={21} />
            <label className="sr-only" htmlFor="wallet-address">
              Wallet address
            </label>
            <input
              id="wallet-address"
              placeholder="Paste a Solana, Bitcoin, or Ethereum address…"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              spellCheck={false}
              autoComplete="off"
              disabled={busy}
            />
            <span className="search-chain">{searchChainLabel}</span>
            <button className="primary-button" disabled={busy || !input.trim()}>
              {loading ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <ArrowRight size={16} />
              )}
              <span>{loading ? "Scanning…" : "Scan"}</span>
            </button>
          </form>
          <div aria-live="polite">
            {loading && (
              <p className="loading-text">
                <LoaderCircle className="spin" size={14} />
                Reading balances, parsing recent transactions and checking
                counterparties. Public RPC can take a moment.
              </p>
            )}
          </div>
          {error && (
            <div className="error-message" role="alert">
              <Info size={17} />
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={15} />
              </button>
            </div>
          )}
          {!scan && !loading && (
            <section className="empty-start" aria-label="Start an investigation">
              <h2>Start with an address</h2>
              <p>
                Results stay empty until a live scan. Then you can open
                balances, follow connections, or get locked SOL back.
              </p>
            </section>
          )}
          {scan && (
          <>
          <div className="investigation-heading">
            <div className="wallet-heading">
              <span className="wallet-icon">
                <Wallet size={19} />
              </span>
              <div>
                <div className="heading-address">
                  {short(scan.address, 6)}
                  <button
                    className="icon-button"
                    onClick={() => copyAddress(scan.address)}
                    aria-label="Copy starting address"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                  <span className="mode-pill live">Live scan</span>
                </div>
                <span className="scan-subtitle">
                  {scan.provider +
                    " · " +
                    new Date(scan.scannedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                </span>
              </div>
            </div>
            <div className="heading-actions">
              <button
                aria-label="Save address"
                className="secondary-button"
                onClick={save}
              >
                <Bookmark size={15} />
                Save
              </button>
              <button
                aria-label="Export scan"
                className="secondary-button"
                onClick={exportScan}
              >
                <Download size={15} />
                <span>Export</span>
              </button>
            </div>
          </div>
          <section className="metrics" aria-label="Scan summary">
            <div>
              <span className="metric-label">
                BALANCE <Wallet size={15} />
              </span>
              <strong>{pricedCount ? usd(quoted) : "Unpriced"}</strong>
              <span>
                {pricedCount} of {scan.assets.length} balances priced · USD
              </span>
            </div>
            <div>
              <span className="metric-label">
                CONNECTIONS <NetworkIcon size={15} />
              </span>
              <strong>
                {candidates}
                <span className="metric-unit"> addresses</span>
              </strong>
              <span>Observed in the scanned transactions</span>
            </div>
            <div>
              <span className="metric-label">
                ACTIVITY <ActivityIcon size={15} />
              </span>
              <strong>
                {inspected}
                <span className="metric-unit"> transactions</span>
              </strong>
              <span>
                {scan.oldestReached
                  ? "End of provider history reached"
                  : "Recent history · more may be available"}
              </span>
            </div>
            <div>
              <span className="metric-label">
                EXPLORATION DEPTH <GitBranch size={15} />
              </span>
              <strong>
                {expandedAddresses.length ? "2+" : "1"}
                <span className="metric-unit">
                  {" "}
                  {expandedAddresses.length ? "hops" : "hop"}
                </span>
              </strong>
              <span>
                {expandedAddresses.length
                  ? expandedAddresses.length + " address(es) expanded"
                  : "Expand a connection to trace further"}
              </span>
            </div>
          </section>
          <div
            className="view-tabs"
            role="tablist"
            aria-label="Investigation views"
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const tabs: Tab[] = ["network", "assets", "activity", "recover"];
              const current = tabs.indexOf(tab);
              const index =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? 3
                    : (current + (event.key === "ArrowRight" ? 1 : 3)) % 4;
              setTab(tabs[index]);
              event.currentTarget
                .querySelectorAll<HTMLButtonElement>('[role="tab"]')
                [index]?.focus();
            }}
          >
            <button
              role="tab"
              aria-selected={tab === "network"}
              tabIndex={tab === "network" ? 0 : -1}
              onClick={() => setTab("network")}
            >
              <NetworkIcon size={16} />
              Connections<span>{scan.nodes.length}</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === "assets"}
              tabIndex={tab === "assets" ? 0 : -1}
              onClick={() => setTab("assets")}
            >
              <Layers3 size={16} />
              Assets<span>{scan.assets.length}</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === "activity"}
              tabIndex={tab === "activity" ? 0 : -1}
              onClick={() => setTab("activity")}
            >
              <ActivityIcon size={16} />
              Activity<span>{inspected}</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === "recover"}
              tabIndex={tab === "recover" ? 0 : -1}
              onClick={() => setTab("recover")}
            >
              <Unlock size={16} />
              {scan.chain === "ethereum"
                ? "Revoke"
                : scan.chain === "bitcoin"
                  ? "Recover"
                  : "Get SOL back"}
            </button>
          </div>
          {tab === "network" && (
            <section className="network-layout" aria-label="Wallet network">
              <div className="graph-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Follow the connections</h2>
                    <p>Each line leads to a transaction you can verify.</p>
                  </div>
                  <label className="toggle-label">
                    <input
                      type="checkbox"
                      checked={showServices}
                      onChange={(event) =>
                        setShowServices(event.target.checked)
                      }
                    />
                    Show service accounts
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
                    Drag to explore · scroll to zoom
                  </span>
                </div>
              </div>
              <aside
                className="evidence-panel"
                aria-label="Selected address evidence"
              >
                <div className="evidence-heading">
                  <span className="eyebrow">CONNECTION DETAILS</span>
                  <span className="evidence-dot" />
                </div>
                <div className="selected-avatar">
                  <Wallet size={25} />
                </div>
                <h2>{node?.label ?? "Choose an address"}</h2>
                <button
                  className="full-address"
                  onClick={() => node && copyAddress(node.address)}
                >
                  {node?.address}
                  <Copy size={13} />
                </button>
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
                <div className="evidence-list">
                  {node?.evidence.length ? (
                    node.evidence.map((item, index) => (
                      <div className="evidence-item" key={item.type + index}>
                        <span className="evidence-check">
                          <Check size={13} />
                        </span>
                        <div>
                          <strong>{item.label}</strong>
                          <p>{item.detail}</p>
                          <div className="evidence-links">
                            {item.signatures.slice(0, 3).map((signature) => (
                              <a
                                key={signature}
                                href={explorerTxUrl(scan.chain, signature)}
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
                    <p className="muted">
                      Choose a connected address to inspect the transfers and
                      signatures behind the connection.
                    </p>
                  )}
                </div>
                {node?.role !== "origin" && (
                  <div className="evidence-flow">
                    <div>
                      <span>
                        Sent to {short(node?.referenceAddress ?? scan.address)}
                      </span>
                      <strong>
                        {quantity(node?.sentSol ?? 0)} {scan.nativeSymbol}
                      </strong>
                    </div>
                    <div>
                      <span>
                        Received from{" "}
                        {short(node?.referenceAddress ?? scan.address)}
                      </span>
                      <strong>
                        {quantity(node?.receivedSol ?? 0)} {scan.nativeSymbol}
                      </strong>
                    </div>
                  </div>
                )}
                {node && node.role !== "origin" && node.role !== "service" && (
                  <button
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
                    {expandedAddresses.includes(node.address)
                      ? "Address expanded"
                      : expanding
                        ? "Tracing connections…"
                        : "Expand this address"}
                    <ArrowRight size={15} />
                  </button>
                )}
                {scan.mode === "live" && node && (
                  <a
                    className="explorer-link"
                    href={explorerAddressUrl(scan.chain, node.address)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View address on {chainInfo.explorerName}
                    <ArrowUpRight size={13} />
                  </a>
                )}
                <p className="evidence-footnote">
                  <Info size={13} />A connection shows on-chain activity. Common
                  ownership requires independent evidence.
                </p>
              </aside>
            </section>
          )}
          {tab === "assets" && (
            <section className="data-panel">
              <div className="panel-heading">
                <div>
                  <h2>Assets held by this address</h2>
                  <p>
                    Market estimates are based on available DEX quotes. NFT
                    values stay unpriced.
                  </p>
                </div>
                <label className="sr-only" htmlFor="asset-filter">
                  Filter assets
                </label>
                <select
                  id="asset-filter"
                  value={assetFilter}
                  onChange={(event) => setAssetFilter(event.target.value)}
                >
                  <option value="all">All assets</option>
                  <option value="native">{scan.nativeSymbol}</option>
                  <option value="token">Tokens</option>
                  <option value="nft">NFTs</option>
                </select>
              </div>
              <div className="table-scroll">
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
                                {asset.symbol} · {asset.kind.toUpperCase()}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>{quantity(asset.balance)}</td>
                        <td>{usd(asset.price)}</td>
                        <td className="value-cell">{usd(asset.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!filteredAssets.length && (
                <p className="empty-message">
                  No assets of this type were returned in this scan.
                </p>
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
          {tab === "activity" && (
            <section className="data-panel">
              <div className="panel-heading">
                <div>
                  <h2>Transaction activity</h2>
                  <p>
                    Direct transfers and swap instructions from the inspected
                    history.
                  </p>
                </div>
                <label className="sr-only" htmlFor="activity-filter">
                  Filter transactions
                </label>
                <select
                  id="activity-filter"
                  value={activityFilter}
                  onChange={(event) => setActivityFilter(event.target.value)}
                >
                  <option value="all">All activity</option>
                  <option value="transfer">Transfers</option>
                  <option value="swap">Swaps</option>
                  <option value="failed">Failed</option>
                  <option value="unavailable">Unavailable</option>
                </select>
              </div>
              <ActivityTable
                activities={filteredActivities}
                address={scan.address}
                example={false}
                chain={scan.chain}
              />
              {!filteredActivities.length && (
                <p className="empty-message">
                  No matching transactions in the inspected history.
                </p>
              )}
              {scan.nextCursor && (
                <div className="load-more">
                  <button
                    className="secondary-button"
                    onClick={loadMore}
                    disabled={busy}
                  >
                    {paging && <LoaderCircle className="spin" size={14} />}Load
                    older transactions
                  </button>
                </div>
              )}
            </section>
          )}
          {tab === "network" && (
            <section className="connections-table data-panel">
              <div className="panel-heading">
                <div>
                  <h2>Connected addresses</h2>
                  <p>Select any address to inspect its evidence.</p>
                </div>
                <span className="subtle-counter">
                  {shownNodes.length - 1} connections shown
                </span>
              </div>
              <div className="table-scroll">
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
                              className="table-address"
                              onClick={() => setSelected(item.address)}
                            >
                              <span className={"table-node " + item.role} />
                              {short(item.address, 5)}
                              <ArrowUpRight size={13} />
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
                          <td>{item.transactionCount || "—"}</td>
                          <td className="mono">
                            {short(item.referenceAddress)}
                          </td>
                          <td>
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
                  No eligible counterparties found in these transactions. Load
                  more history to inspect an earlier period.
                </p>
              )}
            </section>
          )}
          {selectedActivity.length > 0 && tab === "network" && (
            <details className="coverage">
              <summary>
                Transactions supporting this connection{" "}
                <span>{selectedActivity.length}</span>
              </summary>
              <ActivityTable
                activities={selectedActivity}
                address={scan.address}
                example={false}
                chain={scan.chain}
              />
            </details>
          )}
          <details className="coverage">
            <summary>
              <Info size={14} />
              Scan coverage and limitations
              {scan.warnings.length > 0 && (
                <span>{scan.warnings.length} notices</span>
              )}
            </summary>
            <div className="coverage-body">
              {Object.entries(scan.completeness).map(([key, value]) => (
                <p key={key}>
                  <strong>{key.charAt(0).toUpperCase() + key.slice(1)}.</strong>{" "}
                  {value}
                </p>
              ))}
              {scan.warnings.map((warning) => (
                <p className="warning" key={warning}>
                  {warning}
                </p>
              ))}
            </div>
          </details>
          <footer className="page-footer">
            <span>
              <ShieldCheck size={13} />
              Evidence you can inspect. Ownership you verify.
            </span>
            <button className="text-button" onClick={reset}>
              <RotateCcw size={12} />
              Start over
            </button>
            <span>Wallet Atlas · {chainInfo.name}</span>
          </footer>
          </>
          )}
          {!scan && (
            <footer className="page-footer">
              <span>
                <ShieldCheck size={13} />
                Evidence you can inspect. Ownership you verify.
              </span>
              <span>Wallet Atlas</span>
            </footer>
          )}
        </div>
      </main>
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
      {(help || savedOpen) && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setHelp(false);
            setSavedOpen(false);
          }}
        >
          <section
            ref={dialog}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="modal-close icon-button"
              aria-label="Close dialog"
              autoFocus
              onClick={() => {
                setHelp(false);
                setSavedOpen(false);
              }}
            >
              <X size={20} />
            </button>
            <span className="logo-mark">
              <NetworkIcon size={23} />
            </span>
            <h2 id="modal-title">
              {help ? "Follow the evidence." : "Your saved addresses"}
            </h2>
            {help ? (
              <>
                <p>
                  Start with a public Solana, Bitcoin, or Ethereum address.
                  Atlas reads current balances and a page of recent
                  transactions, then maps direct transfers and shared signers.
                </p>
                <ol>
                  <li>Select a connection to see the exact signatures.</li>
                  <li>Expand an address to inspect a further hop.</li>
                  <li>Use Activity to load older transactions.</li>
                  <li>
                    Open Get SOL back to close empty accounts, withdraw extra
                    rent, claim Pump.fun rewards, unwrap SOL, revoke token
                    delegates, or burn tokens you no longer want. On Ethereum,
                    open Revoke to clear token, NFT, and Permit2 approvals.
                    Your wallet signs those actions.
                  </li>
                </ol>
                <p>
                  Tiny native transfers are filtered as possible dust.
                  Program-owned and contract accounts are flagged, while
                  exchange deposit wallets can remain unlabelled. Patterns
                  suggest leads and cannot establish who controls an address.
                </p>
                <p className="muted">
                  Live scans use your configured RPC provider. Only public
                  addresses are accepted. Recover actions stay unsigned until
                  the matching wallet approves them.
                </p>
              </>
            ) : (
              <>
                <p>
                  Saved in this browser. Open an address to run a fresh scan.
                </p>
                {saved.length ? (
                  <ul className="saved-list">
                    {saved.map((item) => (
                      <li key={item.address}>
                        <button
                          disabled={busy}
                          onClick={() => investigate(item.address)}
                        >
                          <Wallet size={17} />
                          {item.label}
                          <ArrowRight size={15} />
                        </button>
                        <button
                          onClick={() => removeSaved(item.address)}
                          aria-label={"Remove " + item.label}
                        >
                          <X size={15} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty-message">
                    Scan an address and choose Save to keep it here.
                  </p>
                )}
              </>
            )}
            <button
              className="primary-button modal-done"
              onClick={() => {
                setHelp(false);
                setSavedOpen(false);
              }}
            >
              Got it
              <ArrowRight size={15} />
            </button>
          </section>
        </div>
      )}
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
    <div className="table-scroll">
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
                        <ArrowUpRight size={16} />
                      ) : (
                        <ArrowDownLeft size={16} />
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
                <td>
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
