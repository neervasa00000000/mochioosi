import { Fox } from "./marks";
import { useRef, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  Flame,
  RefreshCw,
  LoaderCircle,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import type { Scan } from "@/lib/types";
import { reclaimableSol, type RecoverItem } from "@/lib/recover-classify";
import { estimatedUsd, solAmount } from "@/lib/recovery-preview";
import { short } from "@/lib/format";
import { explorerAddressUrl } from "@/lib/chains";

const sections = [
  [
    "close",
    "Empty accounts",
    "Close accounts with a zero token balance to return their rent deposits.",
  ],
  [
    "excess-rent",
    "Extra rent",
    "Withdraw only the excess SOL. The accounts stay open and the tokens stay put.",
  ],
  [
    "pump-claim",
    "Pump.fun rewards",
    "Collect available cashback or release rent from eligible reward accounts.",
  ],
  [
    "unwrap",
    "Wrapped SOL",
    "Convert wSOL to native SOL and close the account. This includes SOL you already hold.",
  ],
  [
    "stake-withdraw",
    "Idle stake",
    "Withdraw the full balance from inactive stake accounts.",
  ],
  [
    "revoke",
    "Delegate permissions",
    "Revoke spending access. This action returns no SOL.",
  ],
  [
    "burn",
    "Burn tokens",
    "Permanently destroy the entire token balance and close its account. The rent returned excludes the value of anything destroyed.",
  ],
] as const;

function description(item: RecoverItem) {
  const token =
    item.symbol || item.name || (item.mint ? short(item.mint, 5) : "tokens");
  switch (item.kind) {
    case "close":
      return item.symbol
        ? "Close empty " + token + " account"
        : "Close empty token account";
    case "excess-rent":
      return item.tokenAmount + " " + token + " stays in place";
    case "unwrap":
      return "Unwrap " + item.tokenAmount + " wSOL";
    case "stake-withdraw":
      return "Withdraw idle stake";
    case "pump-claim":
      return item.closeable
        ? "Collect rewards and close account"
        : "Claim cashback";
    case "revoke":
      return "Remove delegate " + short(item.delegate ?? "", 5);
    case "burn":
      return "Destroy " + item.tokenAmount + " " + token;
    default:
      return item.detail;
  }
}

type Props = {
  scan: Scan;
  items: RecoverItem[];
  chosen: RecoverItem[];
  warnings?: string[];
  loading: boolean;
  wallet: string;
  phase: "idle" | "preparing" | "signing" | "sending" | "refreshing";
  refresh: () => void;
  connect: () => Promise<void>;
  toggle: (ids: string[], checked: boolean) => void;
  confirm: () => void;
  burnAck: boolean;
  acknowledge: (value: boolean) => void;
};

export function SolRecovery({
  scan,
  items,
  chosen,
  warnings,
  loading,
  wallet,
  phase,
  refresh,
  connect,
  toggle,
  confirm,
  burnAck,
  acknowledge,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [connecting, setConnecting] = useState(false);
  const [burnOpen, setBurnOpen] = useState(false);
  const price =
    scan.assets.find((asset) => asset.kind === "native")?.price ?? null;
  const total = reclaimableSol(chosen);
  const burns = chosen.filter((item) => item.kind === "burn");
  const busy = loading || phase !== "idle" || connecting;
  const groups = sections
    .map(([kind, title, detail]) => {
      const rows = items.filter((item) => item.kind === kind);
      const ids = rows.filter((item) => item.actionable).map((item) => item.id);
      const selected = chosen.filter((item) => item.kind === kind);
      return { kind, title, detail, rows, ids, selected };
    })
    .filter((group) => group.rows.length);
  const progress = {
    idle: "Review recovery",
    preparing: "Preparing transactions…",
    signing: "Approve in your wallet",
    sending: "Waiting for confirmation…",
    refreshing: "Updating accounts…",
  };
  const tooMany = chosen.length > 80;
  const matching = wallet === scan.address;
  const review = () => {
    if (dialog.current) dialog.current.scrollTop = 0;
    acknowledge(false);
    dialog.current?.showModal();
  };
  if (!loading && warnings && !items.length) return (
    <section className="sol-view sol-empty" role="status">
      <h2>No recovery actions available</h2>
      <p>{warnings.length ? warnings.join(" ") : "No eligible accounts, deposits or rewards were found for this wallet."}</p>
      <button className="secondary-button" onClick={refresh} disabled={busy}>Check again</button>
    </section>
  );
  return (
    <section className="sol-view">
      <header className="sol-head">
        <div>
          <h2>Get SOL back</h2>
          <p>Choose what to recover, then review the changes before signing.</p>
        </div>
        <button className="secondary-button" disabled={busy} onClick={refresh}>
          <RefreshCw size={15} className={loading ? "spin" : ""} />
          Refresh
        </button>
      </header>
      {!warnings ? (
        <div className="sol-empty" role="status">
          {loading ? (
            <>
              <Fox mood="loading" />
              Checking token accounts, stake and rewards…
            </>
          ) : (
            "Couldn’t check this wallet. Refresh to try again."
          )}
        </div>
      ) : (
        <div className="sol-layout">
          <aside className="sol-receipt">
            <div aria-live="polite">
              <span>Estimated return</span>
              <strong className="sol-total">{solAmount(total)}</strong>
              <div className="sol-dollars">
                {price ? "≈ " : ""}
                {estimatedUsd(total, price)} <span>before network fees</span>
              </div>
            </div>
            <div className="sol-breakdown">
              {groups
                .filter((g) => g.selected.length)
                .map((group) => (
                  <div key={group.kind}>
                    <span>
                      {group.title} × {group.selected.length}
                    </span>
                    <b>
                      {group.kind === "revoke"
                        ? "Access only"
                        : estimatedUsd(reclaimableSol(group.selected), price)}
                    </b>
                  </div>
                ))}
              {!chosen.length && <p>Select an action to see its return.</p>}
            </div>
            {price && (
              <small>1 SOL ≈ {estimatedUsd(1, price)} at scan time</small>
            )}
            {burns.length > 0 && (
              <p className="sol-risk">
                Includes irreversible token destruction. The estimate only
                counts returned SOL.
              </p>
            )}
            {tooMany && (
              <p className="sol-risk">Choose up to 80 actions at a time.</p>
            )}
            <div className="sol-destination">
              <Wallet size={16} />
              <span>{matching ? "Connected" : "Return to"}</span>
              <b className="mono">{short(scan.address, 6)}</b>
            </div>
            {wallet && !matching && (
              <p className="sol-risk">
                Connected to {short(wallet, 5)}. Switch accounts in your wallet
                and reconnect.
              </p>
            )}
            <button
              className="primary-button"
              onClick={review}
              disabled={busy || tooMany || !chosen.length}
            >
              {busy ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <ShieldCheck size={16} />
              )}
              {connecting
                ? "Connecting…"
                : phase !== "idle"
                  ? progress[phase]
                  : "Review " +
                    chosen.length +
                    (chosen.length === 1 ? " action" : " actions")}
            </button>
            <small>
              {matching
                ? "Check the fee in your wallet before signing."
                : "Review first. You can connect your wallet in the next step."}
            </small>
          </aside>
          <div className="sol-options">
            {warnings.length > 0 && (
              <details className="sol-warnings">
                <summary>
                  Partial scan · {warnings.length}{" "}
                  {warnings.length === 1 ? "notice" : "notices"}
                </summary>
                {warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </details>
            )}
            {!groups.length && (
              <div className="sol-empty">
                {warnings.length
                  ? "No recoverable SOL found in the accounts checked."
                  : "No recoverable SOL or permissions found."}
              </div>
            )}
            {groups.map(({ kind, title, rows, detail, ids, selected }) => {
              const destructive = kind === "burn";
              const all = ids.length > 0 && selected.length === ids.length;
              return (
                <section
                  key={kind}
                  className={"sol-group" + (destructive ? " destructive" : "")}
                >
                  <header>
                    <div>
                      {destructive ? (
                        <button
                          className="burn-toggle"
                          aria-expanded={burnOpen}
                          onClick={() => setBurnOpen(!burnOpen)}
                        >
                          <Flame size={17} />
                          Burn tokens ·{" "}
                          {selected.length
                            ? selected.length + " selected"
                            : rows.length}
                          <ChevronDown size={16} />
                        </button>
                      ) : (
                        <h3>
                          {title}{" "}
                          <span>
                            {selected.length} of {ids.length} selected
                          </span>
                        </h3>
                      )}
                      <p>{detail}</p>
                    </div>
                    {!destructive && ids.length > 0 && (
                      <button
                        className="link-btn"
                        disabled={busy}
                        onClick={() => toggle(ids, !all)}
                      >
                        {all ? "Clear all" : "Select all"}
                      </button>
                    )}
                  </header>
                  {(!destructive || burnOpen) &&
                    rows.map((item) => {
                      const checked = selected.some(
                        (row) => row.id === item.id,
                      );
                      const alternative = chosen.some(
                        (row) =>
                          row.account === item.account &&
                          row.kind !== item.kind &&
                          (row.kind === "burn" || destructive),
                      );
                      return (
                        <div
                          className={"sol-row" + (checked ? " picked" : "")}
                          key={item.id}
                        >
                          <label>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!item.actionable || busy}
                              onChange={(e) =>
                                toggle([item.id], e.target.checked)
                              }
                            />
                            <span>
                              <b>{description(item)}</b>
                              <small className="mono">
                                {short(item.account, 6)}
                              </small>
                              {kind === "revoke" && (
                                <>
                                  <small className="mono">
                                    Delegate {item.delegate}
                                  </small>
                                  <small className="mono">
                                    Mint {item.mint}
                                  </small>
                                </>
                              )}
                              {alternative && (
                                <small>
                                  Selecting this replaces the conflicting action
                                  on this account.
                                </small>
                              )}
                              {(!item.actionable || kind === "pump-claim") && (
                                <small>{item.detail}</small>
                              )}
                            </span>
                            <span className="sol-value">
                              {item.actionable && kind !== "revoke" ? (
                                <>
                                  <b>{solAmount(item.reclaimSol)}</b>
                                  <small>
                                    {estimatedUsd(item.reclaimSol, price)}
                                  </small>
                                </>
                              ) : item.actionable ? (
                                "No SOL"
                              ) : (
                                "Unavailable"
                              )}
                            </span>
                          </label>
                          <a
                            aria-label={"Inspect account " + item.account}
                            href={explorerAddressUrl("solana", item.account)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <ExternalLink size={15} />
                          </a>
                        </div>
                      );
                    })}
                </section>
              );
            })}
            {chosen.length > 0 && (
              <div className="mobile-return">
                <span>
                  <b>{solAmount(total)}</b>
                  <small>{estimatedUsd(total, price)} before fees</small>
                </span>
                <button
                  className="primary-button"
                  disabled={busy || tooMany}
                  onClick={review}
                >
                  {phase === "idle"
                    ? "Review (" + chosen.length + ")"
                    : progress[phase]}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      <dialog
        ref={dialog}
        className="native-dialog sol-review"
        aria-labelledby="review-heading"
      >
        <div className="dialog-body">
          <button
            className="modal-close icon-button"
            aria-label="Close review"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
          <h2 id="review-heading">Review recovery</h2>
          <p>
            Return to <b className="mono">{scan.address}</b>
          </p>
          <strong className="sol-total">{solAmount(total)}</strong>
          <span>
            {price ? "≈ " : ""}
            {estimatedUsd(total, price)} before network fees
          </span>
          <p>
            Review each transaction in your wallet. If you stop partway through,
            earlier confirmed changes still apply.
          </p>
          {groups
            .filter((g) => g.selected.length)
            .map((g) => (
              <section key={g.kind}>
                <h3>{g.title}</h3>
                <p>{g.detail}</p>
                {g.selected.map((item) => (
                  <div className="review-line" key={item.id}>
                    <b>{description(item)}</b>
                    <span>{solAmount(item.reclaimSol)}</span>
                    <small className="mono">{item.account}</small>
                    {item.kind === "revoke" && item.delegate && (
                      <small className="mono">Delegate {item.delegate}</small>
                    )}
                    {(item.kind === "burn" || item.kind === "revoke") && (
                      <small className="mono">Mint {item.mint}</small>
                    )}
                  </div>
                ))}
              </section>
            ))}
          {matching && burns.length > 0 && (
            <label className="sol-risk">
              <input
                type="checkbox"
                checked={burnAck}
                onChange={(e) => acknowledge(e.target.checked)}
              />{" "}
              I understand that the listed tokens or NFTs will be permanently
              destroyed.
            </label>
          )}
          {!matching && (
            <p>
              Connect {short(scan.address, 6)} to continue. Connecting won’t
              sign a transaction.
            </p>
          )}
          <div className="review-buttons">
            <button
              className="secondary-button"
              onClick={() => dialog.current?.close()}
            >
              Go back
            </button>
            <button
              className="primary-button"
              disabled={
                busy ||
                !chosen.length ||
                tooMany ||
                (matching && burns.length > 0 && !burnAck)
              }
              onClick={async () => {
                dialog.current?.close();
                if (matching) {
                  confirm();
                } else {
                  setConnecting(true);
                  try {
                    await connect();
                  } finally {
                    setConnecting(false);
                  }
                }
              }}
            >
              {matching
                ? "Continue to wallet"
                : wallet
                  ? "Reconnect wallet"
                  : "Connect wallet"}
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
