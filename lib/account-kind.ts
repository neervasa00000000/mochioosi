export type AccountKind =
  "wallet" | "mint" | "token-account" | "program" | "unsupported" | "unknown";
export function accountKind(
  account: {
    owner: string;
    executable: boolean;
    data: { parsed?: { type?: string } } | [string, string];
  } | null,
): AccountKind {
  if (!account) return "unknown";
  if (account.executable) return "program";
  const type = !Array.isArray(account.data) && account.data.parsed?.type;
  if (
    [
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
      "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    ].includes(account.owner)
  ) {
    if (type === "mint") return "mint";
    if (type === "account") return "token-account";
  }
  return account.owner === "11111111111111111111111111111111" &&
    Array.isArray(account.data) &&
    account.data[0] === ""
    ? "wallet"
    : "unsupported";
}
export function accountLabel(kind: AccountKind) {
  return kind === "mint"
    ? "Token mint • not a personal wallet"
    : kind === "token-account"
      ? "Token account • not a personal wallet"
      : kind === "program"
        ? "Program • not a personal wallet"
        : kind === "unsupported"
          ? "Unsupported account • not a personal wallet"
          : kind === "unknown"
            ? "Account type not verified"
            : "Personal wallet";
}
