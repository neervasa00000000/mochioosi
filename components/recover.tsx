"use client";

import {
  reviewedCalls,
  reviewedSolana,
  permissionRead,
  permissionValue,
} from "@/lib/review";
import { PERMIT2, spenderName } from "@/lib/recover-eth-spenders";
import { Fox } from "./marks";
import { useEffect, useMemo, useState } from "react";
import { Buffer } from "buffer";
import { Transaction } from "@solana/web3.js";
import {
  ExternalLink,
  Check,
  LoaderCircle,
  ShieldCheck,
  Unlock,
  Wallet,
} from "lucide-react";
import { explorerAddressUrl } from "@/lib/chains";
import {
  ETHEREUM_CHAIN_ID,
  ethereumChainName,
  expectedContract,
  isEthereumMainnet,
  lookalikeToken,
} from "@/lib/recover-eth-tokens";
import { SolRecovery } from "./sol-recovery";
import { actionSnapshot, selectActions } from "@/lib/recovery-preview";
import { short } from "@/lib/format";
import type { RecoverItem } from "@/lib/recover-classify";
import type { Scan } from "@/lib/types";

if (typeof window !== "undefined" && !window.Buffer) {
  window.Buffer = Buffer;
}

type Report = {
  address: string;
  chain: Scan["chain"];
  items: RecoverItem[];
  reclaimableSol: number;
  warnings: string[];
};

type Phase = "idle" | "preparing" | "signing" | "sending" | "refreshing";

type SolanaProvider = {
  publicKey?: { toString(): string };
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  signTransaction: (transaction: Transaction) => Promise<Transaction>;
};

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (value: string) => void) => void;
  removeListener?: (event: string, listener: (value: string) => void) => void;
};

declare global {
  interface Window {
    Buffer: typeof Buffer;
    solana?: SolanaProvider;
    solflare?: SolanaProvider;
    ethereum?: EthereumProvider;
  }
}

function solanaProvider() {
  return window.solana ?? window.solflare ?? null;
}

async function readJson<T>(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || "Request failed.");
  return payload;
}

