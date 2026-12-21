import { test } from "node:test";
import assert from "node:assert/strict";
import * as a from "../public/lab/abasto/engine.mjs";
import * as g from "../public/lab/guardia/engine.mjs";
import { encode } from "../public/lab/batch.mjs";
test("removes exact duplicates, skips resolved cases and escalates", () => {
  const r = g.processBatch(g.sample);
  assert.equal(r.duplicates, 1);
  assert.equal(r.rows.length, 5);
  assert.equal(r.output.length, 3);
});
test("reject conflicting IDs and invalid data", () => {
  assert.throws(() =>
    g.processBatch(g.sample + "\nINC-401;otro;alta;5;abierto"),
  );
  assert.throws(() => a.processBatch(a.sample.replace(";6;7,8", ";0;7,8")));
});
test("subtract incoming stock and round to package", () => {
  const source = a.sample.split("\n")[0] + "\nSKU;Vendor;3;1;3;4;4,4,4,4,4,4,4";
  assert.equal(a.processBatch(source, 1).output[0].at(-1), 12);
  assert.equal(
    a.processBatch(source.replace(";3;1;", ";3;20;"), 1).output.length,
    0,
  );
});
test("formula-like text is escaped", () =>
  assert.ok(encode([["=1+2"]]).includes("'=")));
import { quote } from "../public/lab/abasto/budget.mjs";
test("Campo handoff uses elapsed minutes and custom limits in Calidad", () => {
  const src =
    "ticket;tipo;prioridad;minutos;estado\n9f85ce09-99cd-4826-9e9f-87c79f0702ac;calidad;alta;61;abierto";
  const q = g.processBatch(src, 1, { alta: "90" });
  assert.deepEqual(q.rows[0].slice(1), ["Calidad", "alta", 29, "Avisar"]);
  assert.equal(g.processBatch(src, 0).rows[0][4], "Vencido");
  assert.throws(() => g.processBatch(src, 1, { alta: "0" }));
});
const priced =
  "sku;proveedor;stock;transito;plazo;empaque;ventas7d;precio\nX;S;5;0;3;2;2,2,2,2,2,2,2;100\nY;Z;0;0;3;2;2,2,2,2,2,2,2;300";
test("budget reserves full packages in order of cover and keeps remainder", () => {
  const r = a.processBatch(priced, 0),
    p = new Map(Object.entries(r.prices));
  const approved = quote(r, p, new Map(), 899, true);
  assert.deepEqual(
    approved.lines.map((l) => [l.sku, l.units]),
    [
      ["Y", 2],
      ["X", 2],
    ],
  );
  assert.equal(approved.balance, 99);
  assert.equal(quote(r, p, new Map(), 899).balance, -1101);
  assert.equal(quote(r, p, new Map(), 0, true).total, 0);
});
test("refuse missing prices, unsafe totals and fractional packages", () => {
  const r = a.processBatch(priced, 0),
    p = new Map(Object.entries(r.prices));
  assert.throws(() => a.processBatch(priced.replace(";300", ";0")));
  assert.throws(() => quote(r, new Map(), new Map(), 500));
  assert.throws(() => quote(r, p, new Map([["X", 0.5]]), 500));
  assert.throws(() =>
    quote(r, p, new Map([["Y", Number.MAX_SAFE_INTEGER]]), 500),
  );
});
