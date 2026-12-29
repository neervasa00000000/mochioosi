"use client";
import { PixelLandscape } from "./pixel-landscape";
import { ThemeToggle } from "./theme";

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
  Network as NetworkIcon,
  Route,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Clipboard,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { buildNetwork, sharedFunderEvidence } from "@/lib/intelligence";
import { addressError, detectChain, validAddress } from "@/lib/address";
import { CHAINS, explorerAddressUrl, explorerTxUrl } from "@/lib/chains";
import { quantity, relativeTime, short, usd } from "@/lib/format";
import type { Activity, HistoryPage, Scan } from "@/lib/types";
import {
  advanceAccount,
  checkPage,
  combineActivity,
  historyDate,
} from "@/lib/history";
import { Coin, Fox } from "./marks";
import { accountLabel } from "@/lib/account-kind";
import { Pulse } from "./pulse";
import { Holdings } from "./holdings";
import { RecoverPanel } from "./recover";

const Investigation = dynamic(
  () => import("./investigation").then((m) => m.Investigation),
  {
    ssr: false,
    loading: () => (
      <div className="network-placeholder">
        <Fox mood="loading" />
        Preparing map…
      </div>
    ),
  },
);
const Network = dynamic(
  () => import("./network").then((module) => module.Network),
  {
    ssr: false,
    loading: () => (
      <div className="network-placeholder">
        <Fox mood="loading" />
        <span>Preparing network…</span>
      </div>
    ),
  },
);

type Tab =
  | "visual"
  | "trace"
  | "overview"
  | "network"
  | "assets"
  | "activity"
  | "recover";
type Saved = { address: string; label: string };

