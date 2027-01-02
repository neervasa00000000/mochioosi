"use client";
import { solanaAssetId, WRAPPED_SOL, NATIVE_SOL } from "@/lib/asset-id";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  Plus,
  Maximize2,
  Minimize2,
  Save,
  Trash2,
  Download,
  Search,
  Copy,
  Network,
  ChevronLeft,
} from "lucide-react";
import { FlowMap, summary } from "./flow-map";
import { Fox } from "./marks";
import { short, quantity, usd } from "@/lib/format";
import { detectChain, normalizeAddress } from "@/lib/address";
import { CHAINS, explorerAddressUrl, explorerTxUrl } from "@/lib/chains";
import { combineActivity, checkPage } from "@/lib/history";
import {
  flowTotals,
  filterLegs,
  groupFlows,
  legsFor,
  type Leg,
  type Flow,
  type Point,
} from "@/lib/flows";
import {
  outgoingAfter,
  spendsOutput,
  seedTransfer,
  terminalAddress,
  terminalLabel,
} from "@/lib/trace";
import type { HistoryPage, Scan } from "@/lib/types";

const defaults = {
  direction: "all",
  mint: "",
  min: "",
  minUsd: "",
  includeSystem: false,
  start: "",
  end: "",
  query: "",
};
type Layout = Record<string, Point>;
type Trace = { name: string; legs: Leg[]; addresses: string[]; layout: Layout };
const fresh: Trace = { name: "", legs: [], addresses: [], layout: {} };
const day = (time: number) => new Date(time * 1000).toISOString().slice(0, 10);
const timeLabel = (time: number | null) =>
  time
    ? new Date(time * 1000).toISOString().slice(0, 16).replace("T", " ") +
      " UTC"
    : "Time unavailable";

