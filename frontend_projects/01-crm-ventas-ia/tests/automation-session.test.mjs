import test from "node:test";
import assert from "node:assert/strict";
import { parseSession, serializeSession, readEntries } from "../public/lab/session.mjs";
import * as guardia from "../public/lab/guardia/engine.mjs";
import * as abasto from "../public/lab/abasto/engine.mjs";
import { quote } from "../public/lab/abasto/budget.mjs";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const validate = (s,r) => readEntries(s.owners, new Set(r.rows.map(x=>x[0])),
  x=>typeof x==="string" && x.length<=60);
test("Portable Guardia sessions validate source, options and open ticket IDs", () => {
  const data = serializeSession("guardia",guardia.sample,2,{alta:"120"},{owners:[["INC-401","Ana"]]});
  const restored = parseSession(data,"guardia",guardia.processBatch,validate);
  assert.deepEqual(restored.state,[["INC-401","Ana"]]);
  assert.equal(restored.result.rows.find(x=>x[0]==="INC-401")[3],-20);
  assert.throws(()=>parseSession(data,"abasto",abasto.processBatch,validate));
  const closed = JSON.parse(data); closed.state.owners = [["INC-404","Ana"]];
  assert.throws(()=>parseSession(JSON.stringify(closed),"guardia",guardia.processBatch,validate));
  assert.throws(()=>parseSession(data.replace('"120"','"0"'),"guardia",guardia.processBatch,validate));
  assert.throws(()=>readEntries([["INC-401","A"],["INC-401","B"]],new Set(["INC-401","INC-402"]),()=>true));
});
test("Duplicate rows with trimmed fields remain idempotent", () => {
  const r=guardia.processBatch(guardia.sample+"\nINC-401 ; pago ; alta ; 140 ; abierto");
  assert.equal(r.duplicates,2);
});
test("Replenishment exact weighted target and safe subtotal", () => {
  const raw="sku;proveedor;stock;transito;plazo;empaque;ventas7d;precio\nX;S;0;0;28;1;1,0,0,0,0,0,0;1";
  const r=abasto.processBatch(raw,0);
  assert.equal(r.rows[0][3],1);
  assert.equal(quote(r,new Map([["X",1]]),new Map(),1,true).total,1);
});
const script=fileURLToPath(new URL("../scripts/batch.mjs", import.meta.url));
test("CLI applies policies and budget, records checksums, preserves CSV on bad options", t => {
  const dir=mkdtempSync(join(tmpdir(),"automation-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const src=join(dir,"input.csv"), dst=join(dir,"out.csv");
  const run=(...args)=>spawnSync(process.execPath,[script,...args],{encoding:"utf8"});
  writeFileSync(src,guardia.sample);
  const g=run("guardia",src,dst,"1","--policy","200,300,1000");
  assert.equal(g.status,0,g.stderr);
  const summary=JSON.parse(g.stdout);
  assert.equal(summary.policy.alta,200);
  assert.match(summary.inputSha256,/^[a-f0-9]{64}$/);
  let prior=readFileSync(dst,"utf8");
  assert.notEqual(run("guardia",src,dst,"1","--policy","0,300,1000").status,0);
  assert.equal(readFileSync(dst,"utf8"),prior);
  writeFileSync(src,"sku;proveedor;stock;transito;plazo;empaque;ventas7d;precio\nX;S;0;0;3;2;2,2,2,2,2,2,2;100");
  const b=run("abasto",src,dst,"0","--budget","450");
  assert.equal(b.status,0,b.stderr);
  assert.equal(JSON.parse(b.stdout).total,400);
  assert.match(readFileSync(dst,"utf8"),/S;X;2;2;4;100;400/);
});
