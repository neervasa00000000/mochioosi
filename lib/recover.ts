import "server-only";
import { PublicKey } from "@solana/web3.js";
import { detectChain, normalizeAddress } from "./address";
import { rpc } from "./rpc";
import { withRpcBudget } from "./budget";
import {
  TOKEN_2022_PROGRAM,
  TOKEN_PROGRAM,
  classifyTokenAccount,
  reclaimableSol,
  STAKE_PROGRAM,
  type RecoverItem,
  type TokenAccountSnapshot,
} from "./recover-classify";
import { pumpItems } from "./recover-pump";
import { ethereumApprovals } from "./recover-eth";
import type { ChainId } from "./chains";

export type RecoverReport = {
  address: string;
  chain: ChainId;
  items: RecoverItem[];
  reclaimableSol: number;
  warnings: string[];
};

type ParsedTokenAccount = {
  pubkey: string;
  account: {
    lamports: number;
    owner: string;
    space?: number;
    data: {
      parsed?: {
        info?: {
          mint?: string;
          owner?: string;
          delegate?: string;
          closeAuthority?: string;
          isNative?: boolean;
          state?: string;
          tokenAmount?: { amount?: string; decimals?: number; uiAmount?: number };
        };
      };
    };
  };
};

function snapshot(
  row: ParsedTokenAccount,
  fallbackProgram: string,
): TokenAccountSnapshot | null {
  const info = row.account.data.parsed?.info;
  if (!info?.mint || !info.owner || !info.tokenAmount?.amount) return null;
  return {
    pubkey: row.pubkey,
    programId: row.account.owner || fallbackProgram,
    lamports: row.account.lamports,
    mint: info.mint,
    owner: info.owner,
    amount: info.tokenAmount.amount,
    decimals: info.tokenAmount.decimals ?? 0,
    uiAmount: info.tokenAmount.uiAmount ?? 0,
    space: row.account.space,
    delegate: info.delegate,
    closeAuthority: info.closeAuthority,
    isNative: Boolean(info.isNative),
    state: info.state,
  };
}

async function tokenAccounts(address: string, programId: string) {
  const data = await rpc<{ value: ParsedTokenAccount[] }>(
    "getTokenAccountsByOwner",
    [address, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }],
  );
  return data.value
    .map((row) => snapshot(row, programId))
    .filter((row): row is TokenAccountSnapshot => Boolean(row));
}

async function rentMinimums(
  accounts: TokenAccountSnapshot[],
  warnings: string[],
) {
  const rents = new Map<number, number>();
  const spaces = [...new Set(accounts.map((account) => account.space ?? 165))];
  for (const space of spaces) {
    try {
      rents.set(
        space,
        await rpc<number>("getMinimumBalanceForRentExemption", [space]),
      );
    } catch {
      warnings.push(
        "The current rent minimum could not be read, so extra locked SOL was left out.",
      );
      break;
    }
  }
  return rents;
}

async function stakeItems(address: string, warnings: string[]) {
  try {
    const rows = await rpc<
      {
        pubkey: string;
        account: {
          lamports: number;
          data: {
            parsed?: {
              type?: string;
              info?: {
                stake?: unknown;
                meta?: { authorized?: { withdrawer?: string } };
              };
            };
          };
        };
      }[]
    >("getProgramAccounts", [
      STAKE_PROGRAM,
      {
        encoding: "jsonParsed",
        commitment: "confirmed",
        filters: [{ memcmp: { offset: 44, bytes: address } }],
      },
    ]);
    const items: RecoverItem[] = [];
    for (const row of rows) {
      const parsed = row.account.data.parsed;
      const withdrawer = parsed?.info?.meta?.authorized?.withdrawer;
      if (withdrawer !== address) continue;
      const inactive = parsed?.type === "initialized" || !parsed?.info?.stake;
      if (!inactive) continue;
      items.push({
        id: "stake-withdraw:" + row.pubkey,
        kind: "stake-withdraw",
        account: row.pubkey,
        programId: STAKE_PROGRAM,
        lamports: row.account.lamports,
        reclaimSol: row.account.lamports / 1e9,
        actionable: true,
        detail:
          "This stake account is idle. Withdrawing returns the SOL to the wallet.",
      });
    }
    return items;
  } catch {
    warnings.push(
      "Stake accounts could not be listed from this RPC. Empty token accounts and delegates are still shown.",
    );
    return [];
  }
}

export async function recoverFor(address: string): Promise<RecoverReport> {
  const chain = detectChain(address);
  if (!chain) throw new Error("Unsupported address.");
  const normalized = normalizeAddress(address, chain);
  return withRpcBudget(async () => {
      const warnings: string[] = [];
      if (chain === "bitcoin") {
        return {
          address: normalized,
          chain,
          items: [],
          reclaimableSol: 0,
          warnings: [
            "Bitcoin has no token approvals or rent accounts to reclaim.",
          ],
        };
      }
      if (chain === "ethereum") {
        const items = await ethereumApprovals(normalized, warnings);
        return {
          address: normalized,
          chain,
          items,
          reclaimableSol: 0,
          warnings,
        };
      }
      const account = await rpc<{ value: { owner: string; executable: boolean; data: [string, string] } | null }>(
        "getAccountInfo", [normalized, { encoding: "base64", commitment: "confirmed" }],
      );
      if (!PublicKey.isOnCurve(new PublicKey(normalized).toBytes()) || !account.value || account.value.executable ||
          account.value.owner !== "11111111111111111111111111111111" ||
          account.value.data[0] !== "") {
        return { address: normalized, chain, items: [], reclaimableSol: 0,
          warnings: ["Recovery is available for standard personal wallet accounts. This address is an unsupported account type."] };
      }
      const [spl, token2022, stakes, pumps] = await Promise.all([
        tokenAccounts(normalized, TOKEN_PROGRAM).catch(() => {
          warnings.push("SPL Token accounts could not be loaded.");
          return [] as TokenAccountSnapshot[];
        }),
        tokenAccounts(normalized, TOKEN_2022_PROGRAM).catch(() => {
          warnings.push("Token-2022 accounts could not be loaded.");
          return [] as TokenAccountSnapshot[];
        }),
        stakeItems(normalized, warnings),
        pumpItems(normalized, warnings),
      ]);
      const accounts = [...spl, ...token2022];
      const rentBySpace = await rentMinimums(accounts, warnings);
      const items = [
        ...accounts.flatMap((account) =>
          classifyTokenAccount(
            account,
            normalized,
            rentBySpace.get(account.space ?? 165) ?? 0,
          ),
        ),
        ...stakes,
        ...pumps,
      ];
      return {
        address: normalized,
        chain,
        items,
        reclaimableSol: reclaimableSol(items),
        warnings,
      };
  });
}
