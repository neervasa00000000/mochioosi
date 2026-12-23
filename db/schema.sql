CREATE TABLE IF NOT EXISTS wallet_scans (
  address text PRIMARY KEY,
  scanned_at timestamptz NOT NULL,
  snapshot jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS wallet_scans_scanned_at ON wallet_scans (scanned_at);
