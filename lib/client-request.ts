/** Bounded read requests. Retry only temporary failures, never user cancellation. */
export async function readJson<T>(path: string, signal?: AbortSignal, timeoutMs = 55_000): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort(signal?.reason);
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let retryable = false;
    try {
      const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
      retryable = [408, 502, 503, 504].includes(response.status);
      if (!response.ok) {
        throw new Error(response.status === 429
          ? "The scanner is busy. Wait a moment and try again."
          : "The data provider couldn’t complete this request. Please retry.");
      }
      try {
        return await response.json() as T;
      } catch {
        retryable = true;
        throw new Error("The scanner returned an incomplete response. Please retry.");
      }
    } catch (cause) {
      signal?.throwIfAborted();
      if (controller.signal.aborted) {
        retryable = true;
        cause = new Error("The network took too long to respond. Please retry.");
      } else if (cause instanceof TypeError) {
        retryable = true;
        cause = new Error("Connection interrupted. Check your connection and retry.");
      }
      if (!retryable || attempt >= 1) throw cause;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }
}
