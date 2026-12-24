"use client";

import { useEffect, useMemo, useState } from "react";
import { Buffer } from "buffer";
import { Transaction } from "@solana/web3.js";
import {
  ArrowRight,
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
  isEthereumMainnet,
  lookalikeToken,
} from "@/lib/recover-eth-tokens";
import { quantity, short } from "@/lib/format";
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
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [blocked, setBlocked] = useState<{ id: string; reason: string }[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [wallet, setWallet] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [burnAck, setBurnAck] = useState(false);
  const [lookalikeAck, setLookalikeAck] = useState(false);
  const [walletChain, setWalletChain] = useState("");
  const live = scan.mode === "live";
  useEffect(() => {
    setReport(null);
    setSelected([]);
    setBurnAck(false);
    setLookalikeAck(false);
    setPhase("idle");
    if (scan.mode === "live" && scan.chain !== "bitcoin") void load();
  }, [scan.address, scan.mode, scan.chain]);
  useEffect(() => {
    if (scan.chain !== "ethereum" || !window.ethereum) return;
    const provider = window.ethereum;
    const readChain = () => {
      void provider
        .request({ method: "eth_chainId" })
        .then((chainId) => setWalletChain(String(chainId)))
        .catch(() => setWalletChain(""));
    };
    readChain();
    provider.on?.("chainChanged", readChain);
    return () => provider.removeListener?.("chainChanged", readChain);
  }, [scan.chain, wallet]);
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
  const burning = chosen.some((item) => item.kind === "burn");
  const lookalikes = chosen.filter((item) =>
    lookalikeToken(item.symbol, item.mint || item.account),
  );
  const wrongChain =
    scan.chain === "ethereum" &&
    Boolean(wallet) &&
    Boolean(walletChain) &&
    !isEthereumMainnet(walletChain);
  const groups = [
    {
      title: "Close accounts and reclaim rent",
      items: items.filter((item) =>
        ["close", "unwrap", "stake-withdraw", "excess-rent", "pump-claim"].includes(
          item.kind,
        ),
      ),
    },
    {
      title: "Stop unwanted spenders",
      items: items.filter((item) =>
        ["revoke", "approval", "operator", "permit2"].includes(item.kind),
      ),
    },
    {
      title: "Burn unwanted tokens",
      items: items.filter((item) => item.kind === "burn"),
    },
  ].filter((group) => group.items.length);

  async function load() {
    if (!live) return;
    setLoading(true);
    onError("");
    try {
      const next = await readJson<Report>(
        "/api/recover?address=" + encodeURIComponent(scan.address),
      );
      setReport(next);
      setSelected(
        next.items
          .filter(
            (item) =>
              item.actionable &&
              item.kind !== "burn" &&
              !lookalikeToken(item.symbol, item.mint || item.account),
          )
          .map((item) => item.id),
      );
      setBurnAck(false);
      setLookalikeAck(false);
    } catch (cause) {
      onError(
        cause instanceof Error
          ? cause.message
          : "Recoverable accounts could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function connect() {
    onError("");
    try {
      if (scan.chain === "ethereum") {
        if (!window.ethereum)
          throw new Error("Install an Ethereum wallet such as MetaMask to revoke approvals.");
        const accounts = (await window.ethereum.request({
          method: "eth_requestAccounts",
        })) as string[];
        setWallet(accounts[0] ?? "");
        const chainId = await window.ethereum.request({ method: "eth_chainId" });
        setWalletChain(String(chainId));
        return;
      }
      const provider = solanaProvider();
      if (!provider)
        throw new Error("Install a Solana wallet such as Phantom or Solflare to reclaim SOL.");
      const result = await provider.connect();
      setWallet(result.publicKey.toString());
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : "Wallet connection was cancelled.");
    }
  }

  function toggleSelection(ids: string[], checked: boolean) {
    setBurnAck(false);
    setLookalikeAck(false);
    setSelected(current => checked
      ? [...new Set([...current, ...ids])]
      : current.filter(id => !ids.includes(id)));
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
    if (items.some((item) => ids.includes(item.id) && item.kind === "burn") && !burnAck) {
      onError("Confirm that the selected tokens will be destroyed before signing.");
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
    setBlocked([]);
    setActing(true);
    setPhase("preparing");
    onError("");
    try {
      const prepared = await readJson<{
        transactions?: string[];
        calls?: { to: string; data: string }[];
        blocked?: { id: string; reason: string }[];
      }>("/api/recover/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: scan.address, itemIds: ids }),
      });
      setPhase("signing");
      if (scan.chain === "ethereum") {
        if (!window.ethereum) throw new Error("Connect an Ethereum wallet first.");
        await ensureEthereumMainnet(window.ethereum);
        setWalletChain(ETHEREUM_CHAIN_ID);
        if (prepared.blocked?.length) {
          setBlocked(prepared.blocked);
          onNotice(
            prepared.blocked.length +
              " selected revoke" +
              (prepared.blocked.length === 1 ? "" : "s") +
              " would fail on chain and " +
              (prepared.blocked.length === 1 ? "was" : "were") +
              " not sent.",
          );
        }
        for (const call of prepared.calls ?? []) {
          const hash = (await window.ethereum.request({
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
          onNotice("Revoke submitted: " + short(hash, 6));
          setPhase("sending");
          await waitForEthereumReceipt(window.ethereum, hash);
          onNotice("Revoke confirmed: " + short(hash, 6));
          setPhase("signing");
        }
      } else {
        const provider = solanaProvider();
        if (!provider) throw new Error("Connect a Solana wallet first.");
        for (const encoded of prepared.transactions ?? []) {
          setPhase("signing");
          const transaction = Transaction.from(Buffer.from(encoded, "base64"));
          const signed = await provider.signTransaction(transaction);
          setPhase("sending");
          const sent = await readJson<{ signature: string }>("/api/recover/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              address: scan.address,
              signedTransaction: signed.serialize().toString("base64"),
            }),
          });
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

  return (
    <section className="data-panel recover-panel">
      <div className="panel-heading">
        <div>
          <h2>{scan.chain === "ethereum" ? "Revoke" : "Recover"}</h2>
          <p>
            {scan.chain === "ethereum"
              ? "The spender loses access. Tokens and NFTs stay in the wallet."
              : scan.chain === "bitcoin"
                ? "Bitcoin has no rent accounts or token approvals."
                : "Empty accounts are selected. Burns stay off until you choose them."}
          </p>
        </div>
        {scan.chain !== "bitcoin" && (
        <div className="recover-actions">
          <button className="secondary-button" onClick={load} disabled={loading || acting}>
            {loading ? <LoaderCircle className="spin" size={14} /> : <Unlock size={14} />}
            {report
              ? "Refresh"
              : scan.chain === "ethereum"
                ? "Find approvals"
                : "Find recoverable items"}
          </button>
          <button className="primary-button" onClick={connect} disabled={acting || loading}>
            <Wallet size={14} />
            {wallet ? short(wallet, 4) : "Connect wallet"}
          </button>
        </div>
        )}
      </div>
      {scan.chain !== "bitcoin" && !report && !loading ? (
        <p className="recover-preview">
          {scan.chain === "ethereum"
            ? "Approvals will appear here with what changes after each revoke."
            : "Recoverable accounts will appear here with what the wallet receives."}
        </p>
      ) : null}
      {loading && (
        <p className="loading-text recover-loading">
          <LoaderCircle className="spin" size={14} />
          {scan.chain === "ethereum"
              ? "Reading approvals."
                : "Reading recoverable accounts."}
        </p>
      )}
      {acting && (
        <ol className="recover-steps" aria-label="Recover progress">
          {(scan.chain === "ethereum"
            ? ([
                ["preparing", "Switch to Ethereum and prepare"],
                ["signing", "Confirm one revoke in the wallet"],
                ["sending", "Wait for that revoke to confirm"],
                ["refreshing", "Reload the remaining approvals"],
              ] as const)
            : ([
                ["preparing", "Prepare the exact instructions"],
                ["signing", "Approve in your wallet"],
                ["sending", "Send the signed transaction"],
                ["refreshing", "Reload the remaining items"],
              ] as const)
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
          <div className="recover-summary">
            <div>
              <span>{scan.chain === "ethereum" ? "Approvals" : "You can get back"}</span>
              <strong>
                {scan.chain === "solana"
                  ? quantity(
                      chosen
                        .filter((item) => item.kind !== "burn" || burnAck)
                        .reduce((sum, item) => sum + item.reclaimSol, 0),
                    ) + " SOL"
                  : actionable.length +
                    (actionable.length === 1 ? " approval" : " approvals")}
              </strong>
              <span>
                {chosen.length} selected
                {burning ? " · includes a burn" : ""}
              </span>
            </div>
            <div>
              <span>Wallet</span>
              <strong>
                {matching
                  ? "Connected and matching"
                  : wallet
                    ? "Connected wallet does not match"
                    : "Not connected"}
              </strong>
              {!matching && (
                <span>Connect the same wallet to sign.</span>
              )}
              {matching && wrongChain && (
                <span>
                  Wallet is on {ethereumChainName(walletChain)}. Revoke needs Ethereum.
                </span>
              )}
            </div>
            <button
              className="primary-button"
              disabled={
                loading || acting ||
                !matching ||
                !selected.length ||
                (burning && !burnAck) ||
                (lookalikes.length > 0 && !lookalikeAck)
              }
              onClick={() => run(selected)}
            >
              {acting ? <LoaderCircle className="spin" size={14} /> : <ShieldCheck size={14} />}
              {scan.chain === "solana" ? "Sign in wallet" : "Revoke selected"}
            </button>
          </div>
          {blocked.map(({id, reason}) => (
            <p className="recover-warning" key={id}>
              Revoke skipped for {items.find(item => item.id === id)?.account ?? id}. {reason}
            </p>
          ))}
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
              const groupSelected = groupIds.filter((id) => selected.includes(id));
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
                          onChange={(event) => toggleSelection(groupIds, event.target.checked)}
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
                            onChange={(event) => toggleSelection([item.id], event.target.checked)}
                        />
                          <span>
                          {!item.actionable && scan.chain === "ethereum"
                            ? "Cannot revoke"
                            : lookalikeToken(item.symbol, item.mint || item.account)
                              ? "Lookalike " + (item.symbol || "token")
                              : labelFor(item)}
                        </span>
                        </label>
                        <ActionVisual item={item} wallet={scan.address} />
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
                ? "No approvals found in this scan."
                : "Nothing recoverable found in this scan."}
            </p>
          )}
          {burning && (
            <label className="recover-burn-ack">
              <input
                type="checkbox"
                disabled={acting || loading}
                checked={burnAck}
                onChange={(event) => setBurnAck(event.target.checked)}
              />
              I understand the selected tokens and NFTs will be destroyed.
            </label>
          )}
          {lookalikes.length > 0 && (
            <label className="recover-burn-ack">
              <input
                type="checkbox"
                disabled={acting || loading}
                checked={lookalikeAck}
                onChange={(event) => setLookalikeAck(event.target.checked)}
              />
              I understand the selected lookalike contracts are not the real tokens.
              Revoking only sets those allowances to 0 and sends 0 ETH.
            </label>
          )}
          <p className="recover-footnote">
            {scan.chain === "ethereum"
              ? "A wallet may call this an approval for 0. That is the revoke. Each one confirms before the next is sent. "
              : "Closing and extra-rent withdrawals keep your remaining tokens. Burns destroy the selected balance, then return the rent. USDC, USDT and major staking tokens stay protected. "}
            {scan.chain !== "bitcoin" && (
              <a href={explorerAddressUrl(scan.chain, scan.address)}>
                Open this wallet on the explorer
              </a>
            )}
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

async function waitForEthereumReceipt(provider: EthereumProvider, hash: string) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const receipt = (await provider.request({
      method: "eth_getTransactionReceipt",
      params: [hash],
    })) as { status?: string } | null;
    if (receipt) {
      if (receipt.status === "0x0" || receipt.status === "0")
        throw new Error(
          "The revoke was mined but failed. The approval is still live.",
        );
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(
    "The revoke was submitted but has not confirmed yet. Refresh in a moment before sending another.",
  );
}

async function ensureEthereumMainnet(provider: EthereumProvider) {
  const current = String(await provider.request({ method: "eth_chainId" }));
  if (isEthereumMainnet(current)) return;
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: ETHEREUM_CHAIN_ID }],
    });
  } catch (cause) {
    const code =
      cause && typeof cause === "object" && "code" in cause
        ? Number((cause as { code?: number }).code)
        : 0;
    if (code !== 4902)
      throw new Error(
        "Switch MetaMask to Ethereum before revoking. These approvals are on Ethereum, and the wallet is on " +
          ethereumChainName(current) +
          ".",
      );
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: ETHEREUM_CHAIN_ID,
          chainName: "Ethereum Mainnet",
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://ethereum.publicnode.com"],
          blockExplorerUrls: ["https://etherscan.io"],
        },
      ],
    });
  }
  const next = String(await provider.request({ method: "eth_chainId" }));
  if (!isEthereumMainnet(next))
    throw new Error("The wallet is still not on Ethereum. Switch networks, then revoke again.");
}

