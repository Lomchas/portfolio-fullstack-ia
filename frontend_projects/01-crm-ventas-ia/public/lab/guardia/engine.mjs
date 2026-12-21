import { read, int } from "../batch.mjs";
export const sample = `ticket;tipo;prioridad;minutos;estado
INC-401;pago;alta;140;abierto
INC-402;acceso;media;320;abierto
INC-403;entrega;alta;51;abierto
INC-404;pago;baja;20;cerrado
INC-405;entrega;media;44;abierto
INC-405;entrega;media;44;abierto
INC-406;otro;baja;820;abierto`;
export const config = {
  label: "Avisar con estas horas de anticipación",
  min: 0,
  max: 6,
  value: 1,
  desc: "Clasifica solicitudes por equipo y tiempo de respuesta. Genera una cola de atención sin avisos duplicados.",
};
export function processBatch(raw, lead = 1, policy = {}) {
  if (!Number.isInteger(lead) || lead < 0 || lead > 6)
    throw Error("Aviso fuera de rango");
  const { records, duplicates } = read(raw, sample.split("\n")[0].split(";"));
  const groups = new Map(),
    limits = new Map([
      ["alta", 60],
      ["media", 240],
      ["baja", 960],
    ]);
  for (const tier of limits.keys()) {
    if (policy[tier] === undefined) continue;
    const m = int(String(policy[tier]), tier);
    if (!m) throw Error("Los tiempos de respuesta deben ser mayores que cero.");
    limits.set(tier, m);
  }
  const teams = new Map([
    ["calidad", "Calidad"],
    ["pago", "Facturación"],
    ["acceso", "Soporte"],
    ["entrega", "Logística"],
  ]);
  const rows = [];
  for (const t of records) {
    const mins = int(t.minutos, t.ticket);
    if (!limits.has(t.prioridad) || !["abierto", "cerrado"].includes(t.estado))
      throw Error("Prioridad o estado inválido en " + t.ticket);
    if (t.estado === "cerrado") continue;
    const delta = limits.get(t.prioridad) - mins,
      team = teams.get(t.tipo) || "Mesa general";
    const status =
      delta <= 0 ? "Vencido" : delta <= lead * 60 ? "Avisar" : "En plazo";
    rows.push([t.ticket, team, t.prioridad, delta, status]);
    if (status !== "En plazo") groups.set(team, (groups.get(team) || 0) + 1);
  }
  rows.sort((a, b) => a[3] - b[3]);
  return {
    columns: ["Caso", "Equipo", "Prioridad", "Minutos restantes", "Acción"],
    rows,
    duplicates,
    groups: [...groups],
    metrics: [
      ["Abiertos", rows.length],
      ["Vencidos", rows.filter((r) => r[4] === "Vencido").length],
      ["Avisos preventivos", rows.filter((r) => r[4] === "Avisar").length],
    ],
    output: rows.filter((r) => r[4] !== "En plazo"),
    note: "Los minutos restantes corresponden al momento del archivo. Se usan tiempos continuos. Se excluyen los cerrados. El archivo contiene los casos para gestionar, sin enviar mensajes.",
  };
}
