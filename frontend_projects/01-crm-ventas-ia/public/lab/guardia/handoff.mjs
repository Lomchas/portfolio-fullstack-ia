import { readEntries } from '../session.mjs';
export function validateOwners(state, result) {
  return { owners: readEntries(state?.owners, new Set(result.rows.map(row => row[0])),
    v => typeof v === 'string' && v.trim().length > 0 && v.length <= 60 && !/[\r\n]/.test(v)) };
}
// Only carry assignments from still-open tickets with unchanged routing. Never overwrite active work.
export function carryAssignments(current, owners, previous) {
  const prior = new Map(previous.result.rows.map(row => [row[0], row]));
  const now = new Map(current.rows.map(row => [row[0], row]));
  const next = new Map(owners);
  const stats = { carried: 0, already: 0, changed: 0, absent: 0 };
  for (const [id, owner] of previous.state.owners) {
    if (!now.has(id)) { stats.absent++; continue; }
    if (now.get(id)[1] !== prior.get(id)?.[1]) { stats.changed++; continue; }
    if (next.has(id)) { stats.already++; continue; }
    next.set(id, owner); stats.carried++;
  }
  return { owners: next, ...stats };
}
export function queueSummary(rows, owners) {
  const groups = new Map();
  for (const [id, team, , , status] of rows) {
    const current = groups.get(team) ?? [team, 0, 0, 0, 0];
    current[1]++;
    if (status === 'Vencido') current[2]++;
    if (!owners.has(id)) { current[3]++; if (status !== 'En plazo') current[4]++; }
    groups.set(team,current);
  }
  return { columns: ['Equipo','Abiertos','Vencidos','Sin asignar','Urgentes sin asignar'], rows: [...groups.values()].sort((a,b)=>b[4]-a[4]||b[2]-a[2]||a[0].localeCompare(b[0])) };
}
