import type { Activity, Transfer } from "./types";

export type Leg = Transfer & {
  id: string;
  signature: string;
  time: number | null;
};
export type Flow = { id: string; from: string; to: string; legs: Leg[] };
export type Point = { x: number; y: number };

export function legsFor(address: string, activities: Activity[]) {
  const legs: Leg[] = [];
  for (const tx of activities) {
    if (tx.status !== "success" || tx.confirmed === false) continue;
    const counts = new Map<string, number>();
    for (const t of tx.transfers) {
      if (
        !t.source ||
        !t.destination ||
        t.source === t.destination ||
        !(t.amount > 0) ||
        !Number.isFinite(t.amount) ||
        (t.source !== address && t.destination !== address)
      )
        continue;
      // Preserve repeated equal transfers in one transaction while matching the same leg seen from either wallet.
      const key = JSON.stringify([
        tx.signature,
        t.source,
        t.destination,
        t.mint,
        t.amount,
        t.symbol.split(" #")[1],
      ]);
      const index = counts.get(key) ?? 0;
      counts.set(key, index + 1);
      legs.push({
        ...t,
        id: key + ":" + index,
        signature: tx.signature,
        time: tx.timestamp,
      });
    }
  }
  return legs;
}

export function groupFlows(legs: Leg[]) {
  const groups = new Map<string, Flow>();
  const seen = new Set<string>();
  for (const leg of legs) {
    if (seen.has(leg.id)) continue;
    seen.add(leg.id);
    const id = leg.source + ">" + leg.destination;
    if (!groups.has(id))
      groups.set(id, { id, from: leg.source, to: leg.destination, legs: [] });
    groups.get(id)!.legs.push(leg);
  }
  return [...groups.values()].sort((a, b) => b.legs.length - a.legs.length);
}

export function filterLegs(
  legs: Leg[],
  focus: string,
  filters: {
    direction: string;
    mint: string;
    min: string;
    start: string;
    end: string;
    query: string;
  },
) {
  const start = Date.parse(filters.start) / 1000;
  const end = Date.parse(filters.end) / 1000 + 86400;
  const query = filters.query.trim().toLowerCase();
  return legs.filter(
    (l) =>
      (!filters.mint || l.mint === filters.mint) &&
      (!filters.min || l.amount >= Number(filters.min)) &&
      (!filters.start || (l.time !== null && l.time >= start)) &&
      (!filters.end || (l.time !== null && l.time < end)) &&
      (filters.direction === "all" ||
        (filters.direction === "in"
          ? l.destination === focus
          : l.source === focus)) &&
      (!query ||
        [l.source, l.destination, l.signature, l.symbol, l.mint].some((v) =>
          v.toLowerCase().includes(query),
        )),
  );
}

// Layout columns by distance from the starting wallet. Cycles and disconnected addresses are kept.
export function arrange(root: string, edges: Flow[], extra: string[]) {
  const depth = new Map([[root, 0]]);
  const links = new Map<string, Array<[string, number]>>();
  for (const { from, to } of edges) {
    if (!links.has(from)) links.set(from, []);
    if (!links.has(to)) links.set(to, []);
    links.get(from)!.push([to, 1]);
    links.get(to)!.push([from, -1]);
  }
  for (const seed of [root, ...extra, ...links.keys()]) {
    if (seed !== root && depth.has(seed)) continue;
    depth.set(seed, 0);
    const queue = [seed];
    for (const current of queue) {
      const d = depth.get(current)!;
      for (const [peer, sign] of links.get(current) ?? []) {
        if (depth.has(peer)) continue;
        depth.set(peer, d + (Math.sign(d) || sign));
        queue.push(peer);
      }
    }
  }
  const cols = new Map<number, string[]>();
  for (const [id, x] of depth) {
    if (!cols.has(x)) cols.set(x, []);
    cols.get(x)!.push(id);
  }
  const positions: Record<string, Point> = {};
  for (const [x, col] of cols)
    col.forEach((id, i) => {
      positions[id] = { x: x * 259, y: (i - (col.length - 1) / 2) * 100 };
    });
  return positions;
}

// Use current scan quotes only. Never add raw amounts of different tokens.
export function flowTotals(
  legs: Leg[],
  wallet: string,
  prices: Map<string, number>,
) {
  let incoming = 0,
    outgoing = 0,
    unpriced = 0;
  for (const l of legs) {
    if (l.source !== wallet && l.destination !== wallet) continue;
    const price = prices.get(l.mint);
    if (!price || !Number.isFinite(price * l.amount)) {
      unpriced++;
      continue;
    }
    if (l.source === wallet) outgoing += price * l.amount;
    else incoming += price * l.amount;
  }
  return { incoming, outgoing, net: incoming - outgoing, unpriced };
}
