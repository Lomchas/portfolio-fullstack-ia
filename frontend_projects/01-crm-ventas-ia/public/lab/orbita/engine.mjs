// Forward pass for earliest dates and reverse pass for total float.
export function schedule(tasks) {
  if (!Array.isArray(tasks) || tasks.length > 80)
    throw Error("Máximo 80 tareas");
  const byId = new Map(),
    visiting = new Set(),
    ordered = [],
    done = new Map();
  for (const t of tasks) {
    if (
      !Number.isInteger(t?.id) ||
      t.id < 1 ||
      t.id > 1e7 ||
      byId.has(t.id) ||
      typeof t.name !== "string" ||
      !t.name.trim() ||
      t.name.length > 60 ||
      (t.owner != null &&
        (typeof t.owner !== "string" || t.owner.length > 50)) ||
      !Number.isInteger(t.days) ||
      t.days < 1 ||
      t.days > 365 ||
      !Array.isArray(t.after) ||
      t.after.length > 80 ||
      new Set(t.after).size !== t.after.length
    )
      throw Error("Revisa ID, nombre, duración (1–365) y dependencias.");
    byId.set(t.id, t);
  }
  function visit(id) {
    if (done.has(id)) return done.get(id);
    if (visiting.has(id))
      throw Error("Dependencia circular. El plan anterior sigue intacto.");
    const t = byId.get(id);
    if (!t)
      throw Error(
        "Existe una dependencia sin tarea. Reasigna sus sucesoras primero.",
      );
    visiting.add(id);
    const start = Math.max(0, ...t.after.map((x) => visit(x).end));
    const item = { ...t, start, end: start + t.days };
    done.set(id, item);
    ordered.push(item);
    visiting.delete(id);
    return item;
  }
  tasks.forEach((t) => visit(t.id));
  const duration = Math.max(0, ...ordered.map((t) => t.end));
  for (const t of ordered.slice().reverse()) {
    const dependent = ordered.filter((d) => d.after.includes(t.id));
    t.latest = Math.min(duration, ...dependent.map((d) => d.latest)) - t.days;
    t.slack = t.latest - t.start;
  }
  return { duration, ordered };
}
