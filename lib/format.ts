export function short(value: string, length = 4) {
  return value.length > length * 2 + 1
    ? value.slice(0, length) + "…" + value.slice(-length)
    : value;
}
export function usd(value: number | null) {
  if (value === null) return "Unpriced";
  if (value !== 0 && Math.abs(value) < 0.01) return "$" + value.toLocaleString("en-US", { maximumSignificantDigits: 3 });
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value > 1000 ? 0 : 2,
  }).format(value);
}
export function quantity(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value < 1 ? 8 : 4,
  }).format(value);
}
export function relativeTime(timestamp: number | null) {
  if (!timestamp) return "Time unavailable";
  const seconds = Math.max(0, Math.floor(Date.now() / 1000 - timestamp));
  if (seconds < 60) return seconds + "s ago";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m ago";
  if (seconds < 86400) return Math.floor(seconds / 3600) + "h ago";
  return new Date(timestamp * 1000).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
