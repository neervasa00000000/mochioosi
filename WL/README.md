# WL — Mochioosi NFT allowlist checker

Public Ethereum allowlist checker for mochioosi. Paste a public address. Never enter a seed phrase or private key.

## Open

- Checker: http://127.0.0.1:3100/wl
- Admin: http://127.0.0.1:3100/wl/admin

## Live data

Every number comes from a live provider response for that wallet:

- ETH balance and nonce: Ethereum RPC (`ETH_RPC_URL` or publicnode)
- First transaction, ETH transfers, NFT transfers, WETH payments: Routescan, with `ETHERSCAN_API_KEY` as backup
- ETH/USD: CoinGecko
- NFT floor: OpenSea collection stats. Some collections return 401 without `OPENSEA_API_KEY`. If a floor cannot be confirmed, that NFT cannot satisfy the valued-hold rule.

If a provider fails or history is incomplete, the checker shows an error. It does not invent a PASS or FAIL.

## Storage

If `DATABASE_URL` is set, applicants are stored in PostgreSQL (`wl_applicants` in `db/schema.sql`).
If it is not set, local runs use SQLite at `WL/data/applicants.sqlite`.
On Vercel without `DATABASE_URL`, applicants are stored in temporary SQLite under `/tmp`, which is not durable across instances.

Stored fields: wallet, X username, post link, result, rule numbers, cluster id, date checked, manual status, ownership-verified yes/no.
Seed phrases, private keys, and signatures are never stored.

## Admin

Set `CHECKER_ADMIN_PASSWORD` (at least 8 characters) on the server. Public users cannot list other wallets or X handles.

CSV export columns: wallet, X username, post link, result, wallet age, balance, median hold, fast flips, linked warning, date checked.
