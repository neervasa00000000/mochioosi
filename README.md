# mochioosi

Made by neervasa00000000.

A multi-chain investigation app. Enter a Solana, Bitcoin, or Ethereum address, inspect current balances and historical activity, then select or expand connected addresses to see the evidence.

## Run locally

Requires Node.js 20.9 or newer.

    npm install
    cp .env.example .env.local
    npm run dev

Open http://127.0.0.1:3100.

The workspace starts empty. Enter a public Solana, Bitcoin, or Ethereum address to run a live scan. Provider keys stay on the server. Recovery actions stay unsigned until you connect the matching wallet.

Set HELIUS_API_KEY for Helius RPC and DAS metadata, including compressed NFTs. Alternatively use SOLANA_RPC_URL for native RPC. Without either, the scanner uses the rate-limited public mainnet endpoint, including versioned transactions, and reports provider failures. Ethereum scans use a public RPC plus Ethplorer and Routescan, and BITCOIN_API_URL, ETH_RPC_URL or ETHPLORER_API_KEY can point at dedicated providers. DexScreener and CoinGecko supply market estimates. Unquoted assets and NFTs remain unpriced.

## Included

- Native SOL, SPL Token and Token-2022 balances, with optional Helius NFT metadata.
- Assets lists indexed Ethereum and Solana NFTs, plus Bitcoin Runes, BRC-20 balances, and inscriptions from public indexes. Artwork loads through this site. Quotes appear only when the index publishes one.
- Bitcoin UTXO balances and input/output counterparties.
- Ethereum ETH, ERC-20 and NFT balances, with native and token-transfer history.
- Automatic history backfill while the page stays open. Pause and resume at the current cursor. Bitcoin checks the confirmed count against the initial summary. Solana follows separate cursors for the wallet and each currently visible token account. Ethereum follows independent block positions for transactions, internal calls, ERC-20, ERC-721 and ERC-1155 transfers. The Activity table displays 100 rows at a time.
- System and parsed token transfers, including inner instructions. Token account owners are resolved from transaction balance metadata.
- Swap classification when a parsed swap instruction or recognized swap/route log accompanies wallet transfers.
- Visualizer map of loaded transfers, with filters, a timeline, and expansion of a counterparty.
- Tracer that pins transfers and follows later outgoing transfers of the same asset across hops. Each step checks loaded records and up to three additional address pages for the earliest later match. Solana can also read one page each for up to six token accounts. A path cannot establish custody. Bitcoin flows omit transactions with multiple or unknown input addresses. USD totals use available scan-time quotes for the focused address and exclude unpriced transfers.
- Directed network, signature links, repeated and reciprocal transfer evidence, shared signers, and shared observed senders after expanding a counterparty.
- Filtering for executable/program-owned accounts and native transfers below 0.00001 SOL.
- Up to 16 counterparties per scan and up to 48 graph nodes after expansion.
- Browser-local saved addresses and JSON export.
- Recover tools for empty Solana token-account rent, extra rent above the live minimum, wrapped SOL, Pump.fun cashback, token delegates, idle stake, optional token and NFT burns, and Ethereum token, NFT, and Permit2 approvals. mochioosi never takes a private key or a service fee; the connected wallet signs each action. Opening Revoke approvals starts an indexed preview and a separate backward scan of approval logs in ranges of up to 100,000 blocks. The app checks current permissions on-chain and shows failed ranges or missing checks. Optional `ETHERSCAN_API_KEY` is a backup history source.
- Optional Redis cache and PostgreSQL scan snapshots.
- Ethereum NFT allowlist checker at `/wl`, with a password-protected admin page at `/wl/admin`. Details are in `WL/README.md`.
- An explicit coverage panel and partial-result notices.

## Storage

For PostgreSQL, apply db/schema.sql to your database, then set DATABASE_URL. Scans upsert by address, and an older concurrent result cannot overwrite a newer snapshot. Scan snapshots contain public wallet data.

Set REDIS_URL to use shared TTL caching. Without Redis the app uses a bounded process-local cache. Without PostgreSQL the app runs without persisted snapshots. Database errors produce a notice, and cache outages fall back to provider reads.

## Investigation limits

Connections describe observable activity. Shared funding, fee sponsors, exchange deposit accounts, pools, dust and normal payments can produce misleading patterns. System ownership identifies the account program. Common beneficial ownership needs independent evidence.

The oldest observed date can change during backfill. The end of provider records does not establish wallet creation. Public providers may prune records, omit events or rate limit requests. Closing or reloading the page ends the current scan. JSON exports include the records loaded so far. Database snapshots cover the initial response. Token transfers that reference only token accounts may be absent from address-based history. Unresolved token owners and failed transactions contribute no transfer evidence. Swap recognition covers parsed instructions and named logs.

This implementation flags program-owned accounts. Comprehensive exchange/pool labels need a maintained attribution source. Native SOL dust is filtered by a documented heuristic. Token spam detection remains limited.

Multi-hop expansion fetches recent activity for the chosen counterparty. Root holdings and root activity stay scoped to the starting address. Evidence amounts name their reference address. Similar timing alone does not create a connection.

Valuations are current estimates. The displayed portfolio total includes priced balances only. The graph does not automatically combine balances across connected addresses.

## Next phases

User-confirmed wallet groups, WebSocket alerts and historical P&L require additional work. Before public rollout, configure edge traffic controls, monitoring, provider quotas and retention settings. The API allows six concurrent requests per process and 42 requests per minute per client, using Vercel’s platform IP header on Vercel and a shared local bucket elsewhere. Set REDIS_URL to share minute limits across instances. If Redis is unavailable the process limits still apply.

Recovery requests use same-origin checks and bounded JSON bodies. Keep the public Host and scheme intact at the reverse proxy. Ethereum review displays the token contract, spender and call target. The browser checks prepared calls against the selected permissions and checks the live allowance before and after each revoke. Solana recovery rebuilds the transaction locally before signing and compares the returned message before submission. A pending signature requires checking confirmation before retrying.

## Verify

    npm run typecheck
    npm test
    npm run build

Tests cover failed/dust transactions, unique-signature counting, reciprocal transfers, signer context, account roles, shared funding evidence, token-owner resolution and multi-chain address checks.
