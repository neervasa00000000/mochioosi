"use client";
import { useEffect, useState } from "react";
import type { ChainId } from "@/lib/chains";
type Row = {
  image?: string;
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
}: {
  address: string;
  chain: ChainId;
}) {
  const kinds =
    chain === "bitcoin" ? ["Runes", "BRC-20", "Inscriptions"] : ["NFTs"];
  const [kind, setKind] = useState(kinds[0]);
  return (
    <section className="holdings">
      <h3>
        {chain === "bitcoin"
          ? "Bitcoin tokens and inscriptions"
          : "NFT inventory"}
      </h3>
      {kinds.length > 1 && (
        <div className="recover-actions">
          {kinds.map((k) => (
            <button
              key={k}
              className="secondary-button"
              aria-pressed={k === kind}
              disabled={k === kind}
              onClick={() => setKind(k)}
            >
              {k}
            </button>
          ))}
        </div>
      )}
      <Pages key={address + kind} address={address} kind={kind} />
    </section>
  );
}
function Pages({ address, kind }: { address: string; kind: string }) {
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
      if (page.next === cursor)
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
  return (
    <>
      <p role="status">
        {loading
          ? "Loading " + kind + "…"
          : error ||
            (!unique.size && !last?.next
              ? "No indexed holdings found."
              : unique.size + " holdings loaded")}
      </p>
      {last && (
        <small>
          {last.source} · Checked {new Date(last.checked).toLocaleString()}.
          Quotes are per unit. Floors and historical sales are reference prices.
        </small>
      )}
      {Array.from(unique.values()).map(({ row, page }) => (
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
  const [failed, setFailed] = useState("");
  if (!row.image || failed === row.image)
    return (
      <span className="holding-placeholder" aria-label="Artwork unavailable">
        —
      </span>
    );
  return (
    <img
      className="holding-art"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      src={row.image}
      width={80}
      height={80}
      alt={row.name + " artwork"}
      onError={() => setFailed(row.image!)}
    />
  );
}
