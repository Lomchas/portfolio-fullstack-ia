import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { processBatch as guardia } from '../public/lab/guardia/engine.mjs';
import { validateOwners, carryAssignments, queueSummary } from '../public/lab/guardia/handoff.mjs';
import { processBatch as abasto } from '../public/lab/abasto/engine.mjs';
import { quote, coverageReport } from '../public/lab/abasto/budget.mjs';
import { serializeSession, parseSession } from '../public/lab/session.mjs';
const header='ticket;tipo;prioridad;minutos;estado';
test('Guardia merges only still-open same-team assignments without overwriting',()=>{
  const raw=header+'\nA;pago;alta;80;abierto\nB;acceso;media;200;abierto\nC;pago;alta;50;abierto\nD;entrega;media;10;abierto';
  const prior=parseSession(serializeSession('guardia',raw,1,{}, {owners:[['A','Ana'],['B','Beto'],['C','Carla'],['D','Dani']]}),'guardia',guardia,validateOwners);
  const current=guardia(header+'\nA;pago;alta;90;abierto\nB;acceso;media;250;abierto\nC;entrega;alta;55;abierto\nD;entrega;media;20;cerrado');
  const original=new Map([['B','Luis']]);
  const merged=carryAssignments(current,original,prior);
  assert.deepEqual([...merged.owners],[['B','Luis'],['A','Ana']]);
  assert.deepEqual([merged.carried,merged.already,merged.changed,merged.absent],[1,1,1,1]);
  assert.equal(original.size,1);
  const report=queueSummary(current.rows,merged.owners);
  assert.deepEqual(report.rows.find(r=>r[0]==='Logística'),['Logística',1,0,1,1]);
});
test('Abasto consolidates funded, unfunded and already covered items without claiming arrival',()=>{
  const raw='sku;proveedor;stock;transito;plazo;empaque;ventas7d;precio\nA;N;0;0;3;2;2,2,2,2,2,2,2;100\nB;S;0;0;3;2;2,2,2,2,2,2,2;100\nC;N;10;0;3;2;2,2,2,2,2,2,2;100';
  const plan=abasto(raw,0),result=quote(plan,new Map(Object.entries(plan.prices)),new Map(),450,true),report=coverageReport(result);
  assert.equal(result.total,400);assert.equal(result.balance,50);assert.equal(report.pending,2);
  assert.deepEqual(report.rows.find(r=>r[1]==='A'),['N','A',6,0,4,4,2,400]);
  assert.equal(report.rows.find(r=>r[1]==='B')[6],6); assert.equal(report.rows.find(r=>r[1]==='C')[6],0);
  const dir=mkdtempSync(join(tmpdir(),'abasto-review-'));
  try {
    const src=join(dir,'source.csv'),dest=join(dir,'order.csv');writeFileSync(src,raw);
    const script=fileURLToPath(new URL('../scripts/batch.mjs',import.meta.url));
    const run=spawnSync(process.execPath,[script,'abasto',src,dest,'0','--budget','450'],{encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).pendingReferences,2);assert.match(readFileSync(dest,'utf8'),/N;A;2;2;4;100;400/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
