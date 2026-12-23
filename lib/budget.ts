import { AsyncLocalStorage } from "node:async_hooks";

const requestBudget = new AsyncLocalStorage<AbortSignal>();

export function withRpcBudget<T>(operation: () => Promise<T>): Promise<T> {
  const current = requestBudget.getStore();
  return requestBudget.run(current ?? AbortSignal.timeout(55_000), operation);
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
