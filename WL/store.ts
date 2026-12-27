import "server-only";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import type { ApplicantRecord, ManualStatus } from "./types";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS wl_applicants (
  wallet text PRIMARY KEY,
  x_username text NOT NULL,
  post_link text NOT NULL,
  result text NOT NULL,
  wallet_age_days double precision,
  balance_usd double precision,
  nfts_held integer,
  nfts_sold integer,
  median_hold_days double precision,
  fast_flips integer,
  linked_warning text,
  cluster_id text,
  checked_at text NOT NULL,
  manual_status text NOT NULL,
  ownership_verified integer NOT NULL DEFAULT 0,
  rules text NOT NULL,
  evidence text NOT NULL,
  sources text NOT NULL,
  funder text,
  peers text NOT NULL
);
`;

let pool: Pool | null = null;
let sqlite: DatabaseSync | null = null;
let ready: Promise<void> | null = null;

function sqlitePath() {
  if (process.env.VERCEL === "1")
    return join("/tmp", "mochioosi-wl-applicants.sqlite");
  return join(process.cwd(), "WL", "data", "applicants.sqlite");
}

async function ensure() {
  if (process.env.DATABASE_URL) {
    pool ??= new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 4000,
      max: 3,
    });
    await pool.query(`
CREATE TABLE IF NOT EXISTS wl_applicants (
  wallet text PRIMARY KEY,
  x_username text NOT NULL,
  post_link text NOT NULL,
  result text NOT NULL,
  wallet_age_days double precision,
  balance_usd double precision,
  nfts_held integer,
  nfts_sold integer,
  median_hold_days double precision,
  fast_flips integer,
  linked_warning text,
  cluster_id text,
  checked_at timestamptz NOT NULL,
  manual_status text NOT NULL,
  ownership_verified boolean NOT NULL DEFAULT false,
  rules jsonb NOT NULL,
  evidence jsonb NOT NULL,
  sources jsonb NOT NULL,
  funder text,
  peers jsonb NOT NULL DEFAULT '[]'::jsonb
);`);
    return;
  }
  mkdirSync(dirname(sqlitePath()), { recursive: true });
  sqlite ??= new DatabaseSync(sqlitePath());
  sqlite.exec(SCHEMA);
}

export async function readyStore() {
  ready ??= ensure();
  await ready;
}

function fromRow(row: Record<string, unknown>): ApplicantRecord {
  const parse = (value: unknown) =>
    typeof value === "string" ? JSON.parse(value) : value;
  return {
    wallet: String(row.wallet),
    xUsername: String(row.x_username),
    postLink: String(row.post_link),
    result: row.result as ApplicantRecord["result"],
    walletAgeDays:
      row.wallet_age_days === null || row.wallet_age_days === undefined
        ? null
        : Number(row.wallet_age_days),
    balanceUsd:
      row.balance_usd === null || row.balance_usd === undefined
        ? null
        : Number(row.balance_usd),
    nftsHeld:
      row.nfts_held === null || row.nfts_held === undefined
        ? null
        : Number(row.nfts_held),
    nftsSold:
      row.nfts_sold === null || row.nfts_sold === undefined
        ? null
        : Number(row.nfts_sold),
    medianHoldDays:
      row.median_hold_days === null || row.median_hold_days === undefined
        ? null
        : Number(row.median_hold_days),
    fastFlips:
      row.fast_flips === null || row.fast_flips === undefined
        ? null
        : Number(row.fast_flips),
    linkedWarning: String(row.linked_warning ?? ""),
    clusterId: String(row.cluster_id ?? ""),
    checkedAt: new Date(String(row.checked_at)).toISOString(),
    manualStatus: row.manual_status as ManualStatus,
    ownershipVerified: Boolean(row.ownership_verified),
    rules: parse(row.rules) as ApplicantRecord["rules"],
    evidence: parse(row.evidence) as ApplicantRecord["evidence"],
    sources: parse(row.sources) as ApplicantRecord["sources"],
    funder: row.funder ? String(row.funder) : null,
    peers: (parse(row.peers) as string[]) ?? [],
  };
}

export async function listApplicants() {
  await readyStore();
  if (pool) {
    const result = await pool.query(
      "SELECT * FROM wl_applicants ORDER BY checked_at DESC",
    );
    return result.rows.map((row) => fromRow(row));
  }
  const rows = sqlite!.prepare(
    "SELECT * FROM wl_applicants ORDER BY checked_at DESC",
  ).all() as Record<string, unknown>[];
  return rows.map(fromRow);
}

export async function getApplicant(wallet: string) {
  await readyStore();
  if (pool) {
    const result = await pool.query(
      "SELECT * FROM wl_applicants WHERE wallet = $1",
      [wallet],
    );
    return result.rows[0] ? fromRow(result.rows[0]) : null;
  }
  const row = sqlite!.prepare(
    "SELECT * FROM wl_applicants WHERE wallet = ?",
  ).get(wallet) as Record<string, unknown> | undefined;
  return row ? fromRow(row) : null;
}

export async function saveApplicant(record: ApplicantRecord) {
  await readyStore();
  const values = [
    record.wallet,
    record.xUsername,
    record.postLink,
    record.result,
    record.walletAgeDays,
    record.balanceUsd,
    record.nftsHeld,
    record.nftsSold,
    record.medianHoldDays,
    record.fastFlips,
    record.linkedWarning,
    record.clusterId,
    record.checkedAt,
    record.manualStatus,
    record.ownershipVerified,
    JSON.stringify(record.rules),
    JSON.stringify(record.evidence),
    JSON.stringify(record.sources),
    record.funder,
    JSON.stringify(record.peers),
  ];
  if (pool) {
    await pool.query(
      `INSERT INTO wl_applicants (
        wallet, x_username, post_link, result, wallet_age_days, balance_usd,
        nfts_held, nfts_sold, median_hold_days, fast_flips, linked_warning,
        cluster_id, checked_at, manual_status, ownership_verified, rules,
        evidence, sources, funder, peers
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18::jsonb,$19,$20::jsonb
      )
      ON CONFLICT (wallet) DO UPDATE SET
        x_username = EXCLUDED.x_username,
        post_link = EXCLUDED.post_link,
        result = EXCLUDED.result,
        wallet_age_days = EXCLUDED.wallet_age_days,
        balance_usd = EXCLUDED.balance_usd,
        nfts_held = EXCLUDED.nfts_held,
        nfts_sold = EXCLUDED.nfts_sold,
        median_hold_days = EXCLUDED.median_hold_days,
        fast_flips = EXCLUDED.fast_flips,
        linked_warning = EXCLUDED.linked_warning,
        cluster_id = EXCLUDED.cluster_id,
        checked_at = EXCLUDED.checked_at,
        manual_status = EXCLUDED.manual_status,
        ownership_verified = EXCLUDED.ownership_verified,
        rules = EXCLUDED.rules,
        evidence = EXCLUDED.evidence,
        sources = EXCLUDED.sources,
        funder = EXCLUDED.funder,
        peers = EXCLUDED.peers`,
      values,
    );
    return;
  }
  sqlite!.prepare(
    `INSERT INTO wl_applicants (
      wallet, x_username, post_link, result, wallet_age_days, balance_usd,
      nfts_held, nfts_sold, median_hold_days, fast_flips, linked_warning,
      cluster_id, checked_at, manual_status, ownership_verified, rules,
      evidence, sources, funder, peers
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(wallet) DO UPDATE SET
      x_username = excluded.x_username,
      post_link = excluded.post_link,
      result = excluded.result,
      wallet_age_days = excluded.wallet_age_days,
      balance_usd = excluded.balance_usd,
      nfts_held = excluded.nfts_held,
      nfts_sold = excluded.nfts_sold,
      median_hold_days = excluded.median_hold_days,
      fast_flips = excluded.fast_flips,
      linked_warning = excluded.linked_warning,
      cluster_id = excluded.cluster_id,
      checked_at = excluded.checked_at,
      manual_status = excluded.manual_status,
      ownership_verified = excluded.ownership_verified,
      rules = excluded.rules,
      evidence = excluded.evidence,
      sources = excluded.sources,
      funder = excluded.funder,
      peers = excluded.peers`,
  ).run(
    record.wallet,
    record.xUsername,
    record.postLink,
    record.result,
    record.walletAgeDays,
    record.balanceUsd,
    record.nftsHeld,
    record.nftsSold,
    record.medianHoldDays,
    record.fastFlips,
    record.linkedWarning,
    record.clusterId,
    record.checkedAt,
    record.manualStatus,
    record.ownershipVerified ? 1 : 0,
    JSON.stringify(record.rules),
    JSON.stringify(record.evidence),
    JSON.stringify(record.sources),
    record.funder,
    JSON.stringify(record.peers),
  );
}

export async function setManualStatus(
  wallet: string,
  manualStatus: ManualStatus,
  result: ApplicantRecord["result"],
) {
  await readyStore();
  if (pool) {
    await pool.query(
      "UPDATE wl_applicants SET manual_status = $2, result = $3 WHERE wallet = $1",
      [wallet, manualStatus, result],
    );
    return;
  }
  sqlite!.prepare(
    "UPDATE wl_applicants SET manual_status = ?, result = ? WHERE wallet = ?",
  ).run(manualStatus, result, wallet);
}

export function storageLabel() {
  if (process.env.DATABASE_URL) return "PostgreSQL";
  if (process.env.VERCEL === "1")
    return "Temporary Vercel SQLite (set DATABASE_URL for durable PostgreSQL)";
  return "Local SQLite (set DATABASE_URL to use PostgreSQL)";
}
