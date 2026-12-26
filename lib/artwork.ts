// Only images on recognized public media gateways are loaded by the browser.
export const mediaHosts = [
  "ipfs.io",
  "arweave.net",
  "ordinals.com",
  "nft-cdn.alchemy.com",
  "cdn.helius-rpc.com",
  "cloudflare-ipfs.com",
] as const;

export function artwork(...sources: unknown[]): string | undefined {
  for (const source of sources) {
    if (typeof source !== "string" || source.length > 4096) continue;
    try {
      const url = new URL(
        source
          .replace(/^ipfs:\/\/(?:ipfs\/)?/, "https://ipfs.io/ipfs/")
          .replace(/^ar:\/\//, "https://arweave.net/"),
      );
      if (url.protocol !== "https:" || url.username || url.password || url.port)
        continue;
      if (mediaHosts.some((host) => host === url.hostname)) return url.href;
      const match = url.pathname.match(/^\/ipfs\/(.+)$/);
      if (match) return "https://ipfs.io/ipfs/" + match[1];
    } catch {
      continue;
    }
  }
}
export function inscriptionImage(id: string, type: unknown) {
  if (typeof type === "string" && !type.startsWith("image/")) return undefined;
  return /^[a-f0-9]{64}i\d+$/.test(id)
    ? "https://ordinals.com/content/" + id
    : undefined;
}
