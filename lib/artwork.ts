// Browser images stay on this origin. Remote artwork is fetched by /api/artwork.
export const mediaHosts = [
  "ipfs.io",
  "arweave.net",
  "ordinals.com",
  "nft-cdn.alchemy.com",
  "cdn.helius-rpc.com",
  "cloudflare-ipfs.com",
] as const;

export function allowedArtworkUrl(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      Boolean(host) &&
      host !== "localhost" &&
      !host.endsWith(".localhost") &&
      !host.endsWith(".local") &&
      !host.endsWith(".internal")
    );
  } catch {
    return false;
  }
}

const DATA_IMAGE =
  /^data:image\/(?:png|jpeg|jpg|gif|webp|svg\+xml);base64,[a-z0-9+/=\s]+$/i;

const CID =
  /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{50,})(?:\/.*)?$/i;

export function sizedArtwork(href: string) {
  try {
    const url = new URL(href);
    const host = url.hostname.toLowerCase();
    if (
      host === "googleusercontent.com" ||
      host.endsWith(".googleusercontent.com") ||
      host.endsWith(".ggpht.com")
    ) {
      const sized = url.href.replace(/=[^=/?#]+$/, "");
      return sized + "=w256";
    }
    return url.href;
  } catch {
    return href;
  }
}

export function pinataFallback(href: string) {
  try {
    const url = new URL(href);
    if (url.hostname.toLowerCase() !== "gateway.pinatas.cloud") return undefined;
    url.hostname = "gateway.pinata.cloud";
    return url.href;
  } catch {
    return undefined;
  }
}

export function ipfsFallback(href: string) {
  try {
    const url = new URL(href);
    const marker = url.pathname.indexOf("/ipfs/");
    if (marker < 0) return undefined;
    const tail = decodeURIComponent(url.pathname.slice(marker + 6));
    if (!CID.test(tail)) return undefined;
    const fallback = "https://ipfs.filebase.io/ipfs/" + tail;
    return fallback === url.href ? undefined : fallback;
  } catch {
    return undefined;
  }
}

export function artwork(...sources: unknown[]): string | undefined {
  for (const source of sources) {
    if (typeof source !== "string" || source.length > 4096) continue;
    const trimmed = source.trim();
    if (DATA_IMAGE.test(trimmed) && trimmed.length <= 180_000) return trimmed;
    try {
      const url = new URL(
        trimmed
          .replace(/^http:\/\//i, "https://")
          .replace(/^ipfs:\/\/(?:ipfs\/)?/, "https://ipfs.io/ipfs/")
          .replace(/^ar:\/\//, "https://arweave.net/"),
      );
      if (url.protocol !== "https:" || url.username || url.password || url.port)
        continue;
      if (!url.hostname || url.hostname === "localhost") continue;
      return url.href;
    } catch {
      continue;
    }
  }
}

export function inscriptionImage(id: string, type?: unknown) {
  if (typeof type === "string" && type && !type.startsWith("image/") && type !== "no_content_type")
    return undefined;
  return /^[a-f0-9]{64}i\d+$/.test(id)
    ? "https://ordinals.com/content/" + id
    : undefined;
}

export function browserArtwork(source?: string) {
  if (!source) return undefined;
  if (source.startsWith("data:image/")) return source;
  if (source.startsWith("https://"))
    return "/api/artwork?url=" + encodeURIComponent(source);
  return undefined;
}
