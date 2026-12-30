const day = 86400000;
export function validateHolidays(holidays = []) {
  if (!Array.isArray(holidays) || holidays.length > 100 ||
      holidays.some(d => typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
        d < "2000-01-01" || d > "2099-12-31" ||
        !Number.isFinite(Date.parse(d+"T00:00:00Z")) ||
        new Date(d+"T00:00:00Z").toISOString().slice(0,10) !== d))
    throw Error("Introduce hasta 100 días no laborables válidos (AAAA-MM-DD).");
  return [...new Set(holidays)].sort();
}

export function calendar(plan, start, weekdays = true, holidays = []) {
  const blocked = new Set(validateHolidays(holidays));
  const base = Date.parse(start + "T00:00:00Z");
  if (
    !Number.isFinite(base) ||
    new Date(base).toISOString().slice(0, 10) !== start
  )
    throw Error("Fecha de inicio inválida");
  const dates = [];
  for (let ts = base; dates.length < plan.duration; ts += day) {
    const d = new Date(ts);
    const date = d.toISOString().slice(0, 10);
    if ((!weekdays || ![0, 6].includes(d.getUTCDay())) && !blocked.has(date)) dates.push(date);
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
