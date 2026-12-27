import { allowedArtworkUrl, ipfsFallback, pinataFallback, sizedArtwork } from "@/lib/artwork";
import { assertSafeHttpsUrl } from "@/lib/http";
import { providerSignal } from "@/lib/budget";

export const runtime = "nodejs";

const TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/svg+xml",
]);
const LIMIT = 10_000_000;

function sniff(bytes: Uint8Array) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  )
    return "image/gif";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return "image/webp";
  const head = new TextDecoder().decode(bytes.slice(0, 80)).trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg")))
    return "image/svg+xml";
  return "";
}

async function readImage(start: string) {
  try {
    return await readImageOnce(start);
  } catch {
    return null;
  }
}

async function readImageOnce(start: string) {
  let current = start;
  let response: Response | null = null;
  for (let hop = 0; hop < 4; hop++) {
    if (!allowedArtworkUrl(current)) return null;
    await assertSafeHttpsUrl(current);
    response = await fetch(current, {
      redirect: "manual",
      cache: "no-store",
      signal: providerSignal(12_000),
      headers: {
        Accept:
          "image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml,*/*",
        "User-Agent": "mochioosi/0.1",
      },
    });
    if (response.status === 429 || response.status === 503) {
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, 400));
      response = await fetch(current, {
        redirect: "manual",
        cache: "no-store",
        signal: providerSignal(12_000),
        headers: {
          Accept:
            "image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml,*/*",
          "User-Agent": "mochioosi/0.1",
        },
      });
    }
    if (response.status < 300 || response.status >= 400) break;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) return null;
    current = new URL(location, current).href;
    if (current.startsWith("http://")) current = "https://" + current.slice(7);
    response = null;
  }
  if (!response?.ok) return null;
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > LIMIT) {
    void response.body?.cancel().catch(() => {});
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMIT) {
      void reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const header = (response.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const type = TYPES.has(header) ? header : sniff(body);
  if (!type) return null;
  return { type, body };
}

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url") || "";
  if (!raw || raw.length > 4096)
    return new Response("Invalid artwork.", { status: 400 });
  try {
    const normalized = raw.startsWith("http://")
      ? "https://" + raw.slice(7)
      : raw;
    const candidates = [normalized];
    const pinata = pinataFallback(normalized);
    if (pinata) candidates.push(pinata);
    const fallback = ipfsFallback(normalized);
    if (fallback && !candidates.includes(fallback)) candidates.push(fallback);
    const sized = sizedArtwork(normalized);
    if (sized !== normalized) candidates.push(sized);
    for (const candidate of candidates) {
      const image = await readImage(candidate);
      if (!image) continue;
      return new Response(image.body, {
        headers: {
          "Content-Type": image.type,
          "Cache-Control": "private, max-age=300",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy":
            "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:",
        },
      });
    }
    return new Response("Artwork unavailable.", { status: 502 });
  } catch {
    return new Response("Artwork unavailable.", { status: 502 });
  }
}
