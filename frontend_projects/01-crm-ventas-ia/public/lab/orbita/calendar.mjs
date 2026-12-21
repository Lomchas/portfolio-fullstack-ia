const day = 86400000;
export function calendar(plan, start, weekdays = true) {
  const base = Date.parse(start + "T00:00:00Z");
  if (
    !Number.isFinite(base) ||
    new Date(base).toISOString().slice(0, 10) !== start
  )
    throw Error("Fecha de inicio inválida");
  const dates = [];
  for (let ts = base; dates.length < plan.duration; ts += day) {
    const d = new Date(ts);
    if (!weekdays || ![0, 6].includes(d.getUTCDay()))
      dates.push(d.toISOString().slice(0, 10));
  }
  const rows = plan.ordered.map((t) => ({
    ...t,
    first: dates[t.start],
    last: dates[t.end - 1],
  }));
  for (const t of rows)
    t.conflicts = rows
      .filter(
        (u) =>
          u.id !== t.id &&
          t.owner &&
          u.owner?.trim().toLowerCase() === t.owner.trim().toLowerCase() &&
          t.start < u.end &&
          u.start < t.end,
      )
      .map((u) => u.name);
  return rows;
}
