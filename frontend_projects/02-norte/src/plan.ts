import type seed from "./seed.json";
export type Network = typeof seed;
export type Move = { sku: number; origin: number; dest: number; units: number };
export type Entry = {
  id: string;
  factors: number[];
  time: string;
  demand: number;
  limit: number;
  moves: Move[];
  gain: number;
};
export type Snapshot = Network & { revision: number; history: Entry[] };

export function balance(net: Network, demand: number, factors = [0, 0, 0]) {
  return net.items.map((p) =>
    p.stock.map(
      (qty, i) => qty - Math.ceil((p.demand[i] * (demand + factors[i])) / 100),
    ),
  );
}
export function shortage(row: number[]) {
  return row.reduce((sum, x) => sum + Math.max(0, -x), 0);
}
export function plan(
  net: Network,
  demand: number,
  limit: number,
  factors = [0, 0, 0],
) {
  if (net.stores.length !== 3) throw Error("Este modelo requiere tres sedes");
  const excess = balance(net, demand, factors);
  const missing = shortage(excess.flat());
  const candidates: (Move & { benefit: number })[] = [];
  excess.forEach((row, sku) =>
    row.forEach((supply, origin) => {
      if (supply <= 0) return;
      row.forEach((need, dest) => {
        const benefit = net.items[sku].margin - net.cost[origin][dest];
        if (need < 0 && benefit > 0)
          candidates.push({ sku, origin, dest, benefit, units: 0 });
      });
    }),
  );
  // Three branches imply a single donor OR a single recipient per SKU.
  // Each item's marginal gains therefore form a descending list.
  const moves: Move[] = [];
  let total = 0,
    gain = 0;
  for (const { sku, origin, dest, benefit } of candidates.sort(
    (a, b) => b.benefit - a.benefit,
  )) {
    const row = excess[sku];
    const units = Math.min(limit - total, row[origin], -row[dest]);
    if (units <= 0) continue;
    row[origin] -= units;
    row[dest] += units;
    gain += units * benefit;
    total += units;
    moves.push({ sku, origin, dest, units });
  }
  return { moves, missing, total, gain };
}

export function apply(snapshot: Snapshot, entry: Entry): Snapshot {
  const next = structuredClone(snapshot);
  for (const { sku, origin, dest, units } of entry.moves) {
    next.items[sku].stock[origin] -= units;
    next.items[sku].stock[dest] += units;
  }
  next.revision++;
  next.history.unshift(entry);
  return next;
}
