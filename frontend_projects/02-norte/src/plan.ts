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
  expectedRevision?: number;
};
export type Adjustment = {id:string;closureId:string;siteId:string;sku:string;product:string;expected:number;counted:number;delta:number};
export type AdjustmentEntry = Adjustment & {revision:number;time:string;envelopeId:string};
export type Snapshot = Network & { revision: number; history: Entry[]; adjustments?: AdjustmentEntry[] };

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
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > 100000000 ||
      !Number.isFinite(demand) || factors.length !== 3 ||
      factors.some(f => !Number.isFinite(f) || demand + f < 0 || demand + f > 500))
    throw Error("Revisa la capacidad y demanda de cada sede.");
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

// A reviewed plan is a transaction: reject stale or altered proposals before
// modifying stock, and avoid duplicate confirmations after a retry.
export function apply(snapshot: Snapshot, entry: Entry): Snapshot {
  if (entry.id && snapshot.history.some(e => e.id === entry.id))
    throw Error("Este plan ya fue confirmado.");
  if (entry.expectedRevision !== undefined && entry.expectedRevision !== snapshot.revision)
    throw Error("El inventario cambió. Revisa otra vez el plan.");
  const expected = plan(snapshot, entry.demand, entry.limit, entry.factors);
  if (!Array.isArray(entry.moves) || entry.gain !== expected.gain ||
      entry.moves.length !== expected.moves.length ||
      !entry.moves.every((move, i) => {
        const correct = expected.moves[i];
        return move?.sku === correct.sku && move.origin === correct.origin &&
          move.dest === correct.dest && move.units === correct.units;
      }))
    throw Error("El plan ya no coincide con las existencias y parámetros actuales.");
  if (!expected.total) return snapshot;
  const next = structuredClone(snapshot);
  for (const { sku, origin, dest, units } of expected.moves) {
    next.items[sku].stock[origin] -= units;
    next.items[sku].stock[dest] += units;
  }
  next.revision++;
  next.history.unshift(structuredClone(entry));
  return next;
}
