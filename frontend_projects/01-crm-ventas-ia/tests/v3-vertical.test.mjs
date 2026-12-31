import test from "node:test";
import assert from "node:assert/strict";
import {campoIncidents,conteoAdjustments} from "../public/lab/mobile-handoff.mjs";
import {validateCampo,validateConteo} from "../public/lab/mobile-backup.mjs";
import {parseEnvelope} from "../public/lab/ops-envelope.mjs";
import {previewCampo} from "../public/lab/guardia/receive.mjs";
import {processBatch as guardia} from "../public/lab/guardia/engine.mjs";
import {parseAdjustments,reviewAdjustments,applyAdjustments,residualEnvelope} from "../../02-norte/src/ops.ts";
import {plan} from "../../02-norte/src/plan.ts";
import {previewNorte,reviewNeeds,acceptBatch,scenarioNorte} from "../public/lab/abasto/receive.mjs";
import {processBatch as abasto} from "../public/lab/abasto/engine.mjs";
import {quote,coverageReport} from "../public/lab/abasto/budget.mjs";

const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const stamp="2026-12-30T12:30:00.000Z", now=Date.parse(stamp);
const site="Bodega norte", product="Café de origen", sku="77001";
const record={id:id(1),created:"2026-12-30T11:00:00.000Z",site,lot:"LOT-QA-30",owner:"Inspector ficticio",
  values:["Conforme","Conforme","Hallazgo","Conforme","Conforme"],failed:true,
  notes:"Recibidas 30 unidades; tres con sello roto, separadas.",action:"Aislar 3 unidades",assignee:"Responsable ficticio",priority:"alta",image:"data:image/jpeg;base64,AAAA"};
const event=(n,kind,v)=>({id:id(n),kind,time:now+n,...v});
const history=[
  event(10,"catalog",{site,items:[[sku,product,30]]}),
  event(11,"add",{code:sku,qty:27}),
  event(12,"close",{site,owner:"Auditor ficticio",note:"30 recibidas, 3 separadas; 27 disponibles.",rows:[[sku,product,30,27,-3]]}),
];
const snapshot=()=>({stores:[site,"Bodega sur","Bodega central"],cost:[[0,100,100],[100,0,100],[100,100,0]],items:[{name:product,margin:1000,stock:[30,0,0],demand:[30,0,0]}],history:[],revision:0});
const header="ticket;tipo;prioridad;minutos;estado";
const priorRaw=header+"\nQA-OTHER;pago;baja;1;abierto";
const batch="sku;proveedor;stock;transito;plazo;empaque;ventas7d;precio\n77001;Ficticio;27;0;3;2;10,10,10,10,10,10,10;100";
const encoded=x=>JSON.stringify(x);

test("v3 vertical: recepción 30, tres defectuosas: una incidencia ID-only, Guardia sin duplicados",()=>{
  validateCampo([record]);
  const sourceBefore=structuredClone(record);
  const transfer=campoIncidents([record],{id:id(2),now});
  const wire=parseEnvelope(encoded(transfer),{kind:"incidents",source:"campo"});
  assert.equal(wire.records.length,1);
  assert.deepEqual(wire.records[0],{id:id(1),type:"calidad",priority:"alta",ageMinutes:90,team:"Calidad"});
  assert.deepEqual(Object.keys(wire.records[0]).sort(),["ageMinutes","id","priority","team","type"]);
  for(const secret of [record.site,record.lot,record.owner,record.notes,record.action,record.assignee,record.image])assert.equal(encoded(wire).includes(secret),false);
  assert.deepEqual(record,sourceBefore);
  const first=previewCampo(priorRaw,encoded(wire),1,{});
  assert.equal(first.added,1);assert.equal(first.duplicates,0);
  assert.equal(guardia(first.raw,1,{}).rows.filter(x=>x[0]===record.id).length,1);
  assert.deepEqual(guardia(first.raw,1,{}).rows.find(x=>x[0]===record.id),[record.id,"Calidad","alta",-30,"Vencido"]);
  const replay=previewCampo(first.raw,encoded(wire),1,{});
  assert.equal(replay.added,0);assert.equal(replay.duplicates,1);
  assert.equal(guardia(replay.raw,1,{}).rows.length,2);
  const later=campoIncidents([record],{id:id(3),now:now+15*60000});
  const updated=previewCampo(replay.raw,encoded(later),1,{});
  assert.equal(updated.updated,1);assert.equal(updated.added,0);
  assert.deepEqual(guardia(updated.raw,1,{}).rows.find(x=>x[0]===record.id),[record.id,"Calidad","alta",-45,"Vencido"]);
  const older=previewCampo(updated.raw,encoded(wire),1,{});
  assert.equal(older.stale,1);assert.equal(older.raw,updated.raw);
  const bad={...wire,records:[{...wire.records[0],id:id(4)}, {...wire.records[0],priority:"baja"}]};
  assert.throws(()=>previewCampo(first.raw,encoded(bad),1,{}));
  assert.equal(guardia(first.raw,1,{}).rows.filter(x=>x[0]===record.id).length,1);
});

