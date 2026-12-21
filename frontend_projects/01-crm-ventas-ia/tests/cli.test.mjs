import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sample as abasto } from "../public/lab/abasto/engine.mjs";
import { sample as guardia } from "../public/lab/guardia/engine.mjs";
const script = fileURLToPath(new URL("../scripts/batch.mjs", import.meta.url));
for (const [name, sample] of Object.entries({ abasto, guardia })) {
  test(
    name + " reproducible CLI and no partial output on validation failure",
    (t) => {
      const dir = mkdtempSync(join(tmpdir(), "batch-"));
      t.after(() => rmSync(dir, { recursive: true, force: true }));
      const src = join(dir, "input.csv"),
        dst = join(dir, "out.csv");
      const run = () => spawnSync(process.execPath, [script, name, src, dst]);
      writeFileSync(src, sample);
      assert.equal(run().status, 0);
      const expected = readFileSync(dst, "utf8");
      assert.ok(expected.split("\n").length > 1);
      assert.equal(run().status, 0);
      assert.equal(readFileSync(dst, "utf8"), expected);
      writeFileSync(src, "bad data");
      assert.notEqual(run().status, 0);
      assert.equal(readFileSync(dst, "utf8"), expected);
    },
  );
}