function ActionVisual({ item, wallet }: { item: RecoverItem; wallet: string }) {
  const visual = item.actionable
    ? visualFor(item, wallet)
    : {
        fromTitle: "Approval still live",
        fromDetail: item.detail,
        toTitle: "Revoke blocked",
        toDetail: "The contract rejects this change, so no transaction is sent",
      };
  return (
    <div className="recover-flow" title={item.detail}>
      <FlowNode title={visual.fromTitle} detail={visual.fromDetail} />
      <div className="recover-flow-action" aria-hidden="true">
        <ArrowRight size={14} />
      </div>
      <FlowNode title={visual.toTitle} detail={visual.toDetail} accent />
    </div>
  );
}

function FlowNode({
  title,
  detail,
  accent = false,
}: {
  title: string;
  detail: string;
  accent?: boolean;
}) {
  return (
    <div className={"recover-node" + (accent ? " accent" : "")}>
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  );
}

function tokenLabel(item: RecoverItem) {
  if (item.symbol) return item.symbol;
  if (item.name) return item.name;
  return "tokens";
}

function tokenHeld(item: RecoverItem) {
  if (!item.tokenAmount) return "the current balance";
  return item.tokenAmount + " " + tokenLabel(item);
}

function visualFor(item: RecoverItem, wallet: string) {
  if (item.kind === "close") {
    return {
      fromTitle: "Empty " + tokenLabel(item) + " account",
      fromDetail:
        short(item.account, 5) +
        " · " +
        (item.tokenAmount ?? "0") +
        " tokens · " +
        quantity(item.reclaimSol) +
        " SOL rent locked",
      action: "Close account",
      toTitle: "Wallet receives " + quantity(item.reclaimSol) + " SOL",
      toDetail:
        short(wallet, 5) +
        " · tokens were already at zero · account closed",
    };
  }
  if (item.kind === "unwrap") {
    return {
      fromTitle: quantity(item.reclaimSol) + " wSOL locked",
      fromDetail:
        short(item.account, 5) +
        " · wrapped SOL is not spendable until the account is closed",
      action: "Unwrap and close",
      toTitle: "Wallet receives " + quantity(item.reclaimSol) + " SOL",
      toDetail: short(wallet, 5) + " · native SOL plus the rent deposit",
    };
  }
  if (item.kind === "revoke") {
    return {
      fromTitle: "Delegate can move " + tokenHeld(item),
      fromDetail:
        "Delegate " +
        short(item.delegate || "", 5) +
        " · account " +
        short(item.account, 5),
      action: "Revoke delegate",
      toTitle: "Tokens stay with the owner",
      toDetail:
        short(wallet, 5) +
        " · " +
        tokenHeld(item) +
        " remains · delegate can no longer spend",
    };
  }
  if (item.kind === "excess-rent") {
    return {
      fromTitle: quantity(item.reclaimSol) + " extra SOL locked",
      fromDetail:
        short(item.account, 5) +
        " · " +
        tokenHeld(item) +
        " stays in the account",
      action: "Withdraw extra rent",
      toTitle: "Wallet receives " + quantity(item.reclaimSol) + " SOL",
      toDetail: short(wallet, 5) + " · tokens are not moved",
    };
  }
  if (item.kind === "burn") {
    return {
      fromTitle: tokenHeld(item) + " will be destroyed",
      fromDetail:
        short(item.account, 5) +
        " · then the empty account closes",
      action: "Burn and close",
      toTitle: "Wallet receives " + quantity(item.reclaimSol) + " SOL",
      toDetail: short(wallet, 5) + " · the token balance does not come back",
    };
  }
  if (item.kind === "pump-claim") {
    return {
      fromTitle:
        (Number(item.tokenAmount || "0") > 0
          ? quantity(Number(item.tokenAmount)) + " SOL cashback"
          : "Pump reward account") +
        (item.closeable ? " and rent" : ""),
      fromDetail: short(item.account, 5) + " · " + (item.programId === "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA" ? "PumpSwap" : "Pump.fun"),
      action: item.closeable ? "Claim and close" : "Claim cashback",
      toTitle: "Wallet receives " + quantity(item.reclaimSol) + " SOL",
      toDetail: short(wallet, 5) + " · rewards already earned",
    };
  }
  if (item.kind === "stake-withdraw") {
    return {
      fromTitle: quantity(item.reclaimSol) + " SOL sitting idle",
      fromDetail: short(item.account, 5) + " · stake is not delegated",
      action: "Withdraw stake",
      toTitle: "Wallet receives " + quantity(item.reclaimSol) + " SOL",
      toDetail: short(wallet, 5) + " · idle stake returns as native SOL",
    };
  }
  if (item.kind === "operator" && item.tokenId) {
    return {
      fromTitle: "Spender can move NFT #" + item.tokenId,
      fromDetail:
        short(item.spender || "", 8) +
        " · collection " +
        short(item.account, 8) +
        (item.symbol ? " · " + item.symbol : ""),
      action: "Clear NFT approval",
      toTitle: "NFT approval cleared",
      toDetail: "The NFT stays in the wallet · that spender can no longer transfer it",
    };
  }
  if (item.kind === "operator") {
    return {
      fromTitle: "Operator can move the collection",
      fromDetail:
        short(item.spender || "", 8) +
        " · collection " +
        short(item.account, 8) +
        (item.symbol ? " · " + item.symbol : ""),
      action: "Set operator off",
      toTitle: "Operator approval cleared",
      toDetail: "NFTs stay in the wallet · that operator can no longer transfer them",
    };
  }
  if (item.kind === "permit2") {
    return {
      fromTitle: item.unlimited
        ? "Permit2 can move unlimited " + tokenLabel(item)
        : "Permit2 can move " + tokenLabel(item),
      fromDetail:
        short(item.spender || "", 8) +
        " · token " +
        short(item.mint || item.account, 8) +
        " · Permit2 permission still live",
      action: "Clear Permit2 allowance",
      toTitle: "Permit2 spender blocked",
      toDetail:
        tokenLabel(item) +
        " stays in the wallet · that spender can no longer pull it through Permit2",
    };
  }
  return {
    fromTitle: item.unlimited
      ? "Unlimited " +
        (lookalikeToken(item.symbol, item.mint || item.account) ? "lookalike " : "") +
        tokenLabel(item) +
        " allowance"
      : "Spender can move " + tokenLabel(item),
    fromDetail:
      short(item.spender || "", 8) +
      " · token " +
      short(item.mint || item.account, 8) +
      (item.unlimited ? " · unlimited allowance" : " · allowance still live"),
    action: "Set allowance to 0",
    toTitle: "Spender blocked",
    toDetail:
      tokenLabel(item) +
      " stays in the wallet · that spender can no longer move it",
  };
}

function labelFor(item: RecoverItem) {
  if (item.kind === "close") return "Close empty account";
  if (item.kind === "unwrap") return "Unwrap wrapped SOL";
  if (item.kind === "revoke") return "Revoke delegate";
  if (item.kind === "stake-withdraw") return "Withdraw idle stake";
  if (item.kind === "excess-rent") return "Withdraw extra rent";
  if (item.kind === "burn") return "Burn " + tokenLabel(item);
  if (item.kind === "pump-claim") return "Claim Pump.fun rewards";
  if (item.kind === "operator" && item.tokenId) return "Clear NFT approval";
  if (item.kind === "operator") return "Clear NFT operator";
  if (item.kind === "permit2") return "Revoke Permit2 approval";
  return "Revoke token approval";
}
