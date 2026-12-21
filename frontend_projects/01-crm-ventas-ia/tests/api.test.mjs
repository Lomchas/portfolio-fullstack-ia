import { test } from "node:test";
import assert from "node:assert/strict";
import { solveRoute } from "../lib/services/ruta.mjs";
import { reconcile } from "../lib/services/reconix.mjs";
import { endpoint } from "../lib/services/http.mjs";
const a = { id: "a", date: "2026-02-28", ref: "REF 001", amount: -4000 },
  b = { ...a, id: "b", ref: "ref-001", date: "2026-03-01" };
test("signed amounts, spacing and midnight window", () => {
  assert.equal(reconcile({ bank: [a], ledger: [b] }).matched, 1);
  assert.equal(reconcile({ bank: [a], ledger: [b], days: 0 }).matched, 0);
  assert.equal(
    reconcile({ bank: [a], ledger: [{ ...b, amount: 4000 }] }).difference,
    -8000,
  );
});
test("ambiguity on either side requires review", () => {
  for (const [bank, ledger] of [
    [[a, b], [b]],
    [[a], [a, b]],
  ]) {
    const r = reconcile({ bank, ledger });
    assert.equal(r.matched, 0);
    assert.equal(r.openLedger.length, ledger.length);
    assert.ok(r.rows.every((x) => x.status === "Revisar"));
  }
});
test("reject duplicate IDs, impossible dates and fractions", () => {
  for (const bank of [
    [a, a],
    [{ ...a, date: "2026-02-29" }],
    [{ ...a, amount: 2.4 }],
  ])
    assert.throws(() => reconcile({ bank, ledger: [] }), RangeError);
});
const stops = [0, 3, 1, 2].map((lon) => ({ name: "P" + lon, lat: 0, lon }));
test("optimal open path and return", () => {
  assert.deepEqual(solveRoute({ stops, roundTrip: false }).path, [0, 2, 3, 1]);
  const closed = solveRoute({ stops });
  assert.equal(closed.path.at(-1), 0);
  assert.ok(closed.savedKm > 200);
});
test("reject duplicate stop and illegal location", () => {
  assert.throws(() => solveRoute({ stops: [...stops, stops[0]] }));
  assert.throws(() =>
    solveRoute({ stops: [...stops, { name: "x", lat: 91, lon: 0 }] }),
  );
});
test("bound http requests and validate content type", async () => {
  for (const [body, type, expected] of [
    ["{}", "text/plain", 415],
    ["{", "application/json", 400],
    ["x".repeat(200000), "application/json", 413],
    ["{}", "application/json", 422],
    [JSON.stringify({ stops }), "application/json", 200],
  ]) {
    const res = await endpoint(solveRoute)(
      new Request("https://example.org", {
        method: "POST",
        headers: { "content-type": type },
        body,
      }),
    );
    assert.equal(res.status, expected);
  }
});
