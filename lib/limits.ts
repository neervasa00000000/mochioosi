// Bounded admission control for the single-node MVP. Use a shared limiter when deploying replicas.
let active = 0;
let windowStart = Date.now();
let admitted = 0;
export function admit() {
  if (Date.now() - windowStart > 60_000) {
    windowStart = Date.now();
    admitted = 0;
  }
  if (active >= 2 || admitted >= 30) return null;
  active++;
  admitted++;
  return () => {
    active--;
  };
}
