function check(ok, message) {
  if (!ok) throw new RangeError(message);
}
function validate(items, label) {
  check(
    Array.isArray(items) && items.length <= 1000,
    label + ": se admiten hasta 1000 movimientos",
  );
  const ids = new Set();
  return items.map((t, i) => {
    const name = label + " #" + (i + 1);
    check(
      t &&
        typeof t.id === "string" &&
        /^[A-Za-z0-9:_.-]{1,128}$/.test(t.id) &&
        !/[^A-Za-z0-9:_.-]/.test(t.id) &&
        !ids.has(t.id),
      name + ": ID inválido o repetido",
    );
    ids.add(t.id);
    check(
      typeof t.date === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(t.date) &&
        Number.isFinite(Date.parse(t.date)) &&
        new Date(t.date).toISOString().slice(0, 10) === t.date,
      name + ": fecha inválida",
    );
    check(
      Number.isSafeInteger(t.amount) &&
        Math.abs(t.amount) <= 1e11 &&
        t.amount !== 0,
      name + ": usa pesos enteros con signo",
    );
    check(
      typeof t.ref === "string" &&
        t.ref.trim().length > 0 &&
        t.ref.length <= 80,
      name + ": falta referencia",
    );
    const ref = t.ref.toUpperCase().replace(/[\s.-]+/g, "");
    check(ref.length > 0, name + ": referencia vacía");
    return {
      id: t.id,
      day: Date.parse(t.date) / 86400000,
      key: JSON.stringify([ref, t.amount]),
      amount: t.amount,
    };
  });
}
export function reconcile(body) {
  check(body && typeof body === "object" && !Array.isArray(body), "Usa un objeto JSON");
  const { bank, ledger, days = 2 } = body;
  check(
    Number.isInteger(days) && days >= 0 && days <= 7,
    "La tolerancia debe ser de 0 a 7 días",
  );
  const decisions = body?.decisions ?? [];
  check(
    Array.isArray(decisions) && decisions.length <= 1000,
    "Revisa la lista de decisiones",
  );
  const b = validate(bank, "Banco"),
    l = validate(ledger, "Libro");
  const buckets = new Map(),
    uses = new Map(),
    matched = new Set();
  for (const row of l) {
    if (!buckets.has(row.key)) buckets.set(row.key, []);
    buckets.get(row.key).push(row);
  }
  const edges = b.map((row) => {
    const options = (buckets.get(row.key) || []).filter(
      (other) => Math.abs(row.day - other.day) <= days,
    );
    for (const t of options) uses.set(t.id, (uses.get(t.id) || 0) + 1);
    return options;
  });
  const manual = new Map(),
    reserved = new Set();
  for (const decision of decisions) {
    const index = b.findIndex((x) => x.id === decision?.bank);
    check(
      index >= 0 && !manual.has(index),
      "Movimiento bancario inexistente o duplicado",
    );
    check(
      !reserved.has(decision.ledger) &&
        edges[index].some((x) => x.id === decision.ledger),
      "Asiento no elegible o ya utilizado",
    );
    check(
      typeof decision.reason === "string" &&
        decision.reason.trim().length >= 4 &&
        decision.reason.length <= 200,
      "Documenta la decisión en 4 a 200 caracteres",
    );
    check(
      edges[index].length > 1 || uses.get(decision.ledger) > 1,
      "La coincidencia ya es única",
    );
    reserved.add(decision.ledger);
    matched.add(decision.ledger);
    manual.set(index, decision);
  }
  // Only an originally unique, unshared match is automatic. Human decisions
  // reserve postings, but must not silently turn another ambiguity into a match.
  const rows = b.map((row, i) => {
    const options = edges[i],
      other = options[0];
    const sure = options.length === 1 && uses.get(other.id) === 1;
    if (sure) matched.add(other.id);
    const chosen = manual.get(i);
    const availableCandidates = options.filter((candidate) => !reserved.has(candidate.id)).length;
    return {
      ...(chosen ? { reason: chosen.reason.trim() } : {}),
      bank: row.id,
      ledger: chosen?.ledger ?? (sure ? other.id : null),
      amount: row.amount,
      status: chosen
        ? "Verificado"
        : sure
          ? "Conciliado"
          : other
            ? availableCandidates > 0 ? "Revisar" : "Asiento ocupado"
            : "Sin asiento",
      candidates: options.length,
      availableCandidates: chosen || sure ? 0 : availableCandidates,
    };
  });
  const sum = (a) => a.reduce((s, t) => s + t.amount, 0);
  const open = l.filter((t) => !matched.has(t.id));
  const pending = rows.filter((t) => !t.ledger);
  const totals = {
    bank: sum(b), ledger: sum(l),
    matched: sum(rows.filter((t) => t.ledger)),
    pendingBank: sum(pending), pendingLedger: sum(open),
  };
  return {
    matched: matched.size,
    unmatched: b.length - matched.size,
    difference: totals.bank - totals.ledger,
    totals,
    counts: {
      automatic: rows.filter((r) => r.status === "Conciliado").length,
      manual: manual.size,
      review: rows.filter((r) => r.status === "Revisar").length,
      occupied: rows.filter((r) => r.status === "Asiento ocupado").length,
      absent: rows.filter((r) => r.status === "Sin asiento").length,
    },
    rows,
    openLedger: open.map((t) => t.id),
  };
}
