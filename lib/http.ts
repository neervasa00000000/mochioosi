import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { providerSignal } from "./budget";

const ALLOWED_HOSTS = new Set([
  "api.mainnet-beta.solana.com",
  "mainnet.helius-rpc.com",
  "api.dexscreener.com",
  "blockstream.info",
  "mempool.space",
  "eth.blockscout.com",
  "ethereum.publicnode.com",
  "mainnet.gateway.tenderly.co",
  "api.coingecko.com",
  "cloudflare-eth.com",
  "api.ethplorer.io",
  "api.etherscan.io",
  "api.routescan.io",
  "api.opensea.io",
]);

function isPrivateIp(ip: string) {
  if (ip === "127.0.0.1" || ip === "::1" || ip === "0.0.0.0") return true;
  if (ip.startsWith("10.") || ip.startsWith("192.168.") || ip.startsWith("169.254."))
    return true;
  const parts = ip.split(".").map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    return true;
  return ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80");
}

export async function assertSafeHttpsUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Provider URL is invalid.");
  }
  if (url.protocol !== "https:") throw new Error("Provider URL must use HTTPS.");
  if (url.username || url.password)
    throw new Error("Provider URL must not include credentials.");
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  )
    throw new Error("Provider URL host is not allowed.");
  if (ALLOWED_HOSTS.has(host)) return url;
  if (isIP(host) && isPrivateIp(host))
    throw new Error("Provider URL host is not allowed.");
  const resolved = await lookup(host, { all: true });
  if (!resolved.length || resolved.some((entry) => isPrivateIp(entry.address)))
    throw new Error("Provider URL host is not allowed.");
  return url;
}

export function rememberAllowedHost(value: string) {
  try {
    ALLOWED_HOSTS.add(new URL(value).hostname.toLowerCase());
  } catch {
    /* Invalid custom providers are rejected at request time. */
  }
}

export async function safeFetch(
  url: string,
  init: RequestInit & { timeout?: number } = {},
) {
  await assertSafeHttpsUrl(url);
  const { timeout = 10_000, ...rest } = init;
  return fetch(url, {
    ...rest,
    redirect: "error",
    cache: "no-store",
    signal: rest.signal ?? providerSignal(timeout),
  });
}
