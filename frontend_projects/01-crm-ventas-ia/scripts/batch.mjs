import { readFile, writeFile, rename, stat, rm } from "node:fs/promises";
import { processBatch as abasto } from "../public/lab/abasto/engine.mjs";
import { processBatch as guardia } from "../public/lab/guardia/engine.mjs";
import { quote, coverageReport } from "../public/lab/abasto/budget.mjs";
import { encode } from "../public/lab/batch.mjs";
import { resolve } from "node:path";
import { randomUUID, createHash } from "node:crypto";
const [name, input, output, ...args] = process.argv.slice(2);
const run = new Map([["guardia", guardia], ["abasto", abasto]]).get(name);
if (!run || !input || !output || resolve(input) === resolve(output))
  throw Error("node scripts/batch.mjs guardia|abasto entrada.csv salida.csv [entero] [--policy ALTA,MEDIA,BAJA | --budget COP]");
let option;
if (args.length && !args[0].startsWith("--")) option = Number(args.shift());
let policy = {}, budget;
while (args.length) {
  const flag = args.shift(), value = args.shift();
  if (flag === "--policy" && name === "guardia" && !Object.keys(policy).length &&
      /^\d{1,7},\d{1,7},\d{1,7}$/.test(value ?? "")) {
    const [alta, media, baja] = value.split(",");
    policy = { alta, media, baja };
  } else if (flag === "--budget" && name === "abasto" && budget === undefined &&
             /^\d+$/.test(value ?? "")) {
    budget = Number(value);
  } else throw Error("Opción inválida: " + flag);
}
if ((await stat(input)).size > 500000) throw Error("Máximo 500 KB");
const raw = await readFile(input);
const r = run(raw.toString("utf8"), option, policy);
let columns = r.columns, rows = r.output, summary = {};
if (budget !== undefined) {
  const result = quote(r, new Map(Object.entries(r.prices)), new Map(), budget, true);
  columns = ["Proveedor", "SKU", "Paquetes", "Unidades por paquete", "Cantidad", "COP unitario", "Total COP"];
  rows = result.lines.filter(l => l.units > 0)
    .map(l => [l.vendor, l.sku, l.qty, l.pack, l.units, l.price, l.subtotal]);
  summary = { budget, total: result.total, balance: result.balance, pendingReferences: coverageReport(result).pending };
}
const csv = encode([columns, ...rows]);
const tmp = output + "." + randomUUID() + ".tmp";
try {
  await writeFile(tmp, csv, { flag: "wx" });
  await rename(tmp, output);
} catch (error) {
  await rm(tmp, { force: true }).catch(() => {});
  throw error;
}
const hash = value => createHash("sha256").update(value).digest("hex");
console.log(JSON.stringify({
  contract: 1, app: name,
  parameter: option ?? (name === "guardia" ? 1 : 2),
  ...(name === "guardia" ? { policy: { alta: 60, media: 240, baja: 960, ...Object.fromEntries(Object.entries(policy).map(([k,v]) => [k, Number(v)])) } } : {}),
  inputSha256: hash(raw), outputSha256: hash(csv),
  metrics: r.metrics, duplicates: r.duplicates, records: rows.length, ...summary,
}));
