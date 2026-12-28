"use client";
import { ThemeToggle } from "@/components/theme";

import { FormEvent, useState } from "react";
import { Fox } from "@/components/marks";
import type { ApplicantRecord } from "./types";
import "./wl.css";

export function AdminApp() {
  const [password, setPassword] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [storage, setStorage] = useState("");
  const [rows, setRows] = useState<ApplicantRecord[] | null>(null);

  async function load(search = query) {
    const response = await fetch(
      "/api/wl/admin?q=" + encodeURIComponent(search),
      { cache: "no-store" },
    );
    const payload = await response.json();
    if (!response.ok) {
      setRows(null);
      setError(payload.error || "Admin list could not be loaded.");
      return false;
    }
    setStorage(payload.storage);
    setRows(payload.applicants);
    setError("");
    return true;
  }

  async function login(event: FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/wl/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", password }),
    });
    const payload = await response.json();
    if (!response.ok) {
      setError(payload.error || "Wrong admin password.");
      return;
    }
    setPassword("");
    await load("");
  }

  async function act(wallet: string, action: "approve" | "reject") {
    const response = await fetch("/api/wl/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, wallet }),
    });
    const payload = await response.json();
    if (!response.ok) {
      setError(payload.error || "Admin action failed.");
      return;
    }
    await load();
  }

  async function logout() {
    await fetch("/api/wl/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setRows(null);
  }

  return (
    <div className="wl-shell wl-admin">
      <header className="mast">
        <a className="wordmark" href="/wl">
          <Fox brand mood="idle" />
          mochioosi
        </a>
        <ThemeToggle />
      </header>
      <main className="wl-main">
        <h1>Allowlist admin</h1>
        <p className="wl-lead">
          Search applicants, approve or reject X proof, and export the CSV. This
          page is password-protected.
        </p>
        {!rows && (
          <form className="wl-form" onSubmit={login}>
            <label>
              Admin password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            <button className="primary-button" type="submit">
              Open admin
            </button>
          </form>
        )}
        {error && (
          <p className="wl-error" role="alert">
            {error}
          </p>
        )}
        {rows && (
          <>
            <form
              className="wl-form"
              onSubmit={(event) => {
                event.preventDefault();
                void load();
              }}
            >
              <label>
                Search wallet, X username, or cluster
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <div className="wl-actions">
                <button className="primary-button" type="submit">
                  Search
                </button>
                <a className="wl-secondary" href="/api/wl/admin/export">
                  Export CSV
                </a>
                <button className="wl-secondary" type="button" onClick={logout}>
                  Log out
                </button>
              </div>
              <p className="wl-help">Storage · {storage}</p>
            </form>
            <table className="wl-admin-table">
              <thead>
                <tr>
                  <th>Wallet</th>
                  <th>X</th>
                  <th>Result</th>
                  <th>Numbers</th>
                  <th>Manual</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.wallet}>
                    <td className="mono">
                      {row.wallet}
                      <div className="wl-help">Cluster {row.clusterId}</div>
                    </td>
                    <td>
                      @{row.xUsername}
                      <div>
                        <a href={row.postLink} target="_blank" rel="noreferrer">
                          Post
                        </a>
                      </div>
                    </td>
                    <td>{row.result}</td>
                    <td>
                      Age {row.walletAgeDays?.toFixed(1) ?? "—"}d
                      <br />
                      ${row.balanceUsd?.toFixed(2) ?? "—"}
                      <br />
                      Median {row.medianHoldDays?.toFixed(1) ?? "—"}d
                      <br />
                      Flips {row.fastFlips ?? "—"}
                      <br />
                      {row.linkedWarning}
                    </td>
                    <td>
                      {row.manualStatus}
                      <div className="wl-actions">
                        <button
                          className="wl-secondary"
                          type="button"
                          onClick={() => act(row.wallet, "approve")}
                        >
                          Approve
                        </button>
                        <button
                          className="wl-secondary"
                          type="button"
                          onClick={() => act(row.wallet, "reject")}
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </main>
    </div>
  );
}
