import test from "node:test";
import assert from "node:assert/strict";
import { calendar } from "../public/lab/orbita/calendar.mjs";
import { schedule } from "../public/lab/orbita/engine.mjs";
import { parseCSV } from "../public/lab/csv.mjs";
import { reconcile } from "../lib/services/reconix.mjs";
import { solveRoute } from "../lib/services/ruta.mjs";
const task = (id, owner, after = []) => ({
  id,
  days: 2,
  name: "T" + id,
  owner,
  after,
});
test("Friday spans Monday; a dependency starts on Tuesday", () => {
  const r = calendar(schedule([task(1, "J"), task(2, "J", [1])]), "2026-12-18");
  assert.equal(r[0].last, "2026-12-21");
  assert.equal(r[1].first, "2026-12-22");
  assert.deepEqual(r[0].conflicts, []);
});
test("concurrent responsibility ignores case and spaces", () =>
  assert.deepEqual(
    calendar(schedule([task(1, "Ana"), task(2, " ANA ")]), "2026-12-18")[1]
      .conflicts,
    ["T1"],
  ));
test("delimiter, BOM, quotes and missing fields", () => {
  assert.deepEqual(parseCSV('\uFEFFid;label\r\n1;"a;b"\r\n').rows, [
    ["1", "a;b"],
  ]);
  assert.throws(() => parseCSV("x,y\n1"));
  assert.throws(() => parseCSV("x,x\n1,2"));
});
const posting = (id) => ({ id, ref: "A", amount: 5, date: "2026-09-01" });
const fixture = {
  bank: [posting("b"), posting("c")],
  ledger: [posting("l"), posting("m")],
};
const decision = { bank: "b", ledger: "m", reason: "Comprobante" };
test("review retains unmatched ledger accounts", () => {
  const r = reconcile({ ...fixture, decisions: [decision] });
  assert.equal(r.rows[0].ledger, "m");
  assert.deepEqual(r.openLedger, ["l"]);
  assert.equal(r.rows[1].ledger, null);
});
test("reject double allocation, invalid pair and undocumented choices", () => {
  for (const decisions of [
    [decision, { ...decision, bank: "c" }],
    [{ ...decision, ledger: "fake" }],
    [{ ...decision, reason: "" }],
  ])
    assert.throws(() => reconcile({ ...fixture, decisions }));
});
const stops = ["A", "B", "C"].map((name, i) => ({ name, lat: 0, lon: i }));
test("directed road costs change best itinerary", () => {
  const r = solveRoute({
    stops,
    matrixKm: [
      [0, 10, 1],
      [1, 0, 8],
      [7, 1, 0],
    ],
  });
  assert.deepEqual(r.path, [0, 2, 1, 0]);
  assert.equal(r.optimalKm, 3);
  assert.equal(r.initialKm, 25);
});
test("matrix cannot silently contain missing or negative distances", () => {
  for (const m of [
    [],
    [
      [0, 1, 1],
      [1, 0, null],
      [1, 1, 0],
    ],
    [
      [0, 1, 1],
      [1, 0, -1],
      [1, 1, 0],
    ],
  ])
    assert.throws(() => solveRoute({ stops, matrixKm: m }));
});
