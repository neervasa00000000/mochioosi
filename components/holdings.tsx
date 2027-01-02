"use client";
import { useEffect, useState } from "react";
import { browserArtwork } from "@/lib/artwork";
import type { ChainId } from "@/lib/chains";
import { visibleHoldingKinds } from "@/lib/holding-kinds";

type Row = {
  image?: string;
  note?: string;
  id: string;
  name: string;
  amount: string;
  quote: number | null;
  basis: string;
};
type Page = {
  rows: Row[];
  next: string | null;
  currency: string;
  source: string;
  usdRate: number | null;
  checked: string;
};

export function Holdings({
  address,
  chain,
  filter,
  query = "",
}: {
  address: string;
  chain: ChainId;
  filter: string;
  query?: string;
}) {
  const kinds = visibleHoldingKinds(chain, filter);
  const kindKey = kinds.join("|");
  const [kind, setKind] = useState(kinds[0] || "");
  useEffect(() => {
    const next = kindKey ? kindKey.split("|") : [];
    if (!next.includes(kind)) setKind(next[0] || "");
  }, [kindKey, kind]);
  if (!kinds.length) return null;
  const active = kinds.includes(kind) ? kind : kinds[0];
  return (
    <section className="holdings">
      <h3>
        {chain === "bitcoin"
          ? filter === "nft"
            ? "Inscriptions"
            : "Bitcoin tokens and inscriptions"
          : "NFT inventory"}
      </h3>
      {kinds.length > 1 && (
        <div className="recover-actions">
          {kinds.map((item) => (
            <button
              key={item}
              className="secondary-button"
              aria-pressed={item === active}
              onClick={() => setKind(item)}
            >
              {item}
            </button>
          ))}
        </div>
      )}
      <Pages key={address + active} address={address} kind={active} query={query} />
    </section>
  );
}

function Pages({ address, kind, query }: { address: string; kind: string; query: string }) {
  const [pages, setPages] = useState<Page[]>([]),
    [cursor, setCursor] = useState(""),
    [retry, setRetry] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    (async () => {
      const res = await fetch(
        "/api/holdings?" + new URLSearchParams({ address, kind, cursor }),
        { signal: controller.signal },
      );
      const page = await res.json();
      if (!res.ok) throw new Error(page.error);
      if (page.next && page.next === cursor)
        throw new Error("The provider repeated a page. Try again later.");
      if (!controller.signal.aborted) setPages((old) => [...old, page]);
    })()
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e.message || "Couldn’t load holdings.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [address, kind, cursor, retry]);
  const last = pages.at(-1);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || error || loading || !last?.next || last.next === cursor)
      return;
    const timer = setTimeout(() => setCursor(last.next!), 1800);
    return () => clearTimeout(timer);
  }, [last, paused, loading, error, cursor]);
  const unique = new Map(
    pages.flatMap((page) =>
      page.rows.map((row) => [row.id, { row, page }] as const),
    ),
  );
  const matches = Array.from(unique.values()).filter(({ row }) =>
    !query.trim() || (row.name + " " + row.id).toLowerCase().includes(query.trim().toLowerCase())
  );
  return (
    <>
      <p role="status">
        {loading
          ? "Loading " + kind + "…"
          : error ||
            (!unique.size && !last?.next
              ? "No indexed " + kind + " found."
              : unique.size + " " + kind + " loaded")}
      </p>
      {last && (
        <small>
          {last.source} · Checked {new Date(last.checked).toLocaleString()}.
          Quotes are per unit when the index publishes one. Missing quotes stay
          blank.
        </small>
      )}
      {!loading && !error && query.trim() && !matches.length && <p className="empty-message">No collectibles match this search.</p>}
      {matches.map(({ row, page }) => (
        <div className="holding" key={row.id}>
          <div className="holding-identity">
            <Artwork row={row} />
            <div>
              <strong>{row.name}</strong>
              <small>{row.id}</small>
            </div>
          </div>
          <span>Held · {row.amount}</span>
          <div>
            {row.quote === null ? (
              "Quote unavailable"
            ) : (
              <>
                {row.quote.toLocaleString(undefined, {
                  maximumFractionDigits: 12,
                })}{" "}
                {page.currency}
                <small>
                  {row.basis}
                  {page.usdRate
                    ? " · ≈ " +
                      new Intl.NumberFormat("en-US", {
                        style: "currency",
                        currency: "USD",
                        maximumSignificantDigits: 4,
                      }).format(row.quote * page.usdRate)
                    : ""}
                </small>
              </>
            )}
          </div>
        </div>
      ))}
      {!loading && (error || last?.next) && (
        <button
          className="secondary-button"
          onClick={() => (error ? setRetry((n) => n + 1) : setPaused(!paused))}
        >
          {error ? "Retry" : paused ? "Resume loading" : "Pause loading"}
        </button>
      )}
    </>
  );
}

function Artwork({ row }: { row: Row }) {
  const src = browserArtwork(row.image);
  const [failed, setFailed] = useState("");
  if (!src || failed === src)
    return (
      <span
        className={row.note ? "holding-placeholder holding-note" : "holding-placeholder"}
        aria-label={row.note || "Artwork unavailable"}
      >
        {row.note || "—"}
      </span>
    );
  return (
    <img
      className="holding-art"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      src={src}
      width={80}
      height={80}
      alt={row.name + " artwork"}
      onError={() => setFailed(src)}
    />
  );
}
