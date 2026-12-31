# Wallet connection security review

## Status

The supplied screenshots show a MetaMask domain-level “Malicious” classification on connection and transaction review. Website styling cannot remove this classification. It must be investigated by MetaMask and its security providers. Do not disable security alerts, advise users to bypass them, or move domains to evade the finding.

A read-only check of MetaMask/eth-phishing-detect's public `src/config.json` during this review found no entry containing `mochioosi` and no exact `vercel.app` entry in the inspected lists. This does not cover other lists or automated dapp screening, and is not a safety certification. The exact classification cause remains unconfirmed.

## Code inspected and safeguards

- Ethereum extension discovery is passive through EIP-6963, with legacy injected-provider support. Users choose an extension before any account-access request.
- Connection requests only `eth_requestAccounts` and `eth_chainId`. No signatures or transactions are requested by discovery or connection.
- Pending connection prompts are bounded in the page and not automatically repeated. A timed-out prompt can remain open in the extension; the user must finish or cancel it there.
- Revoke preparation rechecks the selected permissions on the server and compares action snapshots with the review.
- The browser independently rebuilds and compares every prepared revoke call, including target, method, spender and zeroed permission.
- Ethereum revoke submission sets native value to zero, requires Ethereum Mainnet and the scanned account, rechecks permissions and waits for each receipt before the next transaction. This does not certify arbitrary token contracts as safe.
- Solana recovery transactions are reconstructed locally and compared with the prepared transaction bytes before signing. The supported action can include deliberate token destruction, which requires separate review.
- Allowlist ownership proof is optional `personal_sign` of a visible-purpose text message. It grants no token allowance; it is separate from revoke/recovery transactions. Wallet selection now uses the same discovery path and guards duplicate prompts.
- Read-only approval requests have bounded network retries and an RPC event-log fallback when explorer history is unavailable. Missing data continues to be reported as incomplete.
- Lookalike-token and incomplete-history notices remain visible. They must not be hidden to make the app appear safer.

## Dependency audit limits

`npm audit --omit=dev` reported zero high/critical findings and four moderate entries in the installed @solana/web3.js → jayson dependency chain (stream-json and uuid). The audit's proposed direct-package fix is a major SDK migration; it was not applied as an untested wallet rewrite. These findings remain open and should be addressed in a separately tested SDK/dependency update. This review is not a penetration test or independent security audit.

## Review request draft — not submitted

Subject: Request investigation of MetaMask malicious-site classification for mochioosi.vercel.app

Site: https://mochioosi.vercel.app/
Source: https://github.com/neervasa00000000/mochioosi

Our wallet explorer is classified “Malicious—flagged as unsafe” by MetaMask on connection, and “Request from” is flagged during a permission-removal transaction. We request investigation of the classification and its underlying indicators. We have not established that it is a false positive.

The site supports read-only public-address scans. Optional wallet actions are Ethereum permission revocation, reviewed Solana account recovery, and an allowlist ownership message. The attached code-review notes describe exact methods, target validation and transaction review safeguards. No private key or recovery phrase is requested. Please tell us the indicators that need remediation, or review the classification if it is incorrect.

Attach the user's warning screenshots and this review. Add specific transaction hashes only if the owner chooses to share them. Do not include private keys, recovery phrases, API keys or wallet session data.

Official reporting instructions:
- https://support.metamask.com/stay-safe/safety-in-web3/deceptive-site-ahead-when-trying-to-connect-to-a-site
- https://github.com/MetaMask/eth-phishing-detect/issues
- URL/security-scan classification support: https://support.metamask.com/privacy-and-security/how-to-enable-automatic-security-checks-mobile/

Only the classification provider can decide whether to change its finding. A deployment does not remove an existing warning automatically.
