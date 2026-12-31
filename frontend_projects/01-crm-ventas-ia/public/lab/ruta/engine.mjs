import { solveConstrained } from "./constrained.mjs";
function check(ok, message) {
  if (!ok) throw new RangeError(message);
}
function km(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lon - b.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
// Held–Karp: minimum cost to start at 0, visit a subset and finish at j.
export function solveRoute(body) {
  check(body && typeof body === "object" && !Array.isArray(body), "Usa un objeto JSON");
  const { stops, roundTrip = true, schedule } = body;
  if (schedule !== undefined) {
    check(schedule && typeof schedule === "object" && !Array.isArray(schedule), "Horario inválido");
    check(typeof schedule.departure === "string" && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(schedule.departure), "Salida debe ser HH:mm");
    check(Number.isFinite(schedule.speedKmh) && schedule.speedKmh >= 1 && schedule.speedKmh <= 150, "Velocidad debe ser de 1 a 150 km/h");
    check(Number.isInteger(schedule.serviceMinutes) && schedule.serviceMinutes >= 0 && schedule.serviceMinutes <= 360, "Atención debe ser de 0 a 360 minutos enteros");
  }
  check(
    Array.isArray(stops) && stops.length >= 2 && stops.length <= 13,
    "Se requiere una base y entre 1 y 12 paradas",
  );
  check(typeof roundTrip === "boolean", "roundTrip debe ser booleano");
  const names = new Set();
  for (const p of stops) {
    check(
      typeof p?.name === "string" &&
        p.name.trim() &&
        p.name.length <= 48 &&
        !names.has(p.name.trim()),
      "Nombres vacíos o duplicados",
    );
    names.add(p.name.trim());
    check(
      Number.isFinite(p.lat) &&
        Math.abs(p.lat) <= 90 &&
        Number.isFinite(p.lon) &&
        Math.abs(p.lon) <= 180,
      "Coordenada fuera de rango",
    );
  }
  const n = stops.length - 1,
    all = (1 << n) - 1;
  const matrix = body.matrixKm;
  if (matrix !== undefined) {
    check(
      Array.isArray(matrix) &&
        matrix.length === n + 1 &&
        matrix.every(
          (row, i) =>
            Array.isArray(row) &&
            row.length === n + 1 &&
            row.every(
              (d, j) =>
                Number.isFinite(d) &&
                d >= 0 &&
                d <= 100000 &&
                (i !== j || d === 0),
            ),
        ),
      "La matriz debe ser cuadrada, no negativa, con diagonal cero y una fila por punto.",
    );
  }
  const dist = matrix ?? stops.map((a) => stops.map((b) => km(a, b)));
  if (body.constraints !== undefined) return solveConstrained(body, dist);
  const costs = new Float64Array((all + 1) * n).fill(Infinity);
  const parent = new Int16Array(costs.length).fill(-1);
  for (let j = 0; j < n; j++) costs[(1 << j) * n + j] = dist[0][j + 1];
  for (let mask = 1; mask <= all; mask++) {
    for (let j = 0; j < n; j++) {
      if (!(mask & (1 << j))) continue;
      const prev = mask ^ (1 << j),
        at = mask * n + j;
      for (let k = 0; k < n; k++)
        if (prev & (1 << k)) {
          const next = costs[prev * n + k] + dist[k + 1][j + 1];
          if (next < costs[at]) {
            costs[at] = next;
            parent[at] = k;
          }
        }
    }
  }
  let best = Infinity,
    last = -1;
  for (let j = 0; j < n; j++) {
    const d = costs[all * n + j] + (roundTrip ? dist[j + 1][0] : 0);
    if (d < best) {
      best = d;
      last = j;
    }
  }
  const path = roundTrip ? [0] : [];
  for (let mask = all; last >= 0;) {
    path.unshift(last + 1);
    const old = last;
    last = parent[mask * n + last];
    mask ^= 1 << old;
  }
  path.unshift(0);
  const initial = stops
    .slice(1)
    .reduce((s, _, i) => s + dist[i][i + 1], roundTrip ? dist[n][0] : 0);
  const fmt = (v) => +v.toFixed(3);
  const legs = path.slice(1).map((p, i) => ({
    from: stops[path[i]].name,
    to: stops[p].name,
    km: fmt(dist[path[i]][p]),
  }));
  // Departure and arrival are absolute minutes after midnight of day one.
  // Compute time from unrounded distances so tiny nonzero legs are not lost.
  let itinerary;
  if (schedule !== undefined) {
    const [h, m] = schedule.departure.split(":").map(Number);
    const startMinute = h * 60 + m;
    let minute = startMinute;
    const visits = legs.map((leg, i) => {
      const travelMinutes = Math.ceil(dist[path[i]][path[i + 1]] * 60 / schedule.speedKmh);
      minute += travelMinutes;
      const arrivalMinute = minute;
      const serviceMinutes = path[i + 1] === 0 ? 0 : schedule.serviceMinutes;
      minute += serviceMinutes;
      return { stopIndex: path[i + 1], travelMinutes, serviceMinutes, arrivalMinute, departureMinute: minute };
    });
    itinerary = { startMinute, endMinute: minute, elapsedMinutes: minute - startMinute, visits };
  }
  return {
    basis: matrix ? "matrixKm" : "geodesic",
    initialKm: fmt(initial),
    optimalKm: fmt(best),
    savedKm: fmt(initial - best),
    path,
    legs,
    ...(itinerary ? { itinerary } : {}),
  };
}