export function Investigation({
  scan,
  tracing,
  openTrace,
  evidence,
  notify,
}: {
  scan: Scan;
  tracing: boolean;
  openTrace: () => void;
  evidence: () => void;
  notify: (message: string) => void;
}) {
  const root = scan.address;
  const [focus, setFocus] = useState(root);
  const [selected, setSelected] = useState("");
  const [filters, setFilters] = useState(defaults);
  const [peers, setPeers] = useState<Record<string, HistoryPage>>({});
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");
  const [full, setFull] = useState(false);
  const [limit, setLimit] = useState(12);
  const [count, setCount] = useState(30);
  const [trace, setTrace] = useState<Trace>(fresh);
  const [saved, setSaved] = useState<Trace[]>([]);
  const [positions, setPositions] = useState<Layout>({});
  const [sort, setSort] = useState("newest");
  const [board, setBoard] = useState(false);
  const [hops, setHops] = useState<Leg[]>([]);
  const [tracingRun, setTracingRun] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const sidebar = useRef<HTMLElement>(null);
  const seen = useRef(new Map<string, Set<string>>());
  const peersRef = useRef(peers);
  const hopStop = useRef(false);
  const tracingRunRef = useRef(false);
  const loadLock = useRef(false);
  const tokenSeen = useRef(new Set<string>());
  peersRef.current = peers;
  const storage = "mochioosi:traces:" + scan.chain + ":" + root;
  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem(storage) ?? "[]");
      if (Array.isArray(data)) setSaved(data.map(item => scan.chain === "solana" && Array.isArray(item.legs)
        ? { ...item, legs: item.legs.map((leg: Leg) => ({ ...leg, mint: solanaAssetId(leg.mint, leg.symbol), id: leg.mint === WRAPPED_SOL && leg.symbol === "SOL" ? leg.id.replaceAll(WRAPPED_SOL, NATIVE_SOL) : leg.id })) } : item));
    } catch {
      /* storage disabled */
    }
    return () => {
      hopStop.current = true;
      controller.current?.abort();
    };
  }, [storage]);
  useEffect(() => {
    if (!full) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [full]);
  useEffect(() => {
    setSelected("");
    setBoard(false);
    setFull(false);
    setFilters(defaults);
    setLimit(12);
  }, [tracing]);
  const current = peers[focus];
  const all = useMemo(() => {
    const unique = new Map<string, Leg>();
    for (const leg of [
      ...legsFor(root, scan.activities),
      ...Object.values(peers).flatMap((page) =>
        legsFor(page.address, page.activities),
      ),
    ])
      unique.set(leg.id, leg);
    return [...unique.values()];
  }, [scan.activities, root, peers]);
  const traceEdges = useMemo(() => groupFlows(trace.legs), [trace.legs]);
  const candidates = useMemo(() => {
    const unique = new Map<string, Leg>();
    for (const l of [...trace.legs, ...all])
      if (l.source === focus || l.destination === focus) unique.set(l.id, l);
    return [...unique.values()];
  }, [focus, all, trace.legs]);
  const assets = useMemo(
    () => new Map(candidates.map((l) => [l.mint, l.symbol.split(" #")[0]])),
    [candidates],
  );
  const prices = useMemo(
    () =>
      new Map(
        scan.assets
          .filter(
            (asset) =>
              asset.kind !== "nft" && asset.price !== null && asset.price > 0,
          )
          .map((asset) => [asset.mint, asset.price!]),
      ),
    [scan.assets],
  );
  const eligible = useMemo(
    () =>
      candidates.filter(
        (l) =>
          (filters.includeSystem ||
            (!terminalAddress(scan.chain, l.source) &&
              !terminalAddress(scan.chain, l.destination))) &&
          (!filters.minUsd ||
            (prices.get(l.mint) ?? 0) * l.amount >= Number(filters.minUsd)),
      ),
    [candidates, filters.includeSystem, filters.minUsd, prices, scan.chain],
  );
  const filtered = useMemo(
    () =>
      filterLegs(eligible, focus, filters).sort((a, b) =>
        sort === "amount" && filters.mint
          ? b.amount - a.amount
          : ((b.time ?? 0) - (a.time ?? 0)) * (sort === "oldest" ? -1 : 1),
      ),
    [eligible, filters, sort, focus],
  );
  const groups = useMemo(() => groupFlows(filtered), [filtered]);
  const selectedEdge = (tracing && board ? traceEdges : groups).find(
    (e) => e.id === selected,
  );
  const shown = selectedEdge ? selectedEdge.legs : filtered;
  const totals = flowTotals(shown, focus, prices);
  const noPrices = !shown.length || shown.length === totals.unpriced;
  const visible = groups.slice(0, limit);
  if (selectedEdge && !visible.includes(selectedEdge))
    visible.push(selectedEdge);
  const pinned = new Set(trace.legs.map((l) => l.id));
  const chain = CHAINS[scan.chain];
  const dates = useMemo(() => {
    const times = eligible.flatMap((l) => (l.time ? [l.time] : []));
    if (!times.length) return;
    const lo = times.reduce((a, b) => Math.min(a, b)),
      hi = times.reduce((a, b) => Math.max(a, b));
    const span = (hi - lo + 1) / 36;
    const buckets = Array<number>(36).fill(0);
    for (const t of times) buckets[Math.floor((t - lo) / span)]++;
    return { lo, hi, span, buckets, max: Math.max(...buckets) };
  }, [eligible]);
  function change(key: keyof typeof filters, value: string | boolean) {
    setFilters((f) => ({
      ...f,
      [key]: value,
      ...(key === "mint" ? { min: "" } : {}),
    }));
    setSelected("");
    setBoard(false);
    setLimit(12);
    setCount(30);
    if (key === "mint") setSort("newest");
  }
  function reset() {
    setFilters(defaults);
    setSelected("");
    setBoard(false);
    setCount(30);
    setLimit(12);
    setSort("newest");
  }
  function inspect(edge: Flow, fromMap = false) {
    if (fromMap && tracing) setFocus(edge.from);
    setSelected(edge.id);
    setBoard(tracing && fromMap);
    setCount(30);
    sidebar.current?.scrollTo(0, 0);
    if (window.innerWidth < 850)
      sidebar.current?.scrollIntoView({ block: "nearest" });
  }
  function choose(id: string) {
    setFocus(id);
    setError("");
    reset();
    setPositions({});
    sidebar.current?.scrollTo(0, 0);
  }
  async function load(id: string) {
    if (terminalAddress(scan.chain, id)) return peersRef.current[id] ?? null;
    if (id === root) return scan;
    const prior = peersRef.current[id];
    if (prior?.oldestReached) return prior;
    if (loadLock.current) return prior ?? null;
    loadLock.current = true;
    const abort = new AbortController();
    controller.current = abort;
    setLoading(id);
    setError("");
    try {
      const query = new URLSearchParams({ address: id });
      if (prior?.nextCursor) query.set("before", prior.nextCursor);
      const response = await fetch("/api/transactions?" + query, {
        signal: abort.signal,
      });
      if (!response.ok)
        throw new Error(
          response.status === 429
            ? "Scanner busy. Retry in a moment."
            : "History unavailable. Retry this address.",
        );
      const page: HistoryPage = await response.json();
      if (abort.signal.aborted) return prior ?? null;
      const cursors = seen.current.get(id) ?? new Set<string>();
      checkPage(page, id, prior?.nextCursor ?? null, cursors);
      if (prior?.nextCursor) cursors.add(prior.nextCursor);
      seen.current.set(id, cursors);
      const activities = combineActivity(
        prior?.activities ?? [],
        page.activities,
        scan.chain === "ethereum",
      );
      const next = { ...page, activities };
      peersRef.current = { ...peersRef.current, [id]: next };
      setPeers(peersRef.current);
      return next;
    } catch (e) {
      if (!abort.signal.aborted)
        setError(e instanceof Error ? e.message : "Could not load transfers.");
      return prior ?? null;
    } finally {
      loadLock.current = false;
      if (!abort.signal.aborted) setLoading("");
    }
  }
  async function loadSolanaTokens(id: string, page: HistoryPage | null) {
    if (scan.chain !== "solana" || id === root || tokenSeen.current.has(id))
      return page;
    setLoading(id);
    const abort = controller.current ?? new AbortController();
    controller.current = abort;
    try {
      const listed = await fetch(
        "/api/transactions?" +
          new URLSearchParams({ address: id, accounts: "1" }),
        { signal: abort.signal },
      );
      if (!listed.ok)
        throw new Error("Token history unavailable. Retry this address.");
      const data = (await listed.json()) as { tokenAccounts?: string[] };
      const accounts = data.tokenAccounts ?? [];
      let activities = page?.activities ?? [];
      const warnings = [...(page?.warnings ?? [])];
      for (const account of accounts.slice(0, 6)) {
        const response = await fetch(
          "/api/transactions?" + new URLSearchParams({ address: id, account }),
          { signal: abort.signal },
        );
        if (!response.ok) {
          warnings.push("Some token accounts could not be loaded.");
          continue;
        }
        const tokenPage: HistoryPage = await response.json();
        activities = combineActivity(activities, tokenPage.activities, false);
        warnings.push(...tokenPage.warnings);
      }
      if (accounts.length > 6)
        warnings.push(
          "Only the first 6 token accounts were read for this address.",
        );
      const next: HistoryPage = {
        address: id,
        chain: "solana",
        activities,
        nextCursor: page?.nextCursor ?? null,
        oldestReached: page?.oldestReached ?? false,
        warnings: [...new Set(warnings)],
      };
      tokenSeen.current.add(id);
      peersRef.current = { ...peersRef.current, [id]: next };
      setPeers(peersRef.current);
      return next;
    } catch {
      if (!abort.signal.aborted)
        setError("Token account history incomplete. Retry this address.");
      return page;
    } finally {
      setLoading("");
    }
  }
  async function loadHistory(id: string, pages = 1) {
    let page = peersRef.current[id] ?? null;
    for (let i = 0; i < pages; i++) {
      if (page?.oldestReached) break;
      page = (await load(id)) ?? page;
    }
    return loadSolanaTokens(id, page);
  }
  async function loadUntilHop(id: string, path: Leg[]) {
    const last = path[path.length - 1];
    let page = id === root ? scan : (peersRef.current[id] ?? null);
    const found = () =>
      outgoingAfter(
        legsFor(id, page?.activities ?? []),
        id,
        last.mint,
        last.time,
      ).find(
        (l) =>
          (scan.chain !== "bitcoin" || spendsOutput(last, l, page?.activities ?? [])) &&
          l.amount > 0 &&
          l.symbol.split(" #")[1] === last.symbol.split(" #")[1] &&
          !path.some((p) => p.signature === l.signature) &&
          !terminalAddress(scan.chain, l.destination),
      );
    if (id !== root) {
      for (let i = 0; i < 3 && !hopStop.current && !page?.oldestReached; i++) {
        if (found()) break;
        const next = await load(id);
        if (!next || next === page) {
          hopStop.current = true;
          return;
        }
        page = next;
      }
      if (!hopStop.current && !found())
        page = (await loadSolanaTokens(id, page)) ?? page;
    }
    return found();
  }
  function follow(id: string) {
    choose(id);
    if (tracing && id !== root && !trace.addresses.includes(id))
      setTrace((t) => ({ ...t, addresses: [...t.addresses, id] }));
    if (
      id !== root &&
      !terminalAddress(scan.chain, id) &&
      !peersRef.current[id] &&
      !tracingRunRef.current
    )
      void loadHistory(id, 1);
  }
  async function traceFunds(steps: number, exact?: Leg, continuePath = false) {
    if (tracingRunRef.current || loading) return;
    hopStop.current = false;
    tracingRunRef.current = true;
    setTracingRun(true);
    setError("");
    try {
      const seed =
        (continuePath ? hops[0] : undefined) ?? exact ??
        selectedEdge?.legs[0] ??
        seedTransfer(filtered, focus, filters.mint);
      if (!continuePath) setHops([]);
      if (!seed) {
        setError(
          filters.mint
            ? "No outgoing transfer of this asset is loaded for this wallet."
            : "No outgoing transfer is loaded for this wallet yet. Older history may still be loading.",
        );
        return;
      }
      if (
        !seed.time ||
        terminalAddress(scan.chain, seed.source) ||
        terminalAddress(scan.chain, seed.destination)
      ) {
        setError("Choose a dated transfer between two non-system addresses.");
        return;
      }
      pin([seed]);
      const path = continuePath && hops.length ? [...hops] : [seed];
      setHops([...path]);
      let wallet = path[path.length - 1].destination;

      for (let step = 1; step < steps; step++) {
        if (hopStop.current) break;
        if (terminalAddress(scan.chain, wallet)) {
          setError(
            "The path ends at " + terminalLabel(scan.chain, wallet) + ".",
          );
          break;
        }
        follow(wallet);
        const next = await loadUntilHop(wallet, path);
        if (hopStop.current) break;
        if (!next) {
          setError(
            "No later outgoing " +
              seed.symbol.split(" #")[0] +
              " transfer was found for " +
              short(wallet) +
              " in the loaded history.",
          );
          break;
        }
        pin([next]);
        path.push(next);
        setHops([...path]);
        wallet = next.destination;
      }
    } finally {
      tracingRunRef.current = false;
      setTracingRun(false);
    }
  }
  function pin(legs: Leg[]) {
    const additions = legs.filter((l) => !pinned.has(l.id));
    setTrace((t) => ({
      ...t,
      legs: [
        ...new Map([...t.legs, ...additions].map((l) => [l.id, l])).values(),
      ],
    }));
    if (!tracing) openTrace();
    if (!tracingRunRef.current)
      notify(
        additions.length
          ? additions.length + " added to trace"
          : "Already in trace",
      );
  }
  function save() {
    const name = trace.name.trim();
    if (!name) {
      setError("Give this trace a name before saving.");
      return;
    }
    const next = [{ ...trace, name }, ...saved.filter((t) => t.name !== name)];
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setSaved(next);
      setError("");
      notify("Saved in this browser");
    } catch {
      setError(
        "Browser storage is full or unavailable. Download the trace instead.",
      );
    }
  }
  function download() {
    const file = new Blob(
      [JSON.stringify({ chain: scan.chain, root, ...trace }, null, 2)],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = "trace-" + short(root) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <section
      className={"invest" + (full ? " invest-full" : "")}
      aria-label={tracing ? "Tracer" : "Visualizer"}
    >
      <div className="inv-top">
        <h2>{tracing ? "Tracer" : "Visualizer"}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (detectChain(address.trim()) !== scan.chain) {
              setError("Enter a public " + chain.name + " address.");
              return;
            }
            follow(normalizeAddress(address.trim(), scan.chain));
            setAddress("");
          }}
        >
          <Search size={16} />
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={"Add a " + chain.name + " address"}
            aria-label="Add wallet to investigation"
          />
          <button disabled={!!loading || !address.trim()} aria-label="Add address">
            <Plus size={17} />
          </button>
        </form>
        {focus !== root && <button className="secondary-button" onClick={() => choose(root)}>
          Starting wallet
        </button>}
        <button
          className="secondary-button"
          onClick={() => {
            setFull(false);
            evidence();
          }}
        >
          <Network size={14} />
          Connections
        </button>
        <button
          className="inv-icon"
          aria-label={full ? "Exit full screen" : "Full screen"}
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
      </div>
      {tracing && (
        <div className="inv-tools">
          <details className="trace-menu"><summary className="secondary-button">Trace options</summary><div className="trace-menu-content">
          <input
            placeholder="Name this trace"
            aria-label="Trace name"
            value={trace.name}
            maxLength={64}
            onChange={(e) => setTrace({ ...trace, name: e.target.value })}
          />
          <button className="secondary-button" onClick={save}>
            <Save size={14} />
            Save trace
          </button>
          <select
            aria-label="Open saved trace"
            value=""
            onChange={(e) => {
              const item = saved[Number(e.target.value)];
              if (item) {
                setTrace(item);
                setHops([]);
                choose(root);
              }
            }}
          >
            <option value="">Saved traces ({saved.length})</option>
            {saved.map((t, i) => (
              <option key={t.name} value={i}>
                {t.name}
              </option>
            ))}
          </select>
          <button
            className="inv-icon"
            aria-label="Download trace JSON"
            title="Download trace JSON"
            onClick={download}
          >
            <Download size={16} />
          </button>
          <button
            className="secondary-button"
            onClick={() => {
              if (
                (trace.legs.length || trace.addresses.length) &&
                !window.confirm(
                  "Start a new trace? Unsaved changes will be lost.",
                )
              )
                return;
              setTrace(fresh);
              setHops([]);
              choose(root);
            }}
          >
            New trace
          </button>
          <button className="secondary-button" disabled={tracingRun || !!loading} onClick={() => void traceFunds(4)}>Trace up to 4 hops</button>
          </div></details>
          <button
            className="primary-button"
            disabled={tracingRun || !!loading}
            onClick={() => void traceFunds(2, undefined, true)}
          >
            Trace next
          </button>
          {tracingRun && (
            <button
              className="secondary-button"
              onClick={() => {
                hopStop.current = true;
                controller.current?.abort();
                setLoading("");
              }}
            >
              Stop tracing
            </button>
          )}
        </div>
      )}
      <div className="money-summary">
        <div>
          <span>Received</span>
          <strong className="inv-in">
            {noPrices ? "—" : usd(totals.incoming)}
          </strong>
        </div>
        <div>
          <span>Sent</span>
          <strong className="inv-out">
            {noPrices ? "—" : usd(totals.outgoing)}
          </strong>
        </div>
        <div>
          <span>Net flow</span>
          <strong>{noPrices ? "—" : usd(totals.net)}</strong>
        </div>
        <p>
          For {short(focus)} · {shown.length}{" "}
          {shown.length === 1 ? "transfer" : "transfers"}
          <br />
          USD at scan time · {totals.unpriced} unpriced excluded
        </p>
      </div>
      <div className="inv-main">
        <div className="inv-stage">
          <div className="inv-key">
            <span>
              {" "}
              <i />
              Inflow
            </span>
            <span>
              <i />
              Outflow
            </span>
            <span>
              <i />
              Other wallets
            </span>
            <small>
              {tracing
                ? trace.legs.length +
                  (trace.legs.length === 1
                    ? " pinned transfer"
                    : " pinned transfers")
                : visible.length + " of " + groups.length + " flows"}
            </small>
          </div>
          <FlowMap
            key={
              (tracing ? "trace" : "map" + focus) +
              ":" +
              (tracing ? traceEdges.length : visible.length)
            }
            root={tracing ? root : focus}
            focus={focus}
            edges={tracing ? traceEdges : visible}
            extra={tracing ? [...trace.addresses, focus] : []}
            selected={selected}
            choose={choose}
            inspect={(edge) => inspect(edge, true)}
            moved={tracing ? trace.layout : positions}
            move={(p) =>
              tracing ? setTrace({ ...trace, layout: p }) : setPositions(p)
            }
          />
          <div className="inv-hint">
            {tracing ? (
              trace.legs.length ? (
                "Select a line to review or remove pinned transfers."
              ) : (
                "Choose Trace on a transfer to follow it, or + to pin it manually."
              )
            ) : (
              <>
                Drag nodes to arrange · Select a line for transfers{" "}
                {groups.length > limit && (
                  <button onClick={() => setLimit(limit + 12)}>
                    Show more flows
                  </button>
                )}
              </>
            )}
          </div>
          {dates && (
            <div className="inv-timeline">
              <div>
                <span>{day(dates.lo)}</span>
                <strong>Transfer count · UTC</strong>
                <span>{day(dates.hi)}</span>
              </div>
              <div className="inv-bars">
                {dates.buckets.map((n, i) => {
                  const start = day(dates.lo + i * dates.span),
                    end = day(Math.ceil(dates.lo + (i + 1) * dates.span) - 1);
                  return (
                    <button
                      key={i}
                      disabled={!n}
                      title={start + " – " + end + " · " + n + " transfers"}
                      aria-label={
                        start + " to " + end + ", " + n + " transfers"
                      }
                      onClick={() => {
                        reset();
                        setFilters({ ...defaults, start, end });
                      }}
                    >
                      <i
                        style={{
                          height: n
                            ? Math.max(10, (100 * n) / dates.max) + "%"
                            : "2px",
                          background:
                            (!filters.start || end >= filters.start) &&
                            (!filters.end || start <= filters.end) &&
                            n
                              ? "#ed602f"
                              : "#dedad1",
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <aside className="inv-side" ref={sidebar}>
          {selectedEdge ? (
            <>
              <button
                className="inv-back"
                onClick={() => {
                  setSelected("");
                  setBoard(false);
                }}
              >
                <ChevronLeft size={15} />
                All flows
              </button>
              <div className="inv-pair">
                <button onClick={() => follow(selectedEdge.from)}>
                  {short(selectedEdge.from)}
                </button>
                <ArrowRight size={16} />
                <button onClick={() => follow(selectedEdge.to)}>
                  {short(selectedEdge.to)}
                </button>
              </div>
              <h3>{summary(selectedEdge)}</h3>
              <button
                className="primary-button"
                disabled={!!loading}
                onClick={() =>
                  follow(
                    selectedEdge.from === focus
                      ? selectedEdge.to
                      : selectedEdge.from,
                  )
                }
              >
                Follow{" "}
                {short(
                  selectedEdge.from === focus
                    ? selectedEdge.to
                    : selectedEdge.from,
                )}{" "}
                <ArrowRight size={14} />
              </button>
              {!board && (
                <button
                  className="secondary-button"
                  onClick={() => pin(selectedEdge.legs)}
                >
                  Add flow to trace
                </button>
              )}
              <button
                className="secondary-button"
                disabled={tracingRun || !!loading}
                onClick={() => void traceFunds(4)}
              >
                Trace first transfer below
              </button>
            </>
          ) : (
            <>
              <div className="inv-focus">
                <strong title={focus}>{short(focus, 6)}</strong>
                <button
                  className="inv-icon"
                  aria-label="Copy focused address"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(focus)
                      .then(() => notify("Address copied"))
                      .catch(() => setError("Clipboard unavailable."))
                  }
                >
                  <Copy size={15} />
                </button>
                <a
                  href={explorerAddressUrl(scan.chain, focus)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open focused address in explorer"
                >
                  <ArrowUpRight size={17} />
                </a>
              </div>
              <p>
                {focus === root
                  ? "Starting wallet"
                  : current
                    ? current.activities.length +
                      (current.activities.length === 1
                        ? " transaction loaded"
                        : " transactions loaded")
                    : "Connected address"}{" "}
                · {chain.name}
              </p>
              {focus !== root &&
                !terminalAddress(scan.chain, focus) &&
                !current?.oldestReached && (
                  <button
                    disabled={!!loading}
                    className="primary-button"
                    onClick={() => void loadHistory(focus, 1)}
                  >
                    {current ? "Load older transfers" : "Expand wallet"}
                    <ArrowRight size={14} />
                  </button>
                )}
              {terminalAddress(scan.chain, focus) && (
                <p>
                  This is {terminalLabel(scan.chain, focus)}. Tracing stops
                  here.
                </p>
              )}
              {focus !== root && current?.oldestReached && (
                <p>End of provider records for this address.</p>
              )}
              {current?.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
              {tracing && trace.addresses.includes(focus) && (
                <button
                  className="inv-back"
                  onClick={() => {
                    setTrace({
                      ...trace,
                      addresses: trace.addresses.filter((id) => id !== focus),
                    });
                    choose(root);
                  }}
                >
                  Remove address pin
                </button>
              )}
            </>
          )}
          {loading && (
            <p role="status">
              <Fox mood="loading" /> Loading {short(loading)}…
            </p>
          )}
          {tracingRun && (
            <p role="status">
              <Fox mood="loading" /> Tracing later transfers of the same asset…
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          {tracing && hops.length > 0 && (
            <ol className="inv-hops">
              {hops.map((leg, index) => (
                <li key={leg.id}>
                  <strong>Hop {index + 1}</strong>
                  <button
                    className="inv-peer"
                    onClick={() => follow(leg.destination)}
                  >
                    {short(leg.source)} → {short(leg.destination)}
                  </button>
                  <span>
                    {quantity(leg.amount)} {leg.symbol}
                  </span>
                  <a
                    href={explorerTxUrl(scan.chain, leg.signature)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {timeLabel(leg.time)}
                  </a>
                </li>
              ))}
            </ol>
          )}
          {!board && (
            <div className="inv-filters">
              <input
                type="search"
                aria-label="Search transfers"
                placeholder="Address, token or transaction"
                value={filters.query}
                onChange={(e) => change("query", e.target.value)}
              />
              <select
                aria-label="Direction"
                value={filters.direction}
                onChange={(e) => change("direction", e.target.value)}
              >
                <option value="all">Both ways</option>
                <option value="in">Incoming</option>
                <option value="out">Outgoing</option>
              </select>
              <select
                aria-label="Asset"
                value={filters.mint}
                onChange={(e) => change("mint", e.target.value)}
              >
                <option value="">All assets</option>
                {[...assets].map(([id, symbol]) => (
                  <option key={id} value={id}>
                    {symbol} · {short(id)}
                  </option>
                ))}
              </select>
              <details className="inv-options">
                <summary>Date, amount and sorting</summary>
                <div className="inv-filters">
              <label>
                From · UTC
                <input
                  type="date"
                  value={filters.start}
                  onChange={(e) => change("start", e.target.value)}
                />
              </label>
              <label>
                To · UTC
                <input
                  type="date"
                  value={filters.end}
                  onChange={(e) => change("end", e.target.value)}
                />
              </label>
              {filters.mint && (
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Min. amount"
                  aria-label="Minimum token amount"
                  value={filters.min}
                  onChange={(e) => change("min", e.target.value)}
                />
              )}
              <select
                aria-label="Sort transfers"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                {filters.mint && <option value="amount">Largest first</option>}
              </select>
              <input
                type="number"
                placeholder="Min. USD"
                aria-label="Minimum USD at scan prices"
                min="0"
                step="any"
                value={filters.minUsd}
                onChange={(e) => change("minUsd", e.target.value)}
              />
              {scan.chain !== "bitcoin" && (
                <label className="system-toggle">
                  <input
                    type="checkbox"
                    checked={filters.includeSystem}
                    onChange={(e) => change("includeSystem", e.target.checked)}
                  />
                  {scan.chain === "ethereum"
                    ? "Include zero address"
                    : "Include system program"}
                </label>
              )}
                </div>
              </details>
              {(sort !== "newest" || Object.keys(defaults).some(key => filters[key as keyof typeof defaults] !== defaults[key as keyof typeof defaults])) && <button onClick={reset}>Reset filters</button>}
            </div>
          )}
          <h3>
            {shown.length.toLocaleString()}{" "}
            {shown.length === 1 ? "transfer" : "transfers"}
            {board ? " pinned" : ""}
          </h3>
          {!shown.length && (
            <p>
              {candidates.length
                ? "No matching transfers. Try resetting filters."
                : "No transfers found in the loaded records."}
            </p>
          )}
          {shown.slice(0, count).map((leg) => {
            const incoming = leg.destination === focus;
            const price = prices.get(leg.mint);
            const peer = incoming ? leg.source : leg.destination;
            const isPinned = pinned.has(leg.id);
            return (
              <div key={leg.id} className="inv-leg">
                <button
                  className={incoming ? "inv-in" : "inv-out"}
                  onClick={() => {
                    const edge = (board ? traceEdges : groups).find(
                      (e) => e.from === leg.source && e.to === leg.destination,
                    );
                    if (edge) inspect(edge, board);
                  }}
                  title="Inspect flow"
                >
                  {incoming ? (
                    <ArrowDownLeft size={16} />
                  ) : (
                    <ArrowUpRight size={16} />
                  )}
                  <b title={leg.mint}>
                    {quantity(leg.amount)} <bdi>{leg.symbol}</bdi>
                  </b>
                  {price && <small>{usd(price * leg.amount)}</small>}
                </button>
                <button
                  className="inv-icon"
                  title={
                    isPinned ? "Remove from trace" : "Add transfer to trace"
                  }
                  aria-label={
                    isPinned ? "Remove from trace" : "Add transfer to trace"
                  }
                  disabled={tracingRun}
                  onClick={() => {
                    if (!isPinned) return pin([leg]);
                    if (hops.some((hop) => hop.id === leg.id)) setHops([]);
                    setTrace((current) => ({
                      ...current,
                      legs: current.legs.filter((l) => l.id !== leg.id),
                    }));
                  }}
                >
                  {isPinned ? <Trash2 size={15} /> : <Plus size={16} />}
                </button>
                <button
                  className="inv-peer"
                  disabled={!!loading}
                  onClick={() => follow(peer)}
                  title={"Follow " + peer}
                >
                  {incoming ? "From" : "To"}{" "}
                  {terminalLabel(scan.chain, peer) || short(peer)}
                </button>
                <div className="leg-actions">
                  {leg.time &&
                    !terminalAddress(scan.chain, leg.source) &&
                    !terminalAddress(scan.chain, leg.destination) && (
                      <button
                        disabled={!!loading || tracingRun}
                        onClick={() => void traceFunds(4, leg)}
                      >
                        Trace
                      </button>
                    )}
                  <a
                    href={explorerTxUrl(scan.chain, leg.signature)}
                    target="_blank"
                    rel="noreferrer"
                    title={leg.signature}
                  >
                    {timeLabel(leg.time)} <ArrowUpRight size={12} />
                  </a>
                </div>
              </div>
            );
          })}
          {count < shown.length && (
            <button
              className="secondary-button"
              onClick={() => setCount(count + 30)}
            >
              Show more transfers
            </button>
          )}
        </aside>
      </div>
      <div className="inv-note">
        <p>{scan.chain === "bitcoin" ? "Output spends are verified; onward paths may include change." : "Paths show possible onward transfers, not proof of ownership."}</p>
        <details><summary>Evidence and coverage</summary>
        <p>
        {tracing
          ? "Pinned transfers stay on the map when you filter the list. Saved traces are local to this browser. "
          : "Map counts reflect loaded transfers, including small amounts. "}
        {scan.chain === "bitcoin"
          ? "Bitcoin links are inferred. Change may appear as spending. Transactions with multiple or unknown input addresses are excluded from flows. "
          : ""}
        {scan.chain === "solana"
          ? "Solana lookups can include one page each for up to six token accounts. "
          : ""}
        {tracing
          ? (scan.chain === "bitcoin" ? "Evidence: output spend confirmed by matching transaction outpoints. Outputs in a spending transaction can include change. " : "Evidence: possible path based on asset and time. Each hop uses the earliest later transfer found. ") + "Each step checks up to three more address pages. "
          : ""}
        A path does not prove ownership or that the same funds moved onward.
        </p></details>
      </div>
    </section>
  );
}
