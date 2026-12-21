import { schedule } from "../public/lab/orbita/engine.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
const task = (id, days, ...after) => ({ id, days, name: "A", after });
test("join takes longest dependency and computes float", () => {
  const r = schedule([task(1, 3), task(2, 2), task(3, 5, 1, 2)]);
  assert.equal(r.duration, 8);
  assert.deepEqual(
    r.ordered.map((a) => a.slack),
    [0, 1, 0],
  );
});
test("cycles, duplicate ids and missing tasks rejected", () => {
  for (const a of [
    [task(1, 1, 2), task(2, 1, 1)],
    [task(1, 2), task(1, 3)],
    [task(1, 3, 9)],
  ])
    assert.throws(() => schedule(a));
});
