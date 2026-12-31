import test from "node:test";
import assert from "node:assert/strict";
import {readBackendJSON, restoreReconix, reconixSnapshot, restoreRoute} from "../public/lab/backend-session.mjs";
const date="2026-12-30", at="2026-12-30T12:00:00.000Z";
const batch={days:2,bank:[{id:"B1",date,ref:"X",amount:100}],
  ledger:[{id:"L1",date,ref:"X",amount:100},{id:"L2",date,ref:"X",amount:100}]};
test("Reconix portable session preserves final review, undo history and totals",()=>{
  const d={bank:"B1",ledger:"L2",reason:"Comprobante 23"};
  const log=[{at,action:"match",bank:"B1",ledger:"L1",reason:"Comprobante 12"},
    {at,action:"undo",bank:"B1"},{at,action:"match",...d}];
  const restored=restoreReconix(JSON.parse(JSON.stringify(reconixSnapshot(batch,[d],log))));
  assert.deepEqual(restored.decisions,[d]);
  assert.deepEqual(restored.log,log);
  assert.equal(restored.result.rows[0].ledger,"L2");
  assert.equal(restored.result.totals.pendingLedger,100);
});
test("Reconix rejects manipulated history or invalid decisions",()=>{
  const d={bank:"B1",ledger:"L2",reason:"Comprobante 23"};
  assert.throws(()=>restoreReconix({schemaVersion:1,input:{...batch,decisions:[d]},log:[]}),/historial/i);
  assert.throws(()=>restoreReconix({schemaVersion:1,input:{...batch,decisions:[{...d,ledger:"missing"}]},log:[]}));
  assert.throws(()=>restoreReconix({schemaVersion:1,input:{...batch,decisions:[]},log:[{at,action:"undo",bank:"B1"}]}));
});
test("Route JSON restores directed matrix, schedule, route and defaults",()=>{
  const body={stops:[{name:"Base",lat:0,lon:0},{name:"Entrega",lat:0,lon:1}],roundTrip:true,
    matrixKm:[[0,8],[10,0]],schedule:{departure:"23:50",speedKmh:30,serviceMinutes:10}};
  const r=restoreRoute(JSON.parse(JSON.stringify(body)));
  assert.deepEqual(r.body,body); assert.equal(r.result.optimalKm,18); assert.equal(r.result.itinerary.endMinute,1476);
  assert.equal(restoreRoute({stops:body.stops}).body.schedule.departure,"08:00");
  assert.throws(()=>restoreRoute({...body,matrixKm:[[0,8],[10,1]]}));
  assert.throws(()=>restoreRoute({...body,schedule:null}));
});
test("Local JSON read rejects invalid file and oversize before reading",async()=>{
  assert.deepEqual(await readBackendJSON({size:2,text:async()=>"{}"}),{});
  await assert.rejects(readBackendJSON({size:3,text:async()=>"{x}"}),/JSON inválido/);
  await assert.rejects(readBackendJSON({size:16777217,text:async()=>{throw Error("must not read")}}),/16 MiB/);
});
