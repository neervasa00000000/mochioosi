"use client";
import { useEthereumWallets } from "@/components/use-ethereum-wallets";
import {
  connectEthereumWallet,
  walletConnectionError,
} from "@/lib/ethereum-wallet";
import { ThemeToggle } from "@/components/theme";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Check, Clock, ShieldCheck, X } from "lucide-react";
import { Coin, Fox } from "@/components/marks";
import type { PublicCheck } from "./types";
import "./wl.css";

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

  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [signing, setSigning] = useState(false);
  const wallets = useEthereumWallets();
  const [walletIndex, setWalletIndex] = useState(0);
  const postAuthor =
    /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/status\/\d+(?:[/?#]|$)/i.exec(
      postLink.trim(),
    )?.[1];
  const inferredUsername = postAuthor?.toLowerCase() === "i" ? "" : postAuthor;
  useEffect(() => {
    if (result) resultHeading.current?.focus();
  }, [result]);

  async function proveOwnership() {
    if (signing) return;
    setError("");
    const wallet = address.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
      setError("Enter the public Ethereum address before signing.");
      return;
    }
    const ethereum = wallets[walletIndex]?.provider;
    if (!ethereum) {
      setError(
        "No Ethereum wallet is installed. You can still apply with the public address only.",
      );
      return;
    }
    setSigning(true);
    try {
      const connection = await connectEthereumWallet(ethereum);
      const connected = connection.address.toLowerCase();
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
          params: [
            "0x" +
              Array.from(
                new TextEncoder().encode(ownershipMessage(wallet, issuedAt)),
                (byte) => byte.toString(16).padStart(2, "0"),
              ).join(""),
            connected,
          ],
        }),
      );
      setOwnership({ signature, issuedAt });
    } catch (cause) {
      setError(walletConnectionError(cause));
    } finally {
      setSigning(false);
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
          xUsername: inferredUsername || xUsername.trim(),
          postLink: postLink.trim(),
          signature: ownership?.signature,
          issuedAt: ownership?.issuedAt,
        }),
      });
      const payload = (await response.json()) as PublicCheck & {
        error?: string;
      };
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
    <div className="wl-shell wl-public">
      <header className="mast">
        <a className="wordmark" href="/">
          <Fox brand mood="idle" />
          mochioosi
        </a>
        <a className="saved-trigger" href="/" aria-label="Wallet explorer">
          Explorer
        </a>
        <ThemeToggle />
      </header>
      <main className="wl-main">
        <h1>
          Check your <em>eligibility.</em>
        </h1>
        <p className="wl-lead">
          Apply for the allowlist with your Ethereum address and a link to your
          X post. We check your wallet activity first. If it qualifies, a
          reviewer checks your post.
        </p>
        <form className="wl-form" onSubmit={onSubmit}>
          <fieldset
            disabled={loading || signing}
            onChange={() => {
              setResult(null);
              setError("");
            }}
          >
            <label>
              Ethereum wallet address
              <input
                pattern="0x[0-9a-fA-F]{40}"
                title="Enter the 42-character Ethereum address beginning with 0x."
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
                Copy your public address from your wallet’s Receive screen.
              </span>
            </label>
            <label>
              X post link
              <input
                type="url"
                value={postLink}
                onChange={(event) => setPostLink(event.target.value)}
                autoCapitalize="none"
                autoComplete="off"
                placeholder="https://x.com/yourname/status/…"
                required
              />
              <span className="wl-help">
                Open your post on X, choose Share, then Copy link.
              </span>
            </label>
            {inferredUsername ? (
              <p className="wl-help">Applying as @{inferredUsername}</p>
            ) : (
              /\/status\/\d+/.test(postLink.trim()) && (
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
              )
            )}
            <details className="wl-ownership">
              <summary>Verify wallet ownership (optional)</summary>
              <p className="wl-help">
                Sign a message to confirm this address is yours. You can apply
                without connecting a wallet.
              </p>
              {wallets.length > 1 && (
                <label>
                  Wallet extension
                  <select
                    value={walletIndex}
                    onChange={(event) =>
                      setWalletIndex(Number(event.target.value))
                    }
                    disabled={signing}
                  >
                    {wallets.map((wallet, index) => (
                      <option key={index} value={index}>
                        {wallet.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                className="wl-secondary"
                type="button"
                onClick={proveOwnership}
                disabled={loading || signing}
              >
                {signing ? "Waiting for wallet…" : "Sign ownership message"}
              </button>
              {ownership && (
                <span className="wl-help">
                  <ShieldCheck size={14} /> Ownership signature ready
                </span>
              )}
            </details>
            <button
              className="primary-button"
              type="submit"
              disabled={loading || signing}
            >
              {loading ? "Checking wallet activity…" : "Check eligibility"}
            </button>
          </fieldset>
        </form>
        {error && (
          <p className="wl-error" role="alert">
            {error}
          </p>
        )}
        {result && result.result !== "ERROR" && (
          <section className="wl-result" aria-live="polite">
            <h2
              tabIndex={-1}
              ref={resultHeading}
              className={"wl-verdict " + verdictClass(result.result)}
            >
              {result.result === "PASS"
                ? "Application approved"
                : result.result === "FAIL"
                  ? "Wallet requirements not met"
                  : "Awaiting manual review"}
            </h2>
            <p className="wl-help wl-wallet-line">
              <Coin chain="ethereum" />
              <span className="mono">{result.wallet}</span>
              {result.ownershipVerified ? " · ownership verified" : ""}
            </p>
            <p>
              {result.result === "FAIL"
                ? "Check the requirements below to see which ones your wallet missed."
                : result.result === "PASS"
                  ? "Your application has been approved."
                  : "Your application is waiting for a reviewer."}
            </p>
            {result.result === "FAIL" && (
              <ul className="wl-missed">
                {result.rules
                  .filter((rule) => !rule.pass && rule.id !== "twitter")
                  .map((rule) => (
                    <li key={rule.id}>{rule.label}</li>
                  ))}
              </ul>
            )}
            <details className="wl-breakdown">
              <summary>View wallet checks and evidence</summary>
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
                      Showing 8 of {result.heldNotes.length} bought or minted
                      NFTs still held.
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
            </details>
          </section>
        )}
      </main>
    </div>
  );
}
