import { readFile, writeFile, rename, stat } from "node:fs/promises";
import { processBatch as abasto } from "../public/lab/abasto/engine.mjs";
import { processBatch as guardia } from "../public/lab/guardia/engine.mjs";
import { encode } from "../public/lab/batch.mjs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
const [name, input, output, option] = process.argv.slice(2);
const run = new Map([
  ["guardia", guardia],
  ["abasto", abasto],
]).get(name);
if (!run || !input || !output || resolve(input) === resolve(output))
  throw Error(
    "node scripts/batch.mjs guardia|abasto entrada.csv salida.csv [entero]",
  );
if ((await stat(input)).size > 500000) throw Error("Máximo 500 KB");
const r = run(
  await readFile(input, "utf8"),
  option === undefined ? undefined : Number(option),
);
const tmp = output + "." + randomUUID() + ".tmp";
await writeFile(tmp, encode([r.columns, ...r.output]), { flag: "wx" });
await rename(tmp, output);
console.log(
  JSON.stringify({
    metrics: r.metrics,
    duplicates: r.duplicates,
    records: r.output.length,
  }),
);
