import test from "node:test";
import assert from "node:assert/strict";
import {campoIncidents,conteoAdjustments} from "../public/lab/mobile-handoff.mjs";
import {parseEnvelope} from "../public/lab/ops-envelope.mjs";

const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const now=Date.parse("2026-12-30T12:30:00Z");
const item={id:id(1),failed:true,created:"2026-12-30T12:00:00Z",priority:"alta",owner:"private-name",notes:"private-note",image:"private-photo",site:"private-site",lot:"private-lot",assignee:"private-assignee",action:"private-action"};
const event=(n,kind,v)=>({id:id(n),kind,time:now+n,...v});
const history=[
  event(1,"catalog",{site:"Bodega norte",items:[["SKU ñ","Café",10],["B-2","Té",5]]}),
  event(2,"add",{code:"SKU ñ",qty:8}),
  event(3,"add",{code:"B-2",qty:5}),
  event(4,"close",{site:"Bodega norte",owner:"secret-owner",note:"secret-note",rows:[["SKU ñ","Café",10,8,-2],["B-2","Té",5,5,0]]}),
  event(5,"add",{code:"SKU ñ",qty:20})
];
test("Campo exports active ID/classification only, no private fields and no closed/conforming rows",()=>{
  const result=campoIncidents([item,{...item,id:id(2),closed:{proof:"secret-proof"}},{...item,id:id(3),failed:false}],{id:id(99),now});
  assert.deepEqual(result.records,[{id:id(1),type:"calidad",priority:"alta",ageMinutes:30,team:"Calidad"}]);
  assert.equal(result.kind,"incidents");assert.equal(result.source,"campo");assert.equal(result.schemaVersion,1);
  assert.equal(JSON.stringify(result).includes("private"),false);
  assert.deepEqual(parseEnvelope(JSON.stringify(result),{kind:"incidents",source:"campo"}),result);
});
test("Campo rejects invalid priorities, repeated IDs and empty handoff",()=>{
  const options={id:id(99),now};
  assert.throws(()=>campoIncidents([{...item,priority:"urgente"}],options),/prioridad/);
  assert.throws(()=>campoIncidents([item,item],options),/repetidos/);
  assert.throws(()=>campoIncidents([{...item,failed:false}],options),/abiertos/);
});
test("Conteo exports only discrepancies in selected verified closure; stable identity on reexport and Unicode",()=>{
  const unchanged=structuredClone(history);
  const a=conteoAdjustments(history,id(4)),b=conteoAdjustments(history,id(4));
  assert.deepEqual(a,b);
  assert.deepEqual(a.records,[{id:id(4)+":0",closureId:id(4),siteId:"Bodega norte",sku:"SKU ñ",product:"Café",expected:10,counted:8,delta:-2}]);
  assert.equal(a.id,id(4));assert.equal(a.kind,"inventory-adjustments");assert.equal(a.source,"conteo");assert.equal(JSON.stringify(a).includes("secret"),false);
  assert.deepEqual(history,unchanged);
  assert.deepEqual(parseEnvelope(JSON.stringify(a),{kind:"inventory-adjustments",source:"conteo"}),a);
});
test("Conteo rejects active rows, manipulated closing totals and equal-only closure",()=>{
  assert.throws(()=>conteoAdjustments(history,id(5)),/cierre válido/);
  const bad=structuredClone(history);bad[3].rows[0][4]=-1;
  assert.throws(()=>conteoAdjustments(bad,id(4)),/Totales/);
  const equal=structuredClone(history);equal[1].qty=10;equal[3].rows[0]=["SKU ñ","Café",10,10,0];
  assert.throws(()=>conteoAdjustments(equal,id(4)),/diferencias/);
});
