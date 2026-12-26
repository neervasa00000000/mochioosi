const CANONICAL_TOKENS: Record<string, string> = {
  USDC: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  USDT: "0xdac17f958d2ee523a2206206994597c13d831ec7",
  DAI: "0x6b175474e89094c44da98b954eedeac495271d0f",
  WETH: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  WBTC: "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599",
  LINK: "0x514910771af9ca656af840dff83e8264ecf986ca",
};

export const ETHEREUM_CHAIN_ID = "0x1";

export function isEthereumMainnet(chainId: string) {
  const normalized = chainId.trim().toLowerCase();
  return normalized === "0x1" || normalized === "1";
}

export function expectedContract(symbol?: string) {
  return CANONICAL_TOKENS[(symbol || "").trim().toUpperCase()];
}

export function lookalikeToken(symbol?: string, mint?: string) {
  const canonical = expectedContract(symbol);
  if (!canonical || !mint || !mint.startsWith("0x")) return false;
  return mint.toLowerCase() !== canonical;
}

export function ethereumChainName(chainId: string) {
  const normalized = chainId.trim().toLowerCase();
  if (isEthereumMainnet(normalized)) return "Ethereum";
  if (normalized === "0xa4b1") return "Arbitrum";
  if (normalized === "0x2105") return "Base";
  if (normalized === "0xa") return "Optimism";
  if (normalized === "0x89") return "Polygon";
  return "chain " + chainId;
}
