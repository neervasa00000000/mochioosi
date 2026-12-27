"use client";

import { FormEvent, useMemo, useState } from "react";
import { Check, Clock, ShieldCheck, X } from "lucide-react";
import { Coin, Fox } from "@/components/marks";
import type { PublicCheck } from "./types";
import "./wl.css";

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

function verdictClass(result: PublicCheck["result"]) {
  if (result === "FAIL" || result === "ERROR") return "fail";
  if (result === "PASS") return "pass";
  return "pending";
}

function ownershipMessage(wallet: string, issuedAt: string) {
  return (
    "Mochioosi allowlist ownership proof\nWallet: " +
    wallet.toLowerCase() +
    "\nIssued: " +
    issuedAt +
    "\nThis signature does not grant token access or spending rights."
  );
}

export function CheckerApp() {
  const [address, setAddress] = useState("");
  const [xUsername, setXUsername] = useState("");
  const [postLink, setPostLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PublicCheck | null>(null);
  const [ownership, setOwnership] = useState<{
    signature: string;
    issuedAt: string;
  } | null>(null);

  const canSubmit = useMemo(
    () => Boolean(address.trim() && xUsername.trim() && postLink.trim()),
    [address, xUsername, postLink],
  );

  async function proveOwnership() {
    setError("");
    const wallet = address.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
      setError("Enter the public Ethereum address before signing.");
      return;
    }
    const ethereum = (window as Window & { ethereum?: EthereumProvider })
      .ethereum;
    if (!ethereum) {
      setError(
        "No Ethereum wallet is installed. You can still apply with the public address only.",
      );
      return;
    }
    try {
      const accounts = (await ethereum.request({
        method: "eth_requestAccounts",
      })) as string[];
      const connected = String(accounts[0] || "").toLowerCase();
      if (connected !== wallet.toLowerCase()) {
        setError(
          "The connected wallet does not match the pasted public address.",
        );
        return;
      }
      const issuedAt = new Date().toISOString();
      const signature = String(
        await ethereum.request({
          method: "personal_sign",
          params: [ownershipMessage(wallet, issuedAt), connected],
        }),
      );
      setOwnership({ signature, issuedAt });
    } catch {
      setError("The wallet did not complete the ownership signature.");
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/wl/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: address.trim(),
          xUsername: xUsername.trim(),
          postLink: postLink.trim(),
          signature: ownership?.signature,
          issuedAt: ownership?.issuedAt,
        }),
      });
      const payload = (await response.json()) as PublicCheck & { error?: string };
      if (!response.ok || payload.result === "ERROR" || payload.error) {
        setError(
          payload.error ||
            "Live chain data could not be fetched. No allowlist result is shown.",
        );
        return;
      }
      setResult(payload);
    } catch {
      setError(
        "The checker could not reach the server. No allowlist result is shown.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="wl-shell home">
      <header className="mast">
        <a className="wordmark" href="/">
          <Fox brand mood="idle" />
          mochioosi
        </a>
        <a className="saved-trigger" href="/">
          Wallet explorer
        </a>
      </header>
      <main className="wl-main">
        <h1>
          Allowlist <em>check.</em>
        </h1>
        <p className="wl-lead">
          Paste a public Ethereum address. The checker reads live chain data and
          returns FAIL or PENDING MANUAL CHECK. It never asks for a seed phrase
          or private key.
        </p>
        <form className="wl-form" onSubmit={onSubmit}>
          <label>
            Public Ethereum wallet
            <input
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
                setOwnership(null);
              }}
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="off"
              placeholder="0x…"
              required
            />
            <span className="wl-help">
              Public address only. Optional signature only proves you control
              that wallet.
            </span>
          </label>
          <label>
            X username
            <input
              value={xUsername}
              onChange={(event) => setXUsername(event.target.value)}
              autoCapitalize="none"
              autoComplete="off"
              placeholder="yourname"
              required
            />
          </label>
          <label>
            X post link
            <input
              value={postLink}
              onChange={(event) => setPostLink(event.target.value)}
              autoCapitalize="none"
              autoComplete="off"
              placeholder="https://x.com/yourname/status/…"
              required
            />
            <span className="wl-help">
              X proof is reviewed by a person. The checker never auto-passes it.
            </span>
          </label>
          <div className="wl-actions">
            <button
              className="primary-button"
              type="submit"
              disabled={loading || !canSubmit}
            >
              {loading ? "Checking live wallet…" : "Check wallet"}
            </button>
            <button
              className="wl-secondary"
              type="button"
              onClick={proveOwnership}
              disabled={loading}
            >
              Optional: prove ownership
            </button>
            {ownership && (
              <span className="wl-help">
                <ShieldCheck size={14} /> Ownership signature ready
              </span>
            )}
          </div>
        </form>
        {error && (
          <p className="wl-error" role="alert">
            {error}
          </p>
        )}
        {result && result.result !== "ERROR" && (
          <section className="wl-result" aria-live="polite">
            <p className={"wl-verdict " + verdictClass(result.result)}>
              {result.result}
            </p>
            <p className="wl-help wl-wallet-line">
              <Coin chain="ethereum" />
              <span className="mono">{result.wallet}</span>
              {result.ownershipVerified ? " · ownership verified" : ""}
            </p>
            <dl className="wl-metrics">
              <div>
                <dt>Wallet age</dt>
                <dd>{result.summary.walletAgeLabel}</dd>
              </div>
              <div>
                <dt>Balance USD</dt>
                <dd>
                  {result.summary.balanceUsd === null
                    ? "Unavailable"
                    : "$" + result.summary.balanceUsd.toFixed(2)}
                </dd>
              </div>
              <div>
                <dt>NFTs held</dt>
                <dd>{result.summary.nftsHeld}</dd>
              </div>
              <div>
                <dt>NFTs sold</dt>
                <dd>{result.summary.nftsSold}</dd>
              </div>
              <div>
                <dt>Median hold days</dt>
                <dd>
                  {result.summary.medianHoldDays === null
                    ? "None"
                    : result.summary.medianHoldDays.toFixed(1)}
                </dd>
              </div>
              <div>
                <dt>Fast flips</dt>
                <dd>{result.summary.fastFlips}</dd>
              </div>
              <div>
                <dt>Linked wallet warning</dt>
                <dd>{result.summary.linkedWarning}</dd>
              </div>
            </dl>
            <ol className="wl-rules">
              {result.rules.map((rule) => (
                <li key={rule.id}>
                  <div className="wl-rule-head">
                    <span
                      className={
                        "wl-mark " +
                        (rule.id === "twitter"
                          ? "wait"
                          : rule.pass
                            ? "ok"
                            : "no")
                      }
                    >
                      {rule.id === "twitter" ? (
                        <Clock size={16} aria-label="Pending manual check" />
                      ) : rule.pass ? (
                        <Check size={16} aria-label="Pass" />
                      ) : (
                        <X size={16} aria-label="Fail" />
                      )}
                    </span>
                    <span>{rule.label}</span>
                  </div>
                  <p>Found: {rule.found}</p>
                  <p className="wl-help">{rule.detail}</p>
                  {rule.evidence.length > 0 && (
                    <div className="wl-evidence">
                      {rule.evidence.map((item) => (
                        <a
                          key={item.href + item.label}
                          href={item.href}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {item.label}
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
            {result.heldNotes.length > 0 && (
              <div className="wl-notes">
                <h2>Held bought or minted NFTs</h2>
                <ul>
                  {result.heldNotes.slice(0, 8).map((note) => (
                    <li key={note.contract + note.tokenId}>
                      <a href={note.opensea} target="_blank" rel="noreferrer">
                        {note.name}
                      </a>
                      {" · "}
                      {note.holdDays.toFixed(1)} days · {note.acquiredBy}
                      {" · floor "}
                      {note.floorUsd === null
                        ? "unavailable"
                        : "$" + note.floorUsd.toFixed(2)}
                    </li>
                  ))}
                </ul>
                {result.heldNotes.length > 8 && (
                  <p className="wl-help">
                    Showing 8 of {result.heldNotes.length} bought or minted NFTs
                    still held.
                  </p>
                )}
              </div>
            )}
            <div className="wl-sources">
              <p>Checked {new Date(result.checkedAt).toLocaleString()}</p>
              {result.sources.map((source) => (
                <p key={source.name + source.fetchedAt}>
                  Source · {source.name} · fetched{" "}
                  {new Date(source.fetchedAt).toLocaleString()}
                </p>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
