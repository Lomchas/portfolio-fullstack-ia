// Portable, explicit local snapshots. No browser storage or network upload.
import { reconcile } from "./reconix/engine.mjs";
import { solveRoute } from "./ruta/engine.mjs";
function check(ok, message) { if (!ok) throw new RangeError(message); }
const object = x => x && typeof x === "object" && !Array.isArray(x);
export async function readBackendJSON(file) {
  check(file && file.size <= 16 * 1024 * 1024, "Selecciona un JSON de hasta 16 MiB");
  try { return JSON.parse(await file.text()); }
  catch { throw new RangeError("JSON inválido"); }
}
export function restoreReconix(snapshot) {
  check(object(snapshot) && snapshot.schemaVersion === 1 && object(snapshot.input), "Archivo Reconix v1 inválido");
  const { bank, ledger, days, decisions } = snapshot.input;
  check(Array.isArray(decisions), "Faltan decisiones");
  const result = reconcile({ bank, ledger, days, decisions });
  // Preserve local review history, validate its shape and final decisions.
  // It is deliberately not an authenticated audit trail.
  check(Array.isArray(snapshot.log) && snapshot.log.length <= 10000, "Historial inválido o demasiado largo");
  const byBank = new Map(), reserved = new Set();
  const bankIds = new Set(bank.map(x => x.id)), ledgerIds = new Set(ledger.map(x => x.id));
  const log = snapshot.log.map(event => {
    check(object(event) && typeof event.at === "string" && event.at.length === 24 && Number.isFinite(Date.parse(event.at)) && new Date(event.at).toISOString() === event.at && bankIds.has(event.bank), "Evento de revisión inválido");
    if (event.action === "match") {
      check(!byBank.has(event.bank) && ledgerIds.has(event.ledger) && !reserved.has(event.ledger) && typeof event.reason === "string" && event.reason.trim().length >= 4 && event.reason.length <= 200, "Cruce histórico inválido");
      const item = { bank:event.bank, ledger:event.ledger, reason:event.reason.trim() };
      byBank.set(event.bank,item); reserved.add(item.ledger);
      return { at:event.at, action:"match", ...item };
    }
    check(event.action === "undo" && byBank.has(event.bank), "Deshacer histórico inválido");
    reserved.delete(byBank.get(event.bank).ledger); byBank.delete(event.bank);
    return { at:event.at, action:"undo", bank:event.bank };
  });
  check(byBank.size === decisions.length && decisions.every(d => {
    const x=byBank.get(d.bank); return x?.ledger===d.ledger && x.reason===d.reason.trim();
  }), "El historial no coincide con las decisiones actuales");
  const cleanRows = rows => rows.map(({id,date,ref,amount}) => ({id,date,ref,amount}));
  const batch={bank:cleanRows(bank),ledger:cleanRows(ledger),days:days ?? 2};
  return {batch,decisions:decisions.map(({bank,ledger,reason})=>({bank,ledger,reason:reason.trim()})),log,result};
}
export function reconixSnapshot(batch, decisions, log) {
  // The export itself must round trip before offering a file.
  const snapshot={schemaVersion:1,input:{bank:batch.bank,ledger:batch.ledger,days:batch.days,decisions},log};
  restoreReconix(snapshot);
  return snapshot;
}
export function restoreRoute(input) {
  check(object(input), "Archivo de ruta inválido");
  const body={stops:input.stops,roundTrip:input.roundTrip === undefined ? true : input.roundTrip,
    ...(input.matrixKm !== undefined ? {matrixKm:input.matrixKm}:{}),
    ...(input.constraints !== undefined ? {constraints:input.constraints}:{}),
    schedule:input.schedule===undefined ? {departure:"08:00",speedKmh:24,serviceMinutes:12}:input.schedule};
  const result=solveRoute(body);
  return {body,result};
}
