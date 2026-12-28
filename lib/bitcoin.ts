import "server-only";
import { CHAINS } from "./chains";
import { safeFetch, rememberAllowedHost } from "./http";
import { nativePrices } from "./prices";
import { buildNetwork } from "./intelligence";
import { cached, saveScan, scanResult } from "./storage";
import { withRpcBudget } from "./budget";
import { ProviderError } from "./rpc";
import type { Activity, Asset, HistoryPage, Scan, Transfer } from "./types";

type BtcAddress = {
  chain_stats: {
    funded_txo_sum: number;
    spent_txo_sum: number;
    tx_count: number;
  };
  mempool_stats: {
    funded_txo_sum: number;
    spent_txo_sum: number;
    tx_count: number;
  };
};

type BtcTx = {
  txid: string;
  status: { confirmed: boolean; block_height?: number; block_time?: number };
  vin: { txid?: string; vout?: number; prevout?: { scriptpubkey_address?: string; value?: number } | null }[];
  vout: { scriptpubkey_address?: string; value: number }[];
};

function apiBase() {
  const custom = process.env.BITCOIN_API_URL?.trim();
  if (custom) {
    rememberAllowedHost(custom);
    return custom.replace(/\/$/, "");
  }
  return "https://blockstream.info/api";
}

async function btcGet<T>(path: string): Promise<T> {
  const bases = [apiBase(), "https://mempool.space/api"];
  let lastError: unknown;
  for (const base of [...new Set(bases)]) {
    try {
      const response = await safeFetch(base + path, { timeout: 10_000 });
      if (!response.ok) {
        lastError = new ProviderError(
          "The Bitcoin provider could not complete this request.",
        );
        continue;
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof ProviderError
    ? lastError
    : new ProviderError("The Bitcoin provider is unavailable. Try again.");
}

function parseTx(tx: BtcTx, wallet: string): Activity {
  const transfers: Transfer[] = [];
  const inputAddresses = tx.vin
    .map((input) => input.prevout?.scriptpubkey_address)
    .filter((value): value is string => Boolean(value));
  const walletSpent = inputAddresses.includes(wallet);
  const ambiguous =
    inputAddresses.length !== tx.vin.length ||
    new Set(inputAddresses).size !== 1;
  if (!ambiguous && walletSpent) {
    for (const [index, output] of tx.vout.entries()) {
      if (
        !output.scriptpubkey_address ||
        output.scriptpubkey_address === wallet
      )
        continue;
      const amount = output.value / 1e8;
      if (amount > 0)
        transfers.push({
          outpoints: [tx.txid + ":" + index],
          source: wallet,
          destination: output.scriptpubkey_address,
          mint: "BTC",
          amount,
          symbol: "BTC",
        });
    }
  } else if (!ambiguous) {
    const received = tx.vout
      .filter((output) => output.scriptpubkey_address === wallet)
      .reduce((sum, output) => sum + output.value, 0);
    const source = inputAddresses.find((address) => address !== wallet);
    if (source && received > 0)
      transfers.push({
        outpoints: tx.vout.flatMap((o, i) => o.scriptpubkey_address === wallet ? [tx.txid + ":" + i] : []),
        source,
        destination: wallet,
        mint: "BTC",
        amount: received / 1e8,
        symbol: "BTC",
      });
  }
  return {
    spentOutpoints: tx.vin.flatMap(i => i.txid && Number.isInteger(i.vout) ? [i.txid + ":" + i.vout] : []),
    confirmed: tx.status.confirmed,
    signature: tx.txid,
    timestamp: tx.status.block_time ?? null,
    slot: tx.status.block_height ?? 0,
    status: "success",
    kind: transfers.length ? "transfer" : "activity",
    description: transfers.length
      ? (walletSpent ? "Sent BTC" : "Received BTC")
      : ambiguous
        ? "Bitcoin transaction with multiple or unknown input addresses"
        : "Bitcoin transaction",
    signers: [...new Set(inputAddresses)],
    transfers,
    programs: [],
  };
}

export async function bitcoinHistory(
  address: string,
  before?: string,
  fresh = false,
): Promise<HistoryPage> {
  return scanResult(
    fresh,
    "btc-history-v2:" + address + ":" + (before ?? "latest"),
    45,
    () =>
      withRpcBudget(async () => {
        const path = before
          ? "/address/" + address + "/txs/chain/" + before
          : "/address/" + address + "/txs";
        const rows = await btcGet<BtcTx[]>(path);
        if (
          !before &&
          Array.isArray(rows) &&
          !rows.some((tx) => tx.status?.confirmed)
        ) {
          rows.push(
            ...(await btcGet<BtcTx[]>("/address/" + address + "/txs/chain")),
          );
        }
        if (
          !Array.isArray(rows) ||
          rows.some(
            (tx) =>
              !/^[0-9a-f]{64}$/i.test(tx.txid) ||
              typeof tx.status?.confirmed !== "boolean",
          )
        )
          throw new ProviderError("Invalid Bitcoin history response.");
        const page = rows;
        const confirmed = page.filter((tx) => tx.status.confirmed);
        const nextCursor = confirmed.at(-1)?.txid ?? null;
        return {
          address,
          chain: "bitcoin",
          activities: page.map((tx) => parseTx(tx, address)),
          nextCursor,
          oldestReached: !nextCursor,
          warnings: page.some((tx) => !tx.status.confirmed)
            ? [
                "Unconfirmed mempool transactions are included and can still change.",
              ]
            : [],
        };
      }),
  );
}

export async function scanBitcoin(address: string, fresh = false): Promise<Scan> {
  return scanResult(fresh, "scan:bitcoin-v3:" + address, 45, () =>
    withRpcBudget(async () => {
      const warnings: string[] = [];
      const [info, history, quotes] = await Promise.all([
        btcGet<BtcAddress>("/address/" + address),
        bitcoinHistory(address, undefined, fresh),
        nativePrices(),
      ]);
      const sats =
        info.chain_stats.funded_txo_sum -
        info.chain_stats.spent_txo_sum +
        info.mempool_stats.funded_txo_sum -
        info.mempool_stats.spent_txo_sum;
      const balance = Math.max(0, sats) / 1e8;
      const price = quotes.bitcoin;
      const assets: Asset[] = [
        {
          mint: "BTC",
          symbol: "BTC",
          name: "Bitcoin",
          balance,
          rawBalance: String(Math.max(0, sats)),
          decimals: 8,
          price,
          value: price === null ? null : balance * price,
          kind: "native",
        },
      ];
      if (price === null)
        warnings.push(
          "Bitcoin has no market quote. The displayed value totals quoted balances only.",
        );
      warnings.push(...history.warnings);
      const classifications: Record<string, "wallet"> = {};
      for (const activity of history.activities) {
        for (const transfer of activity.transfers) {
          classifications[transfer.source] = "wallet";
          classifications[transfer.destination] = "wallet";
        }
      }
      const network = buildNetwork(
        address,
        history.activities,
        classifications,
        false,
        CHAINS.bitcoin.nativeMint,
        CHAINS.bitcoin.dust,
      );
      if (network.dustExcluded)
        warnings.push(
          network.dustExcluded +
            " native transfers below 546 satoshis excluded from discovery as possible dust.",
        );
      const scan: Scan = {
        address,
        chain: "bitcoin",
        nativeSymbol: "BTC",
        mode: "live",
        scannedAt: new Date().toISOString(),
        provider: process.env.BITCOIN_API_URL
          ? "Dedicated Bitcoin API"
          : "Blockstream / Bitcoin mainnet",
        assets,
        activities: history.activities,
        nodes: network.nodes,
        edges: network.edges,
        nextCursor: history.nextCursor,
        oldestReached: history.oldestReached,
        expectedConfirmed: info.chain_stats.tx_count,
        warnings,
        completeness: {
          assets:
            "Confirmed and mempool UTXO balance in BTC. Assets lists indexed Runes, BRC-20 tokens and inscriptions separately.",
          history:
            "Confirmed address transactions plus the first mempool page. The confirmed count is checked against the initial address summary.",
          network:
            "Counterparties come from inputs and outputs in the inspected transactions. Change outputs back to the same wallet are omitted.",
          classifications:
            "Bitcoin addresses are treated as wallets. Exchange deposit clusters need independent labels.",
        },
      };
      try {
        await saveScan(scan);
      } catch {
        scan.warnings.push(
          "The scan loaded, but its optional database snapshot could not be saved.",
        );
      }
      return scan;
    }),
  );
}