export function Atlas() {
  const [scan, setScan] = useState<Scan | null>(null);
  const [input, setInput] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [selected, setSelected] = useState("");
  const [peerQuery, setPeerQuery] = useState("");
  const [showServices, setShowServices] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expanding, setExpanding] = useState(false);
  const [mapOpened, setMapOpened] = useState(false);
  const [openedRecovery, setOpenedRecovery] = useState(false);
  const [paused, setPaused] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [requestedOffset, setOffset] = useState(0);
  const visited = useRef(new Set<string>());
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<"help" | "saved" | null>(null);
  const addressField = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [copied, setCopied] = useState(false);
  const [activityFilter, setActivityFilter] = useState("all");
  const [expandedAddresses, setExpandedAddresses] = useState<string[]>([]);
  const [assetFilter, setAssetFilter] = useState("all");
  const [assetQuery, setAssetQuery] = useState("");
  const [hydrating, setHydrating] = useState(false);
  const [refreshingScan, setRefreshingScan] = useState(false);
  const [hydrationFailed, setHydrationFailed] = useState(false);
  const [assetPage, setAssetPage] = useState(0);
  const [assetSort, setAssetSort] = useState("value");
  const [showUnpriced, setShowUnpriced] = useState(false);
  useEffect(() => setAssetPage(0), [assetQuery, assetFilter, assetSort, showUnpriced, scan?.address, scan?.assets.length]);

  const controller = useRef<AbortController | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);

  const [acting, setActing] = useState(false);
  const busy = loading || expanding || acting || refreshingScan;
  function changeView(view: Tab) {
    if (view === "visual" || view === "trace") setMapOpened(true);
    if (view === "recover") setOpenedRecovery(true);
    setTab(view);
    setError("");
    window.scrollTo(0, 0);
  }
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
  const peers = shownNodes
    .filter((item) => item.role !== "origin")
    .sort((a, b) => b.transactionCount - a.transactionCount);
  const matches = peers.filter((item) =>
    item.address.toLowerCase().includes(peerQuery.trim().toLowerCase()),
  );
  const inspector = useRef<HTMLElement>(null);
  function inspect(address: string) {
    setSelected(address);
    requestAnimationFrame(() => {
      if (inspector.current) inspector.current.scrollTop = 0;
      if (window.matchMedia("(max-width: 1060px)").matches)
        inspector.current?.scrollIntoView({ block: "nearest" });
    });
  }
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
    if (dialog) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [dialog]);

  async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
    const response = await fetch(path, { signal });
    if (response.status === 504 || response.status === 408) {
      throw new Error(
        "The network took too long to respond. Please try again.",
      );
    }
    const payload = await response.json().catch(() => {
      throw new Error(
        "The scanner is temporarily unavailable. Please try again.",
      );
    });
    if (!response.ok) {
      throw new Error(response.status === 429 ? "Too many requests. Wait a minute and try again." : "The data provider couldn’t complete this request. Try again shortly.");
    }
    return payload;
  }

  function openScan(result: Scan) {
    visited.current.clear();
    setMapOpened(false);
    setOpenedRecovery(false);
    setPaused(false);
    setHistoryError("");
    setOffset(0);
    setScan(advanceAccount(result));
    setSelected(result.address);
    setExpandedAddresses([]);
    setActivityFilter("all");
    setAssetFilter("all");
    setAssetQuery("");
    setTab("overview");
    setInput("");
    setShowServices(false);
    setPeerQuery("");
    setError("");
    setCopied(false);
    window.scrollTo(0, 0);
  }
  function setAddressLink(address: string) {
    const url = new URL(window.location.href);
    if (address) url.searchParams.set("address", address);
    else url.searchParams.delete("address");
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
  }

  useEffect(() => {
    function restore() {
      controller.current?.abort();
      setScan(null);
      setLoading(false);
      setError("");
      setInput("");
      const address = new URLSearchParams(window.location.search).get("address");
      if (address !== null) void investigate(address, true);
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => { window.removeEventListener("popstate", restore); controller.current?.abort(); };
  }, []);

  async function investigate(address: string, fromLink = false, fresh = false) {
    if (busy && !fromLink) return;
    address = address.trim();
    setInput(address);
    if (!validAddress(address)) {
      setError(
        address
          ? addressError(address)
          : "Paste the public address from your wallet’s Receive screen.",
      );
      addressField.current?.focus();
      return;
    }
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const refreshing = fresh && scan?.address === address;
    setRefreshingScan(refreshing);
    setLoading(!refreshing);
    setHydrationFailed(false);
    setError("");
    try {
      let previewShown = false;
      if (detectChain(address) === "solana" && !refreshing) {
        setHydrating(true);
        try {
          const preview = await request<Scan>("/api/scan?stage=balance&address=" + encodeURIComponent(address), abort.signal);
          if (abort.signal.aborted) return;
          if (!fromLink) setAddressLink(preview.address);
          openScan(preview);
          previewShown = true;
          setPaused(true);
          setLoading(false);
        } catch {
          if (abort.signal.aborted) return;
        }
      }
      const result = await request<Scan>(
        "/api/scan?address=" + encodeURIComponent(address) + (fresh ? "&refresh=1" : ""),
        abort.signal,
      );
      if (abort.signal.aborted) return;
      if (!fromLink) setAddressLink(result.address);
      if (previewShown || refreshing) {
        setScan(advanceAccount(result));
        setPaused(false);
      } else openScan(result);
      setHydrating(false);
    } catch (cause) {
      if (!abort.signal.aborted) {
        setHydrationFailed(detectChain(address) === "solana");
        setError(cause instanceof Error ? cause.message : "Scan failed.");
      }
    } finally {
      if (!abort.signal.aborted) { setLoading(false); setHydrating(false); setRefreshingScan(false); }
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
          edges,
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

  useEffect(() => {
    if (!scan || scan.mode !== "live" || scan.oldestReached || paused || busy)
      return;
    const abort = new AbortController();
    const query = new URLSearchParams({ address: scan.address });
    if (scan.nextCursor) query.set("before", scan.nextCursor);
    if (scan.historyAccount) query.set("account", scan.historyAccount);
    let attempts = 0;
    let timer = setTimeout(
      next,
      openedRecovery && scan.chain === "ethereum" ? 4600 : 2300,
    );
    async function next() {
      if (!scan) return;
      try {
        const page = await request<HistoryPage>(
          "/api/transactions?" + query,
          abort.signal,
        );
        if (abort.signal.aborted) return;
        checkPage(page, scan.address, scan.nextCursor, visited.current);
        if (scan.nextCursor) visited.current.add(scan.nextCursor);
        if (page.oldestReached) visited.current.clear();
        setScan((previous) => {
          if (previous !== scan) return previous;
          const activities = combineActivity(
            previous.activities,
            page.activities,
            previous.chain === "ethereum",
          );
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
          const extraNodes = expandedAddresses.length ? previous.nodes : [];
          const extraEdges = expandedAddresses.length ? previous.edges : [];

          const nodes = [
            ...network.nodes,
            ...extraNodes.filter(
              (n) => !network.nodes.some((peer) => peer.address === n.address),
            ),
          ].slice(0, 48);
          const visible = new Set(nodes.map((n) => n.address));
          const edges = [
            ...new Map(
              [...extraEdges, ...network.edges].map((e) => [e.id, e]),
            ).values(),
          ].filter(
            (edge) => visible.has(edge.source) && visible.has(edge.target),
          );
          const warnings = previous.warnings.filter(
            (w) =>
              !w.startsWith("Ethereum feeds awaiting retry") &&
              !w.startsWith("Transaction history is unavailable") &&
              !w.includes("transaction(s) have unavailable"),
          );
          return advanceAccount({
            ...previous,
            activities,
            nodes: extraNodes.length
              ? sharedFunderEvidence(nodes, edges)
              : nodes,
            edges,
            nextCursor: page.nextCursor,
            oldestReached: page.oldestReached,
            warnings: [
              ...new Set([
                ...warnings,
                ...page.warnings.filter(
                  (w) => !w.includes("transaction(s) have unavailable"),
                ),
              ]),
            ],
          });
        });
      } catch (cause) {
        if (abort.signal.aborted) return;
        if (++attempts < 3) {
          timer = setTimeout(next, attempts * 5500);
          return;
        }
        setHistoryError(
          cause instanceof Error ? cause.message : "Provider unavailable.",
        );
        setPaused(true);
      }
    }
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [scan, busy, paused, expandedAddresses, openedRecovery]);

  function reset() {
    if (expanding) return;
    setAddressLink("");
    controller.current?.abort();
    setLoading(false);
    setHydrating(false);
    setHydrationFailed(false);
    setRefreshingScan(false);
    window.scrollTo(0, 0);
    setScan(null);
    setSelected("");
    setExpandedAddresses([]);
    setInput("");
    setError("");
    setTab("overview");
  }

  function toggleSave() {
    if (scan && isSaved) { removeSaved(scan.address); return; }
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
      const snapshots = JSON.parse(localStorage.getItem("mochioosi:pulse") || "{}");
      delete snapshots[address];
      localStorage.setItem("mochioosi:pulse", JSON.stringify(snapshots));
      setSaved(next);
    } catch {
      setNotice("This browser could not update saved addresses.");
    }
  }

  function renameSaved(address: string, label: string) {
    const next = saved.map(wallet => wallet.address === address ? { ...wallet, label } : wallet);
    localStorage.setItem("mochioosi:saved", JSON.stringify(next));
    setSaved(next);
  }

  async function copyAddress(address: string) {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(address === scan?.address);
      setNotice("Address copied.");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice("Copy the full address from the evidence panel.");
    }
  }

  function exportScan(format: "json" | "csv") {
    if (!scan) return;
    const rows = [["Transaction", "Time (UTC)", "Status", "Description"], ...scan.activities.map(tx => [tx.signature, tx.timestamp ? new Date(tx.timestamp*1000).toISOString() : "", tx.status, tx.description])];
    const csv = () => rows.map(row => row.map(value => '"' + (/^[=+@\-\s]/.test(value) ? "'" : "") + value.replaceAll('"','""') + '"').join(",")).join("\r\n");
    const blob = new Blob([format === "csv" ? csv() : JSON.stringify(scan, null, 2)], {
      type: format === "csv" ? "text/csv;charset=utf-8" : "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "mochioosi-" + scan.address.slice(0, 8) + "." + format;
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
      if (!showUnpriced && item.value === null && item.kind !== "native" && item.exclusion !== "burn") return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.mint.toLowerCase().includes(q)
      );
    }).sort((a, b) => assetSort === "balance" ? b.balance - a.balance : (b.value ?? -1) - (a.value ?? -1));
  }, [scan, assetFilter, assetQuery, showUnpriced, assetSort]);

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

  const oldest = scan?.activities.findLast((row) => row.timestamp)?.timestamp;
  const missing =
    scan?.activities.filter((row) => row.status === "unavailable").length ?? 0;
  const mismatch =
    scan?.oldestReached &&
    scan.expectedConfirmed !== undefined &&
    scan.expectedConfirmed !==
      scan.activities.filter((row) => row.slot > 0).length;
  const historyState = scan?.oldestReached
    ? missing ||
      mismatch ||
      scan.warnings.some((w) => w.includes("accounts could not be loaded"))
      ? "Partial history"
      : "All available pages checked"
    : paused || busy
      ? "History paused"
      : "Loading older transactions";
  const lastOffset = Math.max(
    0,
    Math.floor((filteredActivities.length - 1) / 100) * 100,
  );
  const offset = Math.min(requestedOffset, lastOffset);
  const pagination = lastOffset > 0 && (
    <div className="history-pages">
      <button
        className="secondary-button"
        disabled={!offset}
        onClick={() => setOffset(0)}
      >
        Newest
      </button>
      <button
        className="secondary-button"
        disabled={!offset}
        onClick={() => setOffset(offset - 100)}
      >
        Newer
      </button>
      <span>
        {offset + 1}–{Math.min(offset + 100, filteredActivities.length)} of{" "}
        {filteredActivities.length}
      </span>
      <button
        className="secondary-button"
        disabled={offset >= lastOffset}
        onClick={() => setOffset(offset + 100)}
      >
        Older
      </button>
      <button
        className="secondary-button"
        disabled={offset >= lastOffset}
        onClick={() => setOffset(lastOffset)}
      >
        Oldest
      </button>
    </div>
  );
  const detectedChain = detectChain(input);
  const chainInfo = CHAINS[scan?.chain ?? detectedChain ?? "solana"];

  const canRecover = scan?.mode === "live" && scan.chain !== "bitcoin" && (scan.chain !== "solana" || scan.accountKind === "wallet");
  async function paste() {
    addressField.current?.focus();
    try {
      const value = (await navigator.clipboard.readText()).trim();
      if (!validAddress(value)) {
        setError("Your clipboard doesn’t contain a supported public address.");
        return;
      }
      setError("");
      setInput(value);
    } catch {
      setError(
        "Clipboard access is unavailable. Paste directly into the address field.",
      );
    }
  }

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
    scan?.chain === "ethereum" ? "Revoke approvals" : "Get SOL back";
  const tabs: [Tab, string, typeof Compass][] = [
    ["overview", "Overview", Compass],
    ["assets", "Assets", Layers3],
    ["activity", "Activity", ActivityIcon],
    ["visual", "Visualizer", NetworkIcon],
    ["trace", "Tracer", Route],
  ];
  if (canRecover) tabs.push(["recover", recoverLabel, Unlock]);

  return (
    <div className={scan ? "results" : "home"}>
      <header className="mast">
        <button
          className="wordmark"
          onClick={reset}
          disabled={expanding || acting}
          aria-label="mochioosi home"
        >
          <Fox brand mood={scan ? "success" : "idle"} />
          mochioosi
        </button>
        <button
          aria-label={
            saved.length
              ? "Saved wallets (" + saved.length + ")"
              : "Saved wallets"
          }
          className="saved-trigger"
          onClick={() => setDialog("saved")}
          disabled={busy}
        >
          <Bookmark size={17} />
          Saved<span> wallets</span>
          {saved.length > 0 && " (" + saved.length + ")"}
        </button>
        <button
          className="help-trigger"
          onClick={() => setDialog("help")}
          aria-label="How it works"
        >
          <HelpCircle size={17} />
          <span>How it works</span>
        </button>
        <ThemeToggle />
      </header>
      <main className="workspace-canvas">
        {loading && detectedChain && (
          <section className="scan-scene">
            <Fox mood="loading" large />
            <div role="status">
              <h1>
                Scanning {CHAINS[detectedChain].name}
                <span aria-hidden="true">
                  <i>.</i>
                  <i>.</i>
                  <i>.</i>
                </span>
              </h1>
              <div className="scan-progress"><span>Balance · checking</span><span>Tokens · checking</span><span>History · checking</span></div>
              <div className="scan-target">
                <Coin chain={detectedChain} />
                <span className="mono">{short(input.trim(), 8)}</span>
              </div>
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                controller.current?.abort();
                setLoading(false);
                requestAnimationFrame(() => addressField.current?.focus());
              }}
            >
              Cancel scan
            </button>
          </section>
        )}
        {!scan && !loading && (
          <section className="intro">
            <h1>Explore a <em>wallet.</em></h1>
            <p>Balances, transfers, and wallet connections.</p>
            <form onSubmit={submit} className="address-panel">
              <div className="address-row">
                <div className="lookup">
                  {detectedChain ? (
                    <Coin chain={detectedChain} />
                  ) : (
                    <Search size={22} />
                  )}
                  <input
                    ref={addressField}
                    id="wallet-address"
                    aria-label="Public wallet address"
                    placeholder="Enter a public wallet address"
                    aria-describedby={error ? "scan-error" : "scan-help"}
                    aria-invalid={!!error && !detectedChain}
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value);
                      setError("");
                    }}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoComplete="off"
                    disabled={busy}
                  />
                  {input ? (
                    <button
                      type="button"
                      aria-label="Clear address"
                      className="paste"
                      onClick={() => {
                        setInput("");
                        setError("");
                        addressField.current?.focus();
                      }}
                    >
                      <X size={18} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="paste"
                      aria-label="Paste address"
                      onClick={paste}
                    >
                      <Clipboard size={15} />
                      <span>Paste</span>
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="primary-button scan-btn"
                >
                  Scan wallet <span className="pixel-arrow" aria-hidden="true" />
                </button>
              </div>
              <div className="address-guide">
                <span id="scan-help" aria-live="polite">
                  {detectedChain ? (
                    <>
                      <Check size={16} />
                      {CHAINS[detectedChain].name} detected
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={16} />
                      No wallet connection needed to scan
                    </>
                  )}
                </span>
                <button type="button" onClick={() => setDialog("help")}>
                  <HelpCircle size={15} /> Where’s my address?
                </button>
              </div>
            </form>
            <ul className="supported-networks" aria-label="Supported networks">
              {(["bitcoin", "ethereum", "solana"] as const).map(chain => (
                <li key={chain}><Coin chain={chain} />{CHAINS[chain].name}</li>
              ))}
            </ul>
            <details className="scan-privacy"><summary>What can I do with a public address?</summary><p>Scan without signing up. Enter only a public address. Keep private keys and recovery phrases private. To recover SOL deposits or remove Ethereum spending permissions, connect the matching wallet and review each change before signing.</p></details>
          </section>
        )}
        {error && (
          <div id="scan-error" className="canvas-banner error" role="alert">
            <Fox mood="error" />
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

        <Pulse scan={scan} wallets={saved} remove={removeSaved} manage={() => setDialog("saved")} rename={renameSaved} open={(address) => void investigate(address, false, true)} />
        {scan && (
          <div className="workspace-inner">
            {/* Sticky Wallet Identity Header */}
            <header className="wallet-bar">
              <div className="wallet-bar-left">
                <span className="chain-badge">
                  <Coin chain={scan.chain} />

                  {chainInfo.name}
                </span>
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
                  className="secondary-button"
                  onClick={async () => { try { await navigator.clipboard.writeText(window.location.href); setNotice("Wallet link copied."); } catch { setNotice("Copy the link from your browser’s address bar."); } }}
                ><Copy size={14}/> Copy link</button>
                <button type="button" className={"secondary-button" + (isSaved ? " active" : "")} aria-pressed={isSaved} onClick={toggleSave}
                >
                  <Bookmark size={14} />
                  <span>{isSaved ? "Saved" : "Save wallet"}</span>
                </button>
                <details className="wallet-download">
                  <summary className="secondary-button"><Download size={14} /> Download</summary>
                  <div className="wallet-download-options">
                    <button type="button" onClick={(event) => {
                      exportScan("csv");
                      event.currentTarget.closest("details")?.removeAttribute("open");
                    }}>Activity spreadsheet (.csv)</button>
                    <button type="button" onClick={(event) => {
                      exportScan("json");
                      event.currentTarget.closest("details")?.removeAttribute("open");
                    }}>Full scan data (.json)</button>
                  </div>
                </details>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={reset}
                  disabled={busy}
                >
                  <RotateCcw size={14} />
                  <span>New scan</span>
                </button>
              </div>
            </header>

            {scan.chain === "solana" && scan.accountKind !== "wallet" && (
              <p className="account-kind" role="status">{accountLabel(scan.accountKind ?? "unknown")}</p>
            )}
            {scan.chain === "solana" && <div className="scan-progress" role="status">
              <span>Balance ✓</span><span>Tokens · {hydrationFailed ? "retry needed" : hydrating ? "loading…" : scan.warnings.some(w => w.includes("Token") && w.includes("could not")) ? "partial" : "checked"}</span>
              <span>History · {hydrationFailed ? "retry needed" : hydrating ? "loading…" : historyError ? "retry needed" : scan.oldestReached ? "checked" : paused ? "paused" : "loading older"}</span>
            </div>}
            {hydrationFailed && <button className="secondary-button" onClick={() => void investigate(scan.address, false, true)}>Retry full scan</button>}
            <section className="history-progress">
              <button type="button" className="secondary-button" disabled={busy || hydrating} onClick={() => void investigate(scan.address, false, true)}>
                <RotateCcw size={14} /> {refreshingScan ? "Refreshing…" : "Refresh"}
              </button>
              <div role="status">
                <strong>{inspected.toLocaleString()} transactions loaded</strong>
                <details><summary>View details</summary>
                  <p>{historyState}{oldest ? " · Oldest found " + historyDate(oldest) : ""}</p>
                  {missing > 0 && <p>Details unavailable for {missing} transactions.</p>}
                  {mismatch && <p>Confirmed count differs from the Bitcoin index. Refresh to check again.</p>}
                  {historyError && <p role="alert">{historyError}</p>}
                </details>
              </div>
              {!scan.oldestReached && !hydrating && (
                <button
                  className="secondary-button"
                  onClick={() => {
                    setHistoryError("");
                    setPaused(!paused);
                  }}
                >
                  {paused ? "Resume history" : "Pause history"}
                </button>
              )}
            </section>
            <nav className="views" aria-label="Wallet views">
              {tabs.map(([id, label, Icon]) => (
                <button
                  key={id}
                  data-view={id}
                  aria-current={
                    id === tab || (id === "visual" && tab === "network")
                      ? "page"
                      : undefined
                  }
                  disabled={acting}
                  onClick={() => changeView(id)}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
            </nav>
            {tab === "overview" && (
              <div className="overview-view">
                <section className="kpi-strip" aria-label="Scan summary">
                  <div className="kpi-box">
                    <span className="kpi-label" title="USD estimates for quoted assets only. Excludes NFTs, unpriced assets, burn-address holdings and values beyond reported liquidity.">Estimated value ⓘ</span>
                    <strong className="mono">
                      {scan.assets.some(a => a.exclusion === "burn") ? "Not spendable" : pricedCount ? usd(quoted) : "Unpriced"}
                    </strong>
                    <span className="kpi-sub">
                      {pricedCount} of {scan.assets.length} assets priced
                    </span>
                  </div>
                  <div className="kpi-box">
                    <span className="kpi-label">Connected addresses</span>
                    <strong className="mono">{candidates}</strong>
                    <span className="kpi-sub">
                      {expandedAddresses.length
                        ? `${expandedAddresses.length} expanded`
                        : "In loaded transactions"}
                    </span>
                  </div>
                  <div className="kpi-box">
                    <span className="kpi-label">Transactions</span>
                    <strong className="mono">{inspected}</strong>
                    <span className="kpi-sub">In the loaded history</span>
                  </div>
                </section>

                <div className="overview-grid">
                  <div className="overview-main">
                    {/* Top Holdings */}
                    <section className="panel-card">
                      <div className="panel-heading">
                        <div>
                          <h2>Top holdings</h2>
                          <p>Balances and estimated values in USD.</p>
                        </div>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => changeView("assets")}
                        >
                          <span>View assets</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                      <div className="mini-list">
                        {scan.assets.slice(0, 5).map((asset) => (
                          <div key={asset.kind + ":" + asset.mint} className="mini-row">
                            <div className="asset-name">
                              <span className={"asset-avatar " + asset.kind}>
                                {asset.kind === "native" ? (
                                  <Coin chain={scan.chain} />
                                ) : (
                                  asset.symbol.slice(0, 1)
                                )}
                              </span>
                              <div>
                                <strong>{asset.name}</strong>
                                <span>{asset.symbol}</span>
                              </div>
                            </div>
                            <div className="mini-row-right">
                              <strong className="mono">
                                {asset.exclusion === "burn" ? "Not spendable" : asset.exclusion ? "Excluded" : usd(asset.value)}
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
                          onClick={() => changeView("activity")}
                        >
                          <span>View activity</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                      <ActivityTable
                        activities={scan.activities.slice(0, 5)}
                        address={scan.address}

                        chain={scan.chain}
                      />
                    </section>
                  </div>

                  <div className="overview-side">
                    {/* Top Counterparties */}
                    <section className="panel-card">
                      <div className="panel-heading">
                        <div>
                          <h2>Frequent connections</h2>
                          <p>
                            Choose an address to see the transactions you share.
                          </p>
                        </div>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => changeView("visual")}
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
                              window.scrollTo(0, 0);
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
                                {cp.transactionCount}{" "}
                                {cp.transactionCount === 1 ? "tx" : "txs"}
                              </strong>
                              <span>{relativeTime(cp.lastSeen)}</span>
                            </div>
                          </button>
                        ))}
                        {topCounterparties.length === 0 && (
                          <p className="empty-message">
                            No other addresses found yet.
                          </p>
                        )}
                      </div>
                    </section>

                    {/* Action Callout for Solana / Ethereum */}
                    {canRecover && (
                      <section className="panel-card action-callout">
                        <h2>
                          {scan.chain === "ethereum"
                            ? "Who can spend your tokens?"
                            : "Reclaim locked SOL"}
                        </h2>
                        <p>
                          {scan.chain === "ethereum"
                            ? "Check which apps can move tokens or NFTs. Connect your wallet only if you want to remove access."
                            : "See how much SOL you could get back from unused accounts, deposits and rewards."}
                        </p>
                        <button
                          type="button"
                          className="primary-button"
                          onClick={() => changeView("recover")}
                        >
                          <Unlock size={14} />
                          <span>
                            {scan.chain === "ethereum"
                              ? "Check permissions"
                              : "Check for SOL"}
                          </span>
                        </button>
                      </section>
                    )}

                    {/* Coverage */}
                    <details className="coverage">
                      <summary>
                        <Info size={14} />
                        <span>What the scan checked</span>
                        {scan.warnings.length > 0 && (
                          <span className="coverage-badge warn">
                            {scan.warnings.length}{" "}
                            {scan.warnings.length === 1 ? "notice" : "notices"}
                          </span>
                        )}
                      </summary>
                      <div className="coverage-body">
                        <p>Source · {scan.provider}</p><p>Scanned · {new Date(scan.scannedAt).toLocaleString()}</p>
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

            {mapOpened && (
              <div hidden={tab !== "visual" && tab !== "trace"}>
                <Investigation
                  key={scan.address}
                  scan={scan}
                  tracing={tab === "trace"}
                  openTrace={() => changeView("trace")}
                  evidence={() => changeView("network")}
                  notify={setNotice}
                />
              </div>
            )}
            {tab === "network" && (
              <div className="network-view">
                <button
                  className="link-btn"
                  onClick={() => changeView("visual")}
                >
                  ← Back to Visualizer
                </button>
                <section className="network-layout" aria-label="Wallet network">
                  <div className="graph-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Connections · {peers.length}</h2>
                        <p>
                          Choose an address on the map or in the list to see
                          transfers.
                        </p>
                      </div>
                      <label className="toggle-label">
                        <input
                          type="checkbox"
                          checked={showServices}
                          onChange={(event) => {
                            setShowServices(event.target.checked);
                            if (
                              !event.target.checked &&
                              node?.role === "service"
                            )
                              setSelected(scan.address);
                          }}
                        />
                        <span>Show service accounts</span>
                      </label>
                    </div>
                    <Network
                      nodes={scan.nodes}
                      edges={scan.edges}
                      selected={selected}
                      showServices={showServices}
                      onSelect={inspect}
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
                    ref={inspector}
                    tabIndex={-1}
                    aria-label="Selected address evidence"
                  >
                    {node?.role === "origin" ? (
                      <>
                        <h2>Connected addresses</h2>
                        <label className="inline-search">
                          <Search size={15} />
                          <input
                            type="search"
                            placeholder="Find an address"
                            aria-label="Find a connected address"
                            value={peerQuery}
                            onChange={(e) => setPeerQuery(e.target.value)}
                          />
                        </label>
                        <div className="peer-list">
                          {matches.map((peer) => (
                            <button
                              key={peer.address}
                              onClick={() => inspect(peer.address)}
                            >
                              <span>
                                <b className="mono">{short(peer.address, 6)}</b>
                                <small>
                                  {peer.role === "service"
                                    ? "Service account"
                                    : peer.evidence[0]?.label ||
                                      "Observed connection"}
                                </small>
                              </span>
                              <span>
                                {peer.transactionCount}{" "}
                                {peer.transactionCount === 1 ? "tx" : "txs"}
                              </span>
                              <ArrowRight size={14} />
                            </button>
                          ))}
                          {!matches.length && (
                            <p className="empty-message">
                              {peers.length
                                ? "No matching address."
                                : "No visible connections in this history."}
                            </p>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <button
                          className="link-btn peer-back"
                          onClick={() => inspect(scan.address)}
                        >
                          ← All connections
                        </button>
                        <div className="evidence-header">
                          <h2 className="mono">
                            {node
                              ? short(node.address, 6)
                              : "Choose an address"}
                          </h2>
                          <span className="role-label">
                            {node?.role === "service"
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
                              {
                                "No transfer evidence was recorded for this address."
                              }
                            </p>
                          )}
                        </div>

                        {node && (
                          <div className="evidence-flow">
                            <div>
                              <span>
                                Sent to{" "}
                                {short(node?.referenceAddress ?? scan.address)}
                              </span>
                              <strong className="mono">
                                {quantity(node?.sentSol ?? 0)}{" "}
                                {scan.nativeSymbol}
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

                        {node && node.role !== "service" && (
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
                              <Fox mood="loading" />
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
                      </>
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
                        A transfer alone doesn’t establish shared ownership.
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

                      chain={scan.chain}
                    />
                  </details>
                )}

                <section className="connections-table panel-card">
                  <div className="panel-heading">
                    <div>
                      <h2>Connected addresses</h2>
                      <p>Choose an address to see how it’s connected.</p>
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
                                  onClick={() => {
                                    inspect(item.address);
                                    document
                                      .querySelector<HTMLElement>(
                                        ".evidence-panel",
                                      )
                                      ?.focus();
                                  }}
                                >
                                  <span className={"table-node " + item.role} />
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
                      No other addresses found in these transactions. Check
                      Activity for history coverage.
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
                    <p>
                      Estimated values in USD. The total excludes NFTs and
                      assets without a price.
                    </p>
                  </div>
                  <div className="assets-controls">
                    <label><input type="checkbox" checked={showUnpriced} onChange={e => setShowUnpriced(e.target.checked)} /> Include unpriced / unverified</label>
                    <select aria-label="Sort assets" value={assetSort} onChange={e => setAssetSort(e.target.value)}>
                      <option value="value">Highest value</option><option value="balance">Highest balance</option>
                    </select>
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
                <Holdings
                  key={scan.address}
                  address={scan.address}
                  chain={scan.chain}
                  filter={assetFilter}
                />
                <div
                  className="table-scroll compact-assets"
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
                      {filteredAssets.slice(assetPage * 25, (assetPage + 1) * 25).map((asset) => (
                        <tr key={asset.kind + ":" + asset.mint}>
                          <td>
                            <div className="asset-name">
                              <span className={"asset-avatar " + asset.kind}>
                                {asset.kind === "native" ? (
                                  <Coin chain={scan.chain} />
                                ) : (
                                  asset.symbol.slice(0, 1)
                                )}
                              </span>
                              <div>
                                <strong>{asset.name}</strong>
                                <span>
                                  {asset.symbol}
                                  {asset.kind === "native" ||
                                  asset.symbol.toLowerCase() === asset.kind
                                    ? ""
                                    : " · " + asset.kind.toUpperCase()}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="mono" data-caption="Balance">
                            {quantity(asset.balance)}
                          </td>
                          <td className="mono" data-caption="Price">
                            {usd(asset.price)}
                            {asset.quoteCheckedAt && <small className="quote-note">Quoted {new Date(asset.quoteCheckedAt).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"})}</small>}
                            {asset.kind === "token" && !asset.price && <small className="quote-note">Unverified market</small>}
                          </td>
                          <td className="value-cell mono" data-caption="Value">
                            {asset.exclusion === "burn" ? "Not spendable" : asset.exclusion ? "Excluded" : usd(asset.value)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredAssets.length > 25 && <div className="asset-pagination">
                  <button className="secondary-button" disabled={assetPage === 0} onClick={() => setAssetPage(p => p - 1)}>Previous</button>
                  <span>Page {assetPage + 1} of {Math.ceil(filteredAssets.length / 25)} · {filteredAssets.length} assets</span>
                  <button className="secondary-button" disabled={(assetPage + 1) * 25 >= filteredAssets.length} onClick={() => setAssetPage(p => p + 1)}>Next</button>
                </div>}
                {!filteredAssets.length && (
                  <p className="empty-message">
                    {assetFilter === "nft"
                      ? "No matching NFT balances in the main asset table."
                      : "No matching priced assets. Include unpriced / unverified to see more."}
                  </p>
                )}
              </section>
            )}

            {tab === "activity" && (
              <section className="panel-card">
                <div className="panel-heading">
                  <div>
                    <h2>Activity</h2>
                    <p>{scan.completeness.history}</p>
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
                        onClick={() => {
                          setActivityFilter(value);
                          setOffset(0);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {pagination}
                <ActivityTable
                  activities={filteredActivities.slice(offset, offset + 100)}
                  address={scan.address}

                  chain={scan.chain}
                />
                {!filteredActivities.length && (
                  <p className="empty-message">
                    No transactions match this filter yet.
                  </p>
                )}
                {pagination}
              </section>
            )}

            {canRecover && (tab === "recover" ||
              (openedRecovery && scan.chain === "ethereum")) && (
              <div hidden={tab !== "recover"}>
                <RecoverPanel
                  scan={scan}
                  acting={acting}
                  setActing={setActing}
                  onNotice={setNotice}
                  onError={setError}
                />
              </div>
            )}
          </div>
        )}
      </main>
      {!scan && <PixelLandscape />}


      {notice && (
        <div className="toast" role="status">
          <Info size={15} />
          <span>{notice}</span>
        </div>
      )}

      <dialog
        ref={dialogRef}
        className="native-dialog"
        aria-labelledby="dialog-title"
        onClose={() => setDialog(null)}
        onPointerDown={(event) => {
          pressedOutsideRef.current = isOutsideDialog(event);
        }}
        onPointerUp={(event) => {
          if (pressedOutsideRef.current && isOutsideDialog(event)) {
            setDialog(null);
          }
          pressedOutsideRef.current = false;
        }}
      >
        <div className="dialog-body">
          <button
            type="button"
            className="modal-close icon-button"
            aria-label="Close dialog"
            onClick={() => setDialog(null)}
          >
            <X size={18} />
          </button>
          {dialog === "saved" ? (
            <div className="rail-saved">
              <h1 id="dialog-title">Saved wallets</h1>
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
                        onClick={() => {
                          setDialog(null);
                          reset();
                          void investigate(item.address, false, true);
                        }}
                      >
                        <Coin chain={detectChain(item.address)!} />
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
                  Scan an address and choose Save wallet to keep it in this browser.
                </p>
              )}
            </div>
          ) : (
            <>
              {" "}
              <h1 id="dialog-title">How to scan a wallet</h1>
              <ol>
                <li>
                  Open your wallet app and choose <strong>Receive</strong>. Pick
                  Solana, Bitcoin or Ethereum and copy the public address below
                  the QR code.
                </li>
                <li>
                  Paste the address here and choose <strong>Scan wallet</strong>
                  . You can also use someone else’s public address. Never enter
                  a recovery phrase or private key.
                </li>
                <li>
                  Check balances in <strong>Overview</strong> and transfers in{" "}
                  <strong>Activity</strong>. Keep the page open to load older
                  records. Some may be missing.
                </li>
                <li>
                  Use <strong>Visualizer</strong> to see who sent or received
                  funds. Choose a transfer to follow it in{" "}
                  <strong>Tracer</strong>. A connection alone doesn’t tell you
                  who owns a wallet.
                </li>
              </ol>
              <p>
                Scanning is read-only. You only need to connect your own wallet
                to reclaim SOL or remove Ethereum permissions.
              </p>
              <small>mochioosi by neervasa00000000</small>
              <form method="dialog">
                <button type="submit" className="primary-button modal-done">
                  Close
                </button>
              </form>
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}

function ActivityTable({
  activities,
  address,
  chain,
}: {
  activities: Activity[];
  address: string;
  chain: Scan["chain"];
}) {
  return (
    <div
      className="table-scroll compact-activity"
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
            const flows = item.transfers.filter(
              (t) => t.source === address || t.destination === address,
            );
            const flow = flows[0];
            const outgoing = flow?.source === address;
            return (
              <tr key={item.signature}>
                <td>
                  <div className="activity-type">
                    <span
                      className={outgoing ? "flow-icon outgoing" : "flow-icon"}
                    >
                      {!flow ? (
                        <ActivityIcon size={15} />
                      ) : outgoing ? (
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
                      <span>{item.confirmed === false ? "Unconfirmed" : item.confirmed === true ? "Confirmed" : item.status}</span>
                    </div>
                  </div>
                </td>
                <td>
                  {
                    <a
                      className="tx-link"
                      href={explorerTxUrl(chain, item.signature)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {short(item.signature, 5)}
                      <ExternalLink size={12} />
                    </a>
                  }
                </td>
                <td className="mono">
                  {flows.length > 1 ? (
                    <details>
                      <summary>{flows.length} transfers</summary>
                      {flows.map((leg, index) => (
                        <div
                          key={index}
                          className={
                            leg.source === address ? "amount-out" : "amount-in"
                          }
                        >
                          {leg.source === address ? "−" : "+"}
                          {quantity(leg.amount)} {leg.symbol}
                        </div>
                      ))}
                    </details>
                  ) : flow ? (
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
