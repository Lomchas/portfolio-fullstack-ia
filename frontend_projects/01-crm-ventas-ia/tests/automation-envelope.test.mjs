import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnvelope } from '../public/lab/ops-envelope.mjs';
import { previewCampo } from '../public/lab/guardia/receive.mjs';
import { previewNorte, reviewNeeds, validateStoredNeeds, scenarioNorte, acceptBatch } from '../public/lab/abasto/receive.mjs';
import { processBatch as abasto } from '../public/lab/abasto/engine.mjs';
const wrap=(kind,source,records)=>createEnvelope({kind,source,id:'fixture',createdAt:'2026-12-30T10:00:00Z',records});
const base='ticket;tipo;prioridad;minutos;estado\nX;pago;alta;3;abierto';
const incident={id:'I-1',type:'calidad',priority:'alta',ageMinutes:23,team:'Calidad'};
test('Campo preview and confirm data: dedupe, conflicting age or closed ticket rejects full lot',()=>{
 const e=wrap('incidents','campo',[incident]);
 const preview=previewCampo(base,e,1,{});assert.equal(preview.added,1);assert.match(preview.raw,/I-1;calidad;alta;23;abierto/);
 const again=previewCampo(preview.raw,e,1,{});assert.equal(again.added,0);assert.equal(again.duplicates,1);
 const fresh=previewCampo(preview.raw,wrap('incidents','campo',[{...incident,ageMinutes:24}]),1,{});assert.equal(fresh.updated,1);assert.match(fresh.raw,/24;abierto/);
 const stale=previewCampo(fresh.raw,e,1,{});assert.equal(stale.stale,1);assert.equal(stale.updated,0);assert.match(stale.raw,/24;abierto/);
 assert.throws(()=>previewCampo(preview.raw,wrap('incidents','campo',[{...incident,priority:'baja'}]),1,{}));
 assert.throws(()=>previewCampo(preview.raw.replace('23;abierto','23;cerrado'),e,1,{}));
 assert.throws(()=>previewCampo(base,wrap('incidents','campo',[{...incident,person:'secret'}]),1,{}));
 assert.throws(()=>previewCampo(base,wrap('incidents','norte',[incident]),1,{}));
});
const need={id:'N-1',siteId:'Sede A',sku:'X',product:'Item',units:5,demand:9,stock:4,revision:2};
test('Norte preserves current Abasto plan, exact SKU review, dedupe and conflict isolation',()=>{
 const envelope=wrap('replenishment-needs','norte',[need]);
 const p=previewNorte([],envelope);assert.equal(p.added,1);
 const plan=abasto('sku;proveedor;stock;transito;plazo;empaque;ventas7d;precio\nX;S;2;3;3;2;2,2,2,2,2,2,2;100',0);const before=JSON.stringify(plan);
 assert.deepEqual(reviewNeeds(p.records,plan)[0],['Sede A','X','Item',2,5,'S',5,2,2]);assert.equal(JSON.stringify(plan),before);
 assert.equal(previewNorte(p.records,envelope).duplicates,1);
 assert.throws(()=>previewNorte(p.records,wrap('replenishment-needs','norte',[{...need,units:6,demand:10}])),/./);
 assert.throws(()=>previewNorte([],wrap('replenishment-needs','norte',[{...need,units:6}])),/./);
 assert.equal(reviewNeeds([{...need,sku:'unknown'}],plan)[0][5],'Sin coincidencia exacta');
 assert.throws(()=>validateStoredNeeds([need,need]));
});

test('Norte scenario one package, consolidates sites, budget and whole packs; blocks ambiguous revisions',()=>{
 const other={...need,id:'N-2',siteId:'Sede B',units:2,demand:6};
 const e=wrap('replenishment-needs','norte',[need,other,{...need,id:'N-3',sku:'unknown'}]);
 const plan=abasto('sku;proveedor;stock;transito;plazo;empaque;ventas7d;precio\nX;S;2;3;3;2;2,2,2,2,2,2,2;100',0);const before=JSON.stringify(plan);
 const r=scenarioNorte(e,plan,new Map(Object.entries(plan.prices)),550);
 assert.equal(r.total,400);assert.equal(r.balance,150);assert.deepEqual(r.rows[0],['X','S',2,7,2,2,4,400,3,'Presupuesto limitado']);assert.equal(r.rows[1][9],'SKU no emparejado');assert.equal(JSON.stringify(plan),before);
 assert.throws(()=>scenarioNorte(wrap('replenishment-needs','norte',[need,{...other,revision:3}]),plan,new Map(),0));
 assert.throws(()=>scenarioNorte(wrap('replenishment-needs','norte',[need,{...other,siteId:need.siteId}]),plan,new Map(),0));
 assert.equal(acceptBatch([],e).added,true);assert.equal(acceptBatch([e],e).added,false);
});