test("v3 vertical: cierre 30→27, ajuste explícito, residual 3 y Abasto sin compra automática",async()=>{
  validateConteo(history);
  const beforeHistory=structuredClone(history);
  const wire=conteoAdjustments(history,id(12));
  assert.deepEqual(wire.records,[{id:id(12)+":0",closureId:id(12),siteId:site,sku,product,expected:30,counted:27,delta:-3}]);
  assert.deepEqual(conteoAdjustments(history,id(12)),wire);
  assert.deepEqual(history,beforeHistory);
  const source=snapshot(),before=structuredClone(source);
  const parsed=parseAdjustments(encoded(wire));
  assert.equal(reviewAdjustments(source,parsed)[0].status,"ready");
  assert.deepEqual(source,before); // preview is not a stock mutation
  assert.throws(()=>applyAdjustments(source,parsed,[],0,stamp));
  assert.throws(()=>applyAdjustments(source,parsed,[wire.records[0].id],1,stamp));
  const altered={...wire.records[0],id:id(99)+":0",closureId:id(99),siteId:"Sede inexistente"};
  const mixed=parseAdjustments(encoded({...wire,records:[wire.records[0],altered]}));
  assert.throws(()=>applyAdjustments(source,mixed,mixed.records.map(r=>r.id),0,stamp));
  assert.deepEqual(source,before); // partially valid selection was atomic
  const applied=applyAdjustments(source,parsed,[wire.records[0].id],0,stamp);
  assert.equal(applied.items[0].stock[0],27);assert.equal(applied.revision,1);
  assert.equal(reviewAdjustments(applied,parsed)[0].status,"duplicate");
  assert.throws(()=>applyAdjustments(applied,parsed,[wire.records[0].id],1,stamp));
  assert.equal(reviewAdjustments(applied,parseAdjustments(encoded({...wire,records:[{...wire.records[0],counted:26,delta:-4}]})))[0].status,"conflict");
  assert.equal(plan(applied,100,10).total,0); // no stock available at other branches
  const priorApplied=structuredClone(applied);
  const residual=await residualEnvelope(applied,100,[0,0,0],id(30),stamp);
  assert.equal(residual.records.length,1);
  const need=residual.records[0];
  assert.deepEqual({...need,id:undefined},{id:undefined,siteId:site,sku,product,units:3,demand:30,stock:27,revision:1});
  const again=await residualEnvelope(applied,100,[0,0,0],id(31),stamp);
  assert.deepEqual(again.records,residual.records);
  assert.deepEqual(applied,priorApplied);
  const existing=[];
  const review=previewNorte(existing,encoded(residual));
  assert.equal(review.added,1);assert.equal(review.duplicates,0);assert.equal(existing.length,0);
  const repeated=previewNorte(review.records,encoded(again));
  assert.equal(repeated.added,0);assert.equal(repeated.duplicates,1);
  const conflict={...residual,records:[{...need,stock:26,units:4}]};
  assert.throws(()=>previewNorte(review.records,encoded(conflict)));
  assert.deepEqual(review.records,parseEnvelope(encoded(residual)).records);
  const planAbasto=abasto(batch,0);
  const planBefore=structuredClone(planAbasto);
  assert.deepEqual(reviewNeeds(review.records,planAbasto),[[site,sku,product,1,3,"Ficticio",27,4,2]]);
  assert.deepEqual(planAbasto,planBefore); // Norte preview does not modify independent Abasto planning
  const result=quote(planAbasto,new Map([[sku,100]]),new Map(),200,true);
  assert.equal(result.total,200);assert.equal(result.balance,0);assert.equal(result.lines[0].units,2);
  assert.deepEqual(coverageReport(result).rows, [["Ficticio",sku,30,27,2,29,1,200]]);
  assert.deepEqual(planAbasto,planBefore); // projection not a stock write
  const accepted=acceptBatch([],review.envelope);
  assert.equal(accepted.added,true);
  assert.equal(acceptBatch(accepted.batches,review.envelope).added,false);
  const secondBatch=acceptBatch(accepted.batches,repeated.envelope);
  assert.equal(secondBatch.batches.length,2);
  const beforeBatches=structuredClone(secondBatch.batches);
  const proposal=scenarioNorte(accepted.batches[0],planAbasto,new Map([[sku,100]]),200);
  assert.deepEqual(proposal,{rows:[[sku,"Ficticio",1,3,2,1,2,200,1,"Presupuesto limitado"]],total:200,balance:0,revision:1});
  const complete=scenarioNorte(accepted.batches[0],planAbasto,new Map([[sku,100]]),400);
  assert.deepEqual(complete,{rows:[[sku,"Ficticio",1,3,2,2,4,400,0,"Cubierto en propuesta"]],total:400,balance:0,revision:1});
  assert.deepEqual(secondBatch.batches,beforeBatches);
  assert.deepEqual(planAbasto,planBefore);
  assert.throws(()=>acceptBatch(accepted.batches,conflict));
  const ambiguous={...residual,records:[need,{...need,id:id(40)}]};
  assert.throws(()=>scenarioNorte(ambiguous,planAbasto,new Map([[sku,100]]),200));
});
