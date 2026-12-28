import { Pool } from "pg";
import { createClient } from "redis";
import type { Scan } from "./types";

const memory = new Map<string, { expires: number; value: unknown }>();
let redisClient: ReturnType<typeof createClient> | null = null;
let connection: Promise<void> | null = null;
let pool: Pool | null = null;

export async function redis() {
  if (!process.env.REDIS_URL) return null;
  if (!redisClient) {
    redisClient = createClient({
      url: process.env.REDIS_URL,
      socket: { connectTimeout: 2000, reconnectStrategy: false },
    });
    redisClient.on("error", () => {});
  }
  if (!redisClient.isOpen) {
    connection ??= redisClient.connect().then(() => {});
    try {
      await connection;
    } catch {
      connection = null;
      return null;
    }
  }
  return redisClient.isReady ? redisClient : null;
}

export async function cached<T>(
  key: string,
  ttl: number,
  create: () => Promise<T>,
  cacheWhen: (value: T) => boolean = () => true,
): Promise<T> {
  const local = memory.get(key);
  if (local && local.expires > Date.now()) return local.value as T;
  const client = await redis();
  if (client) {
    try {
      const stored = await client.get(key);
      if (stored) return JSON.parse(stored) as T;
    } catch {
      /* Continue with the provider when cache storage is unavailable. */
    }
  }
  const value = await create();
  if (!cacheWhen(value)) return value;
  if (memory.size >= 200) memory.delete(memory.keys().next().value!);
  memory.set(key, { value, expires: Date.now() + ttl * 1000 });
  if (client) {
    try {
      await client.set(key, JSON.stringify(value), { EX: ttl });
    } catch {
      /* Cache is optional. */
    }
  }
  return value;
}

export async function saveScan(scan: Scan) {
  if (!process.env.DATABASE_URL) return;
  pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 2500,
    query_timeout: 2500,
    max: 3,
  });
  await pool.query(
    "INSERT INTO wallet_scans (address, scanned_at, snapshot) VALUES ($1, $2, $3::jsonb) ON CONFLICT (address) DO UPDATE SET scanned_at = EXCLUDED.scanned_at, snapshot = EXCLUDED.snapshot WHERE wallet_scans.scanned_at < EXCLUDED.scanned_at",
    [scan.address, scan.scannedAt, JSON.stringify(scan)],
  );
}

export function scanResult<T>(fresh: boolean, key: string, ttl: number, create: () => Promise<T>, cacheWhen: (value: T) => boolean = () => true) {
  return fresh ? create() : cached(key, ttl, create, cacheWhen);
}
