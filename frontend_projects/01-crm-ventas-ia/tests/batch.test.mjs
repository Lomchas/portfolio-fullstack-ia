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
