export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const STAKE_PROGRAM = "Stake11111111111111111111111111111111111111";
export const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const PUMP_AMM_PROGRAM = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";

export const PROTECTED_MINTS = new Set([
  WSOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", // INF
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", // JupSOL
]);

export type RecoverKind =
  | "close"
  | "revoke"
  | "unwrap"
  | "stake-withdraw"
  | "approval"
  | "operator"
  | "permit2"
  | "burn"
  | "excess-rent"
  | "pump-claim";

export type RecoverItem = {
  id: string;
  kind: RecoverKind;
  account: string;
  programId?: string;
  mint?: string;
  symbol?: string;
  name?: string;
  lamports: number;
  reclaimSol: number;
  tokenAmount?: string;
  rawAmount?: string;
  decimals?: number;
  delegate?: string;
  spender?: string;
  allowance?: string;
  tokenId?: string;
  unlimited?: boolean;
  closeable?: boolean;
  actionable: boolean;
  detail: string;
};

export type TokenAccountSnapshot = {
  pubkey: string;
  programId: string;
  lamports: number;
  mint: string;
  owner: string;
  amount: string;
  decimals: number;
  uiAmount: number;
  space?: number;
  delegate?: string;
  closeAuthority?: string;
  isNative: boolean;
  state?: string;
};

export function isProtectedMint(mint: string) {
  return PROTECTED_MINTS.has(mint);
}

export function classifyTokenAccount(
  account: TokenAccountSnapshot,
  wallet: string,
  rentMinimum = 0,
): RecoverItem[] {
  const items: RecoverItem[] = [];
  const reclaimSol = account.lamports / 1e9;
  const closeAuthority = account.closeAuthority || wallet;
  const canClose = closeAuthority === wallet;
  const owned = account.owner === wallet;
  if (account.delegate) {
    items.push({
      id: "revoke:" + account.pubkey,
      kind: "revoke",
      account: account.pubkey,
      programId: account.programId,
      mint: account.mint,
      lamports: account.lamports,
      reclaimSol: 0,
      tokenAmount: String(account.uiAmount),
      rawAmount: account.amount,
      decimals: account.decimals,
      delegate: account.delegate,
      actionable: owned,
      detail:
        "A delegate can still move tokens from this account until the approval is revoked.",
    });
  }
  if (account.isNative || account.mint === WSOL_MINT) {
    items.push({
      id: "unwrap:" + account.pubkey,
      kind: "unwrap",
      account: account.pubkey,
      programId: account.programId,
      mint: account.mint,
      symbol: "wSOL",
      name: "Wrapped SOL",
      lamports: account.lamports,
      reclaimSol,
      tokenAmount: String(account.uiAmount),
      rawAmount: account.amount,
      decimals: account.decimals,
      actionable: canClose && owned,
      detail: canClose
        ? "Closing the wrapped SOL account returns the wrapped SOL and its rent deposit."
        : "This wrapped SOL account has a different close authority.",
    });
    return items;
  }
  if (account.amount === "0") {
    items.push({
      id: "close:" + account.pubkey,
      kind: "close",
      account: account.pubkey,
      programId: account.programId,
      mint: account.mint,
      lamports: account.lamports,
      reclaimSol,
      tokenAmount: "0",
      rawAmount: "0",
      decimals: account.decimals,
      delegate: account.delegate,
      actionable: canClose && owned,
      detail: canClose
        ? "Empty token accounts still hold a rent deposit. Closing them returns that SOL."
        : "This empty account has a different close authority.",
    });
    return items;
  }
  const excess = rentMinimum > 0 ? Math.max(0, account.lamports - rentMinimum) : 0;
  if (excess > 0 && owned) {
    items.push({
      id: "excess-rent:" + account.pubkey,
      kind: "excess-rent",
      account: account.pubkey,
      programId: account.programId,
      mint: account.mint,
      lamports: account.lamports,
      reclaimSol: excess / 1e9,
      tokenAmount: String(account.uiAmount),
      rawAmount: account.amount,
      decimals: account.decimals,
      actionable: true,
      detail:
        "This account holds more SOL than the current rent minimum. The extra SOL can return while the tokens stay put.",
    });
  }
  if (!isProtectedMint(account.mint)) {
    const nft = account.decimals === 0 && account.amount === "1";
    items.push({
      id: "burn:" + account.pubkey,
      kind: "burn",
      account: account.pubkey,
      programId: account.programId,
      mint: account.mint,
      lamports: account.lamports,
      reclaimSol,
      tokenAmount: String(account.uiAmount),
      rawAmount: account.amount,
      decimals: account.decimals,
      symbol: nft ? "NFT" : undefined,
      actionable: canClose && owned,
      detail: canClose
        ? nft
          ? "Burning this NFT destroys it, then the empty account can close and return its rent."
          : "Burning destroys this token balance, then the empty account can close and return its rent."
        : "This account has a different close authority, so mochioosi will not burn it.",
    });
  }
  return items;
}

export function reclaimableSol(items: RecoverItem[]) {
  const best = new Map<string, number>();
  for (const item of items) {
    if (
      !item.actionable ||
      (item.kind !== "close" &&
        item.kind !== "unwrap" &&
        item.kind !== "stake-withdraw" &&
        item.kind !== "burn" &&
        item.kind !== "excess-rent" &&
        item.kind !== "pump-claim")
    )
      continue;
    best.set(item.account, Math.max(best.get(item.account) ?? 0, item.reclaimSol));
  }
  return [...best.values()].reduce((sum, value) => sum + value, 0);
}
