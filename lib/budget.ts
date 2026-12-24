import { AsyncLocalStorage } from "node:async_hooks";
import { setTimeout as sleep } from "node:timers/promises";

const requestBudget = new AsyncLocalStorage<AbortSignal>();

export function withRpcBudget<T>(
  operation: () => Promise<T>,
  timeout = 55_000,
): Promise<T> {
  const current = requestBudget.getStore();
  return requestBudget.run(current ?? AbortSignal.timeout(timeout), operation);
}

export function providerSignal(timeout: number) {
  const budget = requestBudget.getStore();
  return budget
    ? AbortSignal.any([budget, AbortSignal.timeout(timeout)])
    : AbortSignal.timeout(timeout);
}

export function budgetAborted() {
  return Boolean(requestBudget.getStore()?.aborted);
}

// Retry waits share the same deadline as provider calls, including nested history reads.
export async function waitForRetry(ms: number) {
  const signal = requestBudget.getStore();
  if (signal?.aborted) return false;
  try {
    await sleep(ms, undefined, { signal });
    return true;
  } catch (error) {
    if (signal?.aborted) return false;
    throw error;
  }
}
