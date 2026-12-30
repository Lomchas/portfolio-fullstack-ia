import test from "node:test";
import assert from "node:assert/strict";
import { getFollowUp, scoreLead } from "../app/lib/ai.ts";
import { formatDate } from "../app/lib/format.ts";

const now = new Date(2026, 11, 30, 15);
const lead = {
  id: "l-1", status: "open", value: 10000, currency: "USD",
  expectedClose: "2027-01-15", tags: []
};
const task = (id, overrides = {}) => ({
  id, leadId: lead.id, type: "tarea", title: id,
  date: new Date(now.getTime() - 3600000).toISOString(), done: false, ...overrides
});

test("prioritizes earliest pending deadline and ignores closed/unrelated tasks", () => {
  const old = task("Venció ayer", { reminder: new Date(now.getTime() - 86400000).toISOString() });
  const future = task("Mañana", { reminder: new Date(now.getTime() + 86400000).toISOString() });
  const done = task("Ya hecha", { done: true });
  const foreign = task("Otra empresa", { leadId: "otra" });
  assert.deepEqual(getFollowUp(lead, [future, done, old, foreign], now), {
    kind: "overdue", text: "Seguimiento vencido: Venció ayer (tarea)"
  });
});
test("scheduled future follow-up is not overdue because creation was in the past", () => {
  assert.equal(getFollowUp(lead, [task("futura", { reminder: new Date(now.getTime() + 3 * 86400000).toISOString() })], now).kind, "scheduled");
  assert.equal(getFollowUp(lead, [task("hoy", { reminder: new Date(now.getTime() + 3600000).toISOString() })], now).kind, "due-today");
});
test("closing date is valid through the local day; yesterday is overdue", () => {
  assert.equal(getFollowUp({...lead, expectedClose:"2026-12-30"}, [], now).kind, "needs-action");
  assert.equal(getFollowUp({...lead, expectedClose:"2026-12-29"}, [], now).kind, "overdue");
  assert.ok(scoreLead({...lead, expectedClose:"2026-12-30"}, [], now).reasons.includes("Cierre esta semana (+6)"));
  assert.ok(scoreLead({...lead, expectedClose:"2026-02-30"}, [], now).reasons.includes("Fecha de cierre inválida; revisar"));
});
test("only recent completed contacts boost score, not notes, tasks or future interactions", () => {
  const baseline = scoreLead(lead, [], now).score;
  assert.equal(scoreLead(lead, [
    task("pendiente"), task("nota", { type: "nota", done: true }),
    task("futura", { type: "llamada", done: true, date: new Date(now.getTime() + 86400000).toISOString() }),
    task("antigua", {type:"email", done:true, date:new Date(now.getTime() - 8 * 86400000).toISOString()})
  ], now).score, baseline);
  assert.equal(scoreLead(lead, [task("1", { type:"llamada", done:true }), task("2", { type:"email", done:true })], now).score, baseline + 20);
});
test("won/lost/archived do not generate commercial follow-up", () => {
  for (const status of ["won", "lost", "archived"]) {
    assert.equal(getFollowUp({...lead, status}, [task("vencida")], now).kind, "closed");
    assert.equal(scoreLead({...lead, status}, [], now).score, status === "won" ? 98 : 5);
  }
});
test("currency does not pretend nominal COP ticket equals USD", () => {
  const a = scoreLead({...lead, currency:"COP", value:1500000}, [], now);
  assert.equal(a.score, scoreLead({...lead,currency:"COP",value:1000}, [], now).score);
  assert.ok(a.reasons.includes("Ticket sin puntuar: moneda distinta de USD"));
});

test("date-only and legacy midnight closing dates display the same commercial day", () => {
  const same = new Date("2026-12-30T12:00:00Z").toLocaleDateString("es-CO", { day:"2-digit", month:"short", year:"numeric", timeZone:"UTC" });
  assert.equal(formatDate("2026-12-30"), same);
  assert.equal(formatDate("2026-12-30T00:00:00.000Z"), same);
});
