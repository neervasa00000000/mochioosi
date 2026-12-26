import { redis } from "./storage";

// Platform-provided client IPs only. Never trust a caller-supplied forwarding header off platform.
const counters = new Map<string, { start: number; count: number }>();
let active = 0;
export async function admit(request: Request) {
  const client =
    process.env.VERCEL === "1"
      ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim()
      : "local";
  const key = (client || "unknown").slice(0, 64);
  const now = Date.now();
  for (const [k, v] of counters) if (now - v.start >= 60000) counters.delete(k);
  if (!counters.has(key) && counters.size >= 3000) return null;
  const counter = counters.get(key) ?? { start: now, count: 0 };
  counters.set(key, counter);
  if (active >= 6 || ++counter.count > 42) return null;
  active++;
  const release = () => {
    active--;
  };
  if (process.env.REDIS_URL) {
    try {
      const store = await redis();
      if (store) {
        const bucket = "mochi:limit:" + key + ":" + Math.floor(now / 60000);
        const [n] = await store.multi().incr(bucket).expire(bucket, 120).exec();
        if (Number(n) > 42) {
          release();
          return null;
        }
      }
    } catch {
      /* Local limit still applies when the optional shared store is offline. */
    }
  }
  return release;
}
