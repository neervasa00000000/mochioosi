import "server-only";
import { budgetAborted, providerSignal, waitForRetry, withRpcBudget } from "./budget";
import { rememberAllowedHost, safeFetch } from "./http";

export { providerSignal, withRpcBudget };

const rpcEndpoint = () => {
  const custom = process.env.SOLANA_RPC_URL?.trim();
  if (custom) {
    rememberAllowedHost(custom);
    return custom;
  }
  if (process.env.HELIUS_API_KEY)
    return (
      "https://mainnet.helius-rpc.com/?api-key=" +
      encodeURIComponent(process.env.HELIUS_API_KEY)
    );
  return "https://api.mainnet-beta.solana.com";
};

export class ProviderError extends Error {
  code?: number;
  constructor(
    message = "The chain provider is unavailable. Try again or configure a dedicated RPC endpoint.",
    code?: number,
  ) {
    super(message);
    this.code = code;
  }
}

export const dedicatedSolana = () =>
  Boolean(process.env.HELIUS_API_KEY || process.env.SOLANA_RPC_URL);
const maxConcurrent = () => (dedicatedSolana() ? 6 : 2);
const minGap = () => (dedicatedSolana() ? 40 : 280);

let active = 0;
let nextStart = 0;
const waiters: Array<() => void> = [];

async function acquire() {
  if (active >= maxConcurrent()) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  }
  active++;
  const delay = Math.max(0, nextStart - Date.now());
  if (budgetAborted() || (delay && !(await waitForRetry(delay)))) {
    releaseSlot();
    throw new ProviderError("The Solana provider timed out. Please retry.");
  }
  nextStart = Date.now() + minGap();
}

function releaseSlot() {
  active--;
  waiters.shift()?.();
}

function pause(ms: number) {
  if (budgetAborted()) return;
  nextStart = Math.max(nextStart, Date.now() + Math.min(ms, 4000));
  return waitForRetry(ms);
}

export async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const attempts = dedicatedSolana() ? 3 : 6;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (budgetAborted())
      throw new ProviderError(
        "The provider time budget was reached. Try loading another page of history.",
      );
    await acquire();
    let response: Response;
    try {
      response = await safeFetch(rpcEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        timeout: 10_000,
      });
    } catch {
      releaseSlot();
      if (attempt < attempts - 1) {
        await pause(400 * 2 ** attempt);
        continue;
      }
      throw new ProviderError(
        "The Solana provider is unavailable. Try again or configure a dedicated RPC endpoint.",
      );
    }
    releaseSlot();
    if (response.status === 429 || response.status >= 500) {
      if (attempt < attempts - 1) {
        const retryAfter = Number(response.headers.get("retry-after"));
        await pause(
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 4000)
            : 800 * 2 ** attempt,
        );
        continue;
      }
      throw new ProviderError(
        "The RPC provider is rate limiting requests. Wait a moment or configure a dedicated RPC URL.",
        429,
      );
    }
    if (!response.ok) throw new ProviderError();
    const payload = await response.json();
    if (payload.error) {
      const code = Number(payload.error.code);
      if ((code === 429 || code === -32429) && attempt < attempts - 1) {
        await pause(900 * 2 ** Math.min(attempt, 3));
        continue;
      }
      throw new ProviderError(
        "The RPC provider could not complete " +
          method +
          ". Its history or API plan may be limited.",
        Number.isFinite(code) ? code : undefined,
      );
    }
    return payload.result as T;
  }
  throw new ProviderError();
}

export function providerName() {
  if (process.env.HELIUS_API_KEY) return "Helius / Solana mainnet";
  if (process.env.SOLANA_RPC_URL) return "Dedicated Solana RPC";
  return "Public Solana RPC";
}

export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results;
}