export function RecoverPanel({
  scan,
  acting,
  setActing,
  onNotice,
  onError,
}: {
  scan: Scan;
  acting: boolean;
  setActing: (value: boolean) => void;
  onNotice: (value: string) => void;
  onError: (value: string) => void;
}) {
  const [endBlock, setEndBlock] = useState<string | null>("latest");
  const [approvalPause, setApprovalPause] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [review, setReview] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [wallet, setWallet] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [burnAck, setBurnAck] = useState(false);
  const [lookalikeAck, setLookalikeAck] = useState(false);
  const [walletChain, setWalletChain] = useState("");
  const [providers, setProviders] = useState<
    { name: string; provider: EthereumProvider }[]
  >([]);
  const [provider, setProvider] = useState<EthereumProvider | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const live = scan.mode === "live";
  useEffect(() => {
    setReport(null);
    setSelected([]);
    setBurnAck(false);
    setReview(false);
    setLookalikeAck(false);
    setPhase("idle");
    if (scan.mode === "live" && scan.chain !== "bitcoin") void load();
  }, [scan.address, scan.mode, scan.chain]);
  useEffect(() => {
    if (scan.chain !== "ethereum") return;
    // Discover extensions without asking any of them for an account or network.
    function announce(event: Event) {
      const detail = (event as CustomEvent).detail;
      if (
        typeof detail?.provider?.request !== "function" ||
        typeof detail.info?.name !== "string"
      )
        return;
      const name = detail.info.name
        .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
        .trim()
        .slice(0, 50);
      if (!name) return;
      setProviders((old) =>
        old.some((item) => item.provider === detail.provider)
          ? old
          : [...old, { name, provider: detail.provider }],
      );
    }
    window.addEventListener("eip6963:announceProvider", announce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () =>
      window.removeEventListener("eip6963:announceProvider", announce);
  }, [scan.chain]);
  useEffect(() => {
    if (!provider) return;
    const resetReview = () => {
      setReview(false);
      setLookalikeAck(false);
      setConnectionError("");
    };
    const changed = (accounts: unknown) => {
      setWallet(Array.isArray(accounts) ? String(accounts[0] ?? "") : "");
      resetReview();
    };
    const network = (chain: string) => {
      setWalletChain(String(chain));
      resetReview();
    };
    const disconnected = () => {
      changed([]);
      setProvider(null);
      setWalletChain("");
    };
    provider.on?.("accountsChanged", changed);
    provider.on?.("chainChanged", network);
    provider.on?.("disconnect", disconnected);
    return () => {
      provider.removeListener?.("accountsChanged", changed);
      provider.removeListener?.("chainChanged", network);
      provider.removeListener?.("disconnect", disconnected);
    };
  }, [provider]);
  useEffect(() => {
    if (
      !report ||
      scan.chain !== "ethereum" ||
      endBlock === null ||
      approvalPause ||
      loading ||
      acting
    )
      return;
    const abort = new AbortController();
    let attempts = 0;
    let timer = setTimeout(next, scan.oldestReached ? 2400 : 4600);
    async function next() {
      try {
        const page = await readJson<
          Pick<Report, "items" | "warnings"> & { nextBlock: number | null }
        >("/api/recover?address=" + scan.address + "&toBlock=" + endBlock, {
          signal: abort.signal,
        });
        if (abort.signal.aborted) return;
        if (
          page.nextBlock !== null &&
          (!Number.isSafeInteger(page.nextBlock) ||
            page.nextBlock < 0 ||
            (endBlock !== "latest" && page.nextBlock >= Number(endBlock)))
        )
          throw new Error("Invalid block range");
        setReport((old) => {
          if (!old) return old;
          const items = new Map(old.items.map((item) => [item.id, item]));
          for (const item of page.items)
            if (!items.has(item.id)) items.set(item.id, item);
          return {
            ...old,
            items: [...items.values()],
            warnings: [...new Set([...old.warnings, ...page.warnings])],
          };
        });
        setEndBlock(page.nextBlock === null ? null : String(page.nextBlock));
      } catch {
        if (abort.signal.aborted) return;
        if (++attempts < 3) {
          timer = setTimeout(next, attempts * 6000);
          return;
        }
        setApprovalPause(
          "We couldn’t load older permissions. Resume checks to try again.",
        );
      }
    }
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [
    scan.address,
    scan.chain,
    scan.oldestReached,
    report,
    endBlock,
    approvalPause,
    loading,
    acting,
  ]);
  const matching =
    wallet &&
    (scan.chain === "ethereum"
      ? wallet.toLowerCase() === scan.address.toLowerCase()
      : wallet === scan.address);

  const items = useMemo(() => {
    if (!report) return [];
    return report.items.map((item) => {
      if (item.symbol || !item.mint) return item;
      const asset = scan.assets.find((entry) => entry.mint === item.mint);
      if (!asset) return item;
      return { ...item, symbol: asset.symbol, name: asset.name };
    });
  }, [report, scan.assets]);
  const actionable = useMemo(
    () => items.filter((item) => item.actionable),
    [items],
  );
  const chosen = actionable.filter((item) => selected.includes(item.id));
  const lookalikes = chosen.filter((item) =>
    lookalikeToken(item.symbol, item.mint || item.account),
  );
  const wrongChain =
    scan.chain === "ethereum" &&
    Boolean(wallet) &&
    Boolean(walletChain) &&
    !isEthereumMainnet(walletChain);
  async function load() {
    if (!live) return;
    setLoading(true);
    onError("");
    try {
      const next = await readJson<Report>(
        "/api/recover?address=" + encodeURIComponent(scan.address),
      );
      setReport(next);
      setEndBlock("latest");
      setApprovalPause("");
      setSelected(
        next.items
          .filter(
            (item) =>
              item.actionable &&
              scan.chain === "solana" &&
              ["close", "excess-rent", "pump-claim"].includes(item.kind) &&
              !lookalikeToken(item.symbol, item.mint || item.account),
          )
          .map((item) => item.id)
          .slice(0, 80),
      );
      setBurnAck(false);
      setReview(false);
      setLookalikeAck(false);
    } catch (cause) {
      if (scan.chain === "ethereum") {
        setReport({
          address: scan.address,
          chain: "ethereum",
          items: [],
          warnings: [
            "Quick preview unavailable. Checking approval events by block.",
          ],
          reclaimableSol: 0,
        });
        setEndBlock("latest");
        setApprovalPause("");
        setSelected([]);
        setReview(false);
        setLookalikeAck(false);
        return;
      }
      onError(
        cause instanceof Error
          ? cause.message
          : "Recoverable accounts could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function connectEthereum(extension: EthereumProvider) {
    setConnecting(true);
    setConnectionError("");
    setReview(false);
    setLookalikeAck(false);
    setProvider(null);
    setWallet("");
    setWalletChain("");
    try {
      const accounts = await extension.request({
        method: "eth_requestAccounts",
      });
      if (!Array.isArray(accounts) || !/^0x[0-9a-f]{40}$/i.test(accounts[0]))
        throw new Error();
      const chain = await extension.request({ method: "eth_chainId" });
      setProvider(extension);
      setWallet(accounts[0]);
      setWalletChain(String(chain));
      setChoosing(false);
    } catch (error) {
      setConnectionError(
        (error as { code?: number })?.code === 4001
          ? "Connection cancelled. You can still browse permissions."
          : "Couldn’t connect. Choose an Ethereum account in your wallet app, then try again. A Solana-only account won’t work here.",
      );
    } finally {
      setConnecting(false);
    }
  }
  async function switchNetwork() {
    if (!provider) return;
    setConnecting(true);
    setConnectionError("");
    setReview(false);
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: ETHEREUM_CHAIN_ID }],
      });
      const chain = String(await provider.request({ method: "eth_chainId" }));
      setWalletChain(chain);
      if (!isEthereumMainnet(chain)) throw new Error();
    } catch {
      setConnectionError(
        "Switch to Ethereum Mainnet in your wallet, then reconnect here. No permissions were changed.",
      );
    } finally {
      setConnecting(false);
    }
  }
  async function connect() {
    onError("");
    if (scan.chain === "ethereum") {
      setConnectionError("");
      setChoosing(!choosing);
      return;
    }
    try {
      const provider = solanaProvider();
      if (!provider)
        throw new Error(
          "Install a Solana wallet such as Phantom or Solflare to reclaim SOL.",
        );
      const result = await provider.connect();
      setWallet(result.publicKey.toString());
    } catch (cause) {
      onError(
        cause instanceof Error
          ? cause.message
          : "Wallet connection was cancelled.",
      );
    }
  }

  function toggleSelection(ids: string[], checked: boolean) {
    setBurnAck(false);
    setReview(false);
    setLookalikeAck(false);
    if (scan.chain === "solana") {
      setSelected((current) => selectActions(items, current, ids, checked));
      return;
    }
    setSelected((current) =>
      checked
        ? [...new Set([...current, ...ids])]
        : current.filter((id) => !ids.includes(id)),
    );
  }

  async function run(ids: string[]) {
    if (!matching) {
      onError("Connect the same wallet as the scanned address before signing.");
      return;
    }
    if (!ids.length) {
      onError("Choose at least one recoverable item.");
      return;
    }
    if (
      items.some((item) => ids.includes(item.id) && item.kind === "burn") &&
      !burnAck
    ) {
      onError(
        "Confirm that the selected tokens will be destroyed before signing.",
      );
      return;
    }
    if (
      items.some(
        (item) =>
          ids.includes(item.id) &&
          lookalikeToken(item.symbol, item.mint || item.account),
      ) &&
      !lookalikeAck
    ) {
      onError("Confirm the lookalike token contracts before revoking them.");
      return;
    }
    setReview(false);
    setActing(true);
    setPhase("preparing");
    onError("");
    try {
      const prepare = (selection: RecoverItem[]) =>
        readJson<{
          chain: string;
          transactions?: string[];
          calls?: { id: string; to: string; data: string }[];
        }>("/api/recover/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            address: scan.address,
            itemIds: selection.map((item) => item.id),
            reviewed: selection.map(actionSnapshot),
          }),
        });
      if (!chosen.length || chosen.length !== ids.length)
        throw new Error("Refresh and review the selection again.");
      if (scan.chain === "ethereum") {
        const ethereum = provider;
        if (!ethereum) throw new Error("Connect an Ethereum wallet first.");
        const network = String(
          await ethereum.request({ method: "eth_chainId" }),
        );
        setWalletChain(network);
        if (!isEthereumMainnet(network))
          throw new Error(
            "Switch to Ethereum and review your selection again.",
          );
        for (const item of chosen) {
          setPhase("preparing");
          const prepared = await prepare([item]);
          if (prepared.chain !== "ethereum")
            throw new Error("Unexpected network.");
          const [call] = reviewedCalls([item], prepared.calls);
          const read = async () =>
            permissionValue(
              item,
              await ethereum.request({
                method: "eth_call",
                params: [permissionRead(item, scan.address), "latest"],
              }),
            );
          const expected = item.tokenId
            ? BigInt(item.spender!)
            : item.kind === "operator"
              ? 1n
              : BigInt(item.allowance!);
          if ((await read()) !== expected)
            throw new Error("Approval changed. Refresh and review again.");
          const accounts = await ethereum.request({ method: "eth_accounts" });
          if (
            !Array.isArray(accounts) ||
            String(accounts[0]).toLowerCase() !== scan.address ||
            !isEthereumMainnet(
              String(await ethereum.request({ method: "eth_chainId" })),
            )
          )
            throw new Error(
              "Account or network changed. Reconnect the scanned Ethereum wallet.",
            );
          setPhase("signing");
          const hash = (await ethereum.request({
            method: "eth_sendTransaction",
            params: [
              {
                from: scan.address,
                to: call.to,
                data: call.data,
                value: "0x0",
                chainId: ETHEREUM_CHAIN_ID,
              },
            ],
          })) as string;
          if (!/^0x[\da-f]{64}$/i.test(hash))
            throw new Error(
              "No valid receipt hash returned. Check your wallet before retrying.",
            );
          onNotice("Revoke submitted · " + short(hash, 6));
          setPhase("sending");
          await waitForEthereumReceipt(ethereum, hash);
          if (
            !isEthereumMainnet(
              String(await ethereum.request({ method: "eth_chainId" })),
            ) ||
            (await read()) !== 0n
          )
            throw new Error(
              "Transaction mined. Could not confirm that permission was cleared. Check your wallet before retrying.",
            );
          onNotice("Revoke confirmed: " + short(hash, 6));
          setPhase("signing");
        }
      } else {
        const provider = solanaProvider();
        if (!provider) throw new Error("Connect a Solana wallet first.");
        const prepared = await prepare(chosen);
        if (prepared.chain !== "solana") throw new Error("Unexpected network.");
        for (const encoded of reviewedSolana(
          scan.address,
          chosen,
          prepared.transactions,
        )) {
          setPhase("signing");
          const transaction = Transaction.from(Buffer.from(encoded, "base64"));
          if (provider.publicKey?.toString() !== scan.address) {
            setWallet(provider.publicKey?.toString() ?? "");
            throw new Error(
              "Your wallet account changed. Reconnect the scanned address.",
            );
          }
          const reviewed = transaction.serializeMessage();
          const signed = await provider.signTransaction(transaction);
          if (!Buffer.from(reviewed).equals(signed.serializeMessage()))
            throw new Error(
              "The signed instructions changed. Submission cancelled.",
            );
          setPhase("sending");
          const sent = await readJson<{
            signature: string;
            confirmed: boolean;
          }>("/api/recover/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              address: scan.address,
              signedTransaction: signed.serialize().toString("base64"),
            }),
          });
          if (!sent.confirmed)
            throw new Error(
              "Submitted, awaiting Solana confirmation. Check this signature before retrying · " +
                sent.signature,
            );
          onNotice("Confirmed recover transaction " + short(sent.signature, 6));
        }
      }
      setPhase("refreshing");
      await load();
    } catch (cause) {
      onError(
        cause instanceof Error
          ? cause.message
          : "The wallet action could not be completed.",
      );
    } finally {
      setActing(false);
      setPhase("idle");
    }
  }

  if (!live) {
    return (
      <section className="data-panel recover-panel">
        <div className="panel-heading">
          <div>
            <h2>{scan.chain === "ethereum" ? "Revoke" : "Recover"}</h2>
            <p>Scan a live address first.</p>
          </div>
        </div>
      </section>
    );
  }

  if (scan.chain === "solana") {
    return (
      <SolRecovery
        scan={scan}
        items={items}
        chosen={chosen}
        warnings={report?.warnings}
        loading={loading}
        wallet={wallet}
        phase={phase}
        refresh={load}
        connect={connect}
        toggle={toggleSelection}
        confirm={() => run(selected)}
        burnAck={burnAck}
        acknowledge={setBurnAck}
      />
    );
  }

  if (scan.chain !== "ethereum") return null;
  const groups = items.length
    ? [{ title: "Who can move your tokens", items }]
    : [];
  return (
    <section className="data-panel recover-panel">
      <div className="panel-heading">
        <div>
          <h2>Revoke approvals</h2>
          <p>
            Choose which apps or addresses should lose access. Your tokens stay
            in your wallet.
          </p>
        </div>
        <div className="recover-actions">
          <button
            className="secondary-button"
            onClick={load}
            disabled={loading || acting}
          >
            {loading ? <Fox mood="loading" /> : <Unlock size={14} />}
            {report ? "Refresh" : "Find approvals"}
          </button>
          <button
            className="primary-button"
            onClick={connect}
            disabled={acting || loading || connecting}
            aria-expanded={choosing}
          >
            <Wallet size={14} />
            {choosing
              ? "Close wallet list"
              : wallet
                ? "Change wallet"
                : "Connect Ethereum wallet"}
          </button>
        </div>
      </div>
      {choosing && (
        <div className="eth-chooser">
          <strong>Choose an Ethereum wallet</strong>
          <p>
            In the extension, select {short(scan.address, 6)} on Ethereum
            Mainnet. A Solana-only account can’t remove these permissions.
          </p>
          {providers.length ? (
            providers.map(({ name, provider }, i) => (
              <button
                key={i}
                className="secondary-button"
                disabled={connecting || acting}
                onClick={() => connectEthereum(provider)}
              >
                {name}
              </button>
            ))
          ) : window.ethereum ? (
            <button
              className="secondary-button"
              disabled={connecting || acting}
              onClick={() => connectEthereum(window.ethereum!)}
            >
              Use browser wallet
            </button>
          ) : (
            <p>
              No Ethereum wallet detected. Open this page in your wallet’s
              browser or enable its extension and reload.
            </p>
          )}
        </div>
      )}
      {connecting && (
        <p className="recover-loading" role="status">
          Check the request in your wallet…
        </p>
      )}
      {connectionError && (
        <p className="recover-warning" role="alert">
          {connectionError}
        </p>
      )}
      {loading && (
        <p role="status" className="recover-loading">
          Reading approvals…
        </p>
      )}
      {acting && (
        <ol className="recover-steps" aria-label="Recover progress">
          {(
            [
              ["preparing", "Check permissions and prepare"],
              ["signing", "Review the change in your wallet"],
              ["sending", "Wait for Ethereum to confirm"],
              ["refreshing", "Reload the remaining approvals"],
            ] as const
          ).map(([key, label], index) => (
            <li
              key={key}
              className={
                phase === key ? "active" : stepDone(phase, key) ? "done" : ""
              }
            >
              <span>{index + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      )}
      {report && (
        <>
          <div className="history-progress">
            <div role="status">
              <strong>
                {endBlock !== null && !approvalPause && !acting && (
                  <Fox mood="loading" />
                )}
                {endBlock === null
                  ? "Reached the start of Ethereum history"
                  : approvalPause || acting
                    ? "Approval scan paused"
                    : "Checking approval history"}
              </strong>
              <span>
                {approvalPause ||
                  (endBlock === null
                    ? "Check the notices below for any gaps."
                    : endBlock === "latest"
                      ? "Checking the newest permissions first…"
                      : "Checking records before block " +
                        Number(endBlock).toLocaleString())}
              </span>
            </div>
            {endBlock !== null && (
              <button
                className="secondary-button"
                disabled={acting || loading}
                onClick={() =>
                  setApprovalPause(
                    approvalPause
                      ? ""
                      : "Earlier permissions may still be missing.",
                  )
                }
              >
                {approvalPause ? "Resume checks" : "Pause checks"}
              </button>
            )}
          </div>
          <div className="recover-summary">
            <div>
              <span>Approvals</span>
              <strong>
                {actionable.length +
                  (actionable.length === 1 ? " approval" : " approvals")}
              </strong>
              <span>{chosen.length} selected</span>
            </div>
            <div>
              <span>{wallet ? short(wallet, 6) : "Wallet"}</span>
              <strong>
                {!wallet
                  ? "Browsing only"
                  : !matching
                    ? "Different account"
                    : wrongChain
                      ? "Wrong network · " + ethereumChainName(walletChain)
                      : "Connected on Ethereum"}
              </strong>
              <span>
                {!wallet
                  ? "Connect only when you’re ready to remove access."
                  : !matching
                    ? "Choose " + short(scan.address, 6) + " in your wallet."
                    : wrongChain
                      ? "These permissions are on Ethereum Mainnet."
                      : "This account matches the scanned address."}
              </span>
            </div>
            {matching && wrongChain ? (
              <button
                className="primary-button"
                disabled={connecting || acting}
                onClick={switchNetwork}
              >
                Switch to Ethereum
              </button>
            ) : (
              <button
                className="primary-button"
                disabled={
                  loading || acting || connecting || !chosen.length || review
                }
                onClick={() => {
                  setReview(true);
                  setChoosing(false);
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLElement>(".approval-review")
                      ?.focus(),
                  );
                }}
              >
                <ShieldCheck size={14} /> Review selected
              </button>
            )}
          </div>
          {review && (
            <section className="approval-review" tabIndex={-1}>
              <h3>
                Review {chosen.length} Ethereum{" "}
                {chosen.length === 1 ? "transaction" : "transactions"}
              </h3>
              <p>
                Wallet <bdi className="mono">{scan.address}</bdi>
              </p>
              {chosen.map((item) => (
                <ActionVisual key={item.id} item={item} />
              ))}
              <p>
                Your wallet will ask you to confirm each change separately. Each
                costs an Ethereum network fee. Reject any request to send ETH or
                grant new access.
              </p>
              {lookalikes.length > 0 && (
                <label className="recover-burn-ack">
                  <input
                    type="checkbox"
                    disabled={acting || loading}
                    checked={lookalikeAck}
                    onChange={(event) => setLookalikeAck(event.target.checked)}
                  />
                  I checked the full addresses. These tokens use familiar names
                  but have different contracts.
                </label>
              )}
              <button
                className="secondary-button"
                onClick={() => setReview(false)}
              >
                Back
              </button>{" "}
              <button
                className="primary-button"
                disabled={
                  acting ||
                  loading ||
                  connecting ||
                  !chosen.length ||
                  !!(
                    matching &&
                    (wrongChain || (lookalikes.length && !lookalikeAck))
                  )
                }
                onClick={() => {
                  if (matching) void run(selected);
                  else {
                    setChoosing(true);
                    requestAnimationFrame(() =>
                      document
                        .querySelector(".eth-chooser")
                        ?.scrollIntoView({ block: "center" }),
                    );
                  }
                }}
              >
                {matching ? "Continue to wallet" : "Choose Ethereum wallet"}
              </button>
            </section>
          )}
          {report.warnings.map((warning) => (
            <p className="recover-warning" key={warning}>
              {warning}
            </p>
          ))}
          {groups.length ? (
            groups.map((group) => {
              const groupIds = group.items
                .filter((item) => item.actionable)
                .map((item) => item.id);
              const groupSelected = groupIds.filter((id) =>
                selected.includes(id),
              );
              return (
                <div key={group.title} className="recover-group">
                  <div className="recover-group-head">
                    <h3>
                      {group.title}
                      <span>{group.items.length}</span>
                    </h3>
                    {groupIds.length > 0 && (
                      <label className="recover-select-all">
                        <input
                          type="checkbox"
                          checked={groupSelected.length === groupIds.length}
                          disabled={acting || loading}
                          onChange={(event) =>
                            toggleSelection(groupIds, event.target.checked)
                          }
                        />
                        Select all
                      </label>
                    )}
                  </div>
                  <ul className="recover-list">
                    {group.items.map((item) => (
                      <li key={item.id} className="recover-item">
                        <label className="recover-select">
                          <input
                            type="checkbox"
                            checked={selected.includes(item.id)}
                            disabled={!item.actionable || acting || loading}
                            onChange={(event) =>
                              toggleSelection([item.id], event.target.checked)
                            }
                          />
                          <span>
                            {!item.actionable && scan.chain === "ethereum"
                              ? "Cannot revoke"
                              : lookalikeToken(
                                    item.symbol,
                                    item.mint || item.account,
                                  )
                                ? "Lookalike " + (item.symbol || "token")
                                : labelFor(item)}
                          </span>
                        </label>
                        <ActionVisual item={item} />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          ) : (
            <p className="empty-message">
              <Check size={14} />{" "}
              {scan.chain === "ethereum"
                ? "No live approvals found in the records checked so far."
                : "Nothing recoverable found in this scan."}
            </p>
          )}
          <p className="recover-footnote">
            Changes take effect after Ethereum confirms them.{" "}
            <a href={explorerAddressUrl(scan.chain, scan.address)}>
              View wallet on Etherscan
            </a>
          </p>
        </>
      )}
    </section>
  );
}

function stepDone(phase: Phase, key: Phase) {
  const order: Phase[] = ["preparing", "signing", "sending", "refreshing"];
  return order.indexOf(phase) > order.indexOf(key);
}

async function waitForEthereumReceipt(
  provider: EthereumProvider,
  hash: string,
) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const receipt = (await provider.request({
      method: "eth_getTransactionReceipt",
      params: [hash],
    })) as { status?: string } | null;
    if (receipt) {
      if (receipt.status !== "0x1" && receipt.status !== "1")
        throw new Error(
          "No successful revoke receipt. Check the transaction before retrying.",
        );
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(
    "The revoke was submitted but has not confirmed yet. Refresh in a moment before sending another.",
  );
}

function ActionVisual({ item }: { item: RecoverItem }) {
  const spender = item.spender ?? "";
  const name = spenderName(spender);
  const mismatch = lookalikeToken(item.symbol, item.mint || item.account);
  const action = item.tokenId
    ? "Clear permission on NFT #" + item.tokenId
    : item.kind === "operator"
      ? "Remove collection-wide access"
      : item.kind === "permit2"
        ? "Remove spending permission through Permit2"
        : "Remove spending permission";
  const label = (item.symbol || item.name || "Unnamed asset")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .slice(0, 60);
  return (
    <div className="approval-details">
      <div>
        <strong>
          <bdi>{label}</bdi>
        </strong>{" "}
        · {action}
        {item.unlimited && (
          <span className="allowance-tag">Currently unlimited</span>
        )}
        {item.allowance && !item.unlimited && (
          <small> · Current allowance {item.allowance} base units</small>
        )}
      </div>
      <AddressLine
        title={
          item.kind === "operator" ? "Collection contract" : "Token contract"
        }
        address={item.account}
      />
      {mismatch && (
        <div className="contract-comparison">
          <strong>Different token with the same symbol</strong>
          <p>
            The contract above differs from the usual {label} contract. Only the
            permission above will change.
          </p>
          <AddressLine
            title={label + " for comparison"}
            address={expectedContract(item.symbol)}
          />
        </div>
      )}
      <AddressLine
        title={"Has access · " + (name || "Unknown address")}
        address={spender}
      />
      {item.kind === "permit2" && (
        <AddressLine title="Called contract · Permit2" address={PERMIT2} />
      )}
      {!item.actionable && <p role="alert">{item.detail}</p>}
    </div>
  );
}
function AddressLine({ title, address }: { title: string; address: string }) {
  return (
    <div className="approval-address">
      <span>{title}</span>
      <a
        className="mono"
        dir="ltr"
        href={explorerAddressUrl("ethereum", address)}
        target="_blank"
        rel="noreferrer"
      >
        {address} <ExternalLink size={12} />
      </a>
    </div>
  );
}

function labelFor(item: RecoverItem) {
  if (item.kind === "operator" && item.tokenId) return "Clear NFT approval";
  if (item.kind === "operator") return "Clear NFT operator";
  if (item.kind === "permit2") return "Revoke Permit2 approval";
  return "Revoke token approval";
}
