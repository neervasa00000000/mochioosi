CREATE TABLE IF NOT EXISTS wallet_scans (
  address text PRIMARY KEY,
  scanned_at timestamptz NOT NULL,
  snapshot jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS wallet_scans_scanned_at ON wallet_scans (scanned_at);

CREATE TABLE IF NOT EXISTS wl_applicants (
  wallet text PRIMARY KEY,
  x_username text NOT NULL,
  post_link text NOT NULL,
  result text NOT NULL,
  wallet_age_days integer,
  balance_usd numeric,
  nfts_held integer,
  nfts_sold integer,
  median_hold_days numeric,
  fast_flips integer,
  linked_warning text,
  cluster_id text,
  checked_at timestamptz NOT NULL,
  manual_status text NOT NULL,
  ownership_verified boolean NOT NULL DEFAULT false,
  rules jsonb NOT NULL,
  evidence jsonb NOT NULL,
  sources jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS wl_applicants_checked_at ON wl_applicants (checked_at);
CREATE INDEX IF NOT EXISTS wl_applicants_cluster_id ON wl_applicants (cluster_id);
