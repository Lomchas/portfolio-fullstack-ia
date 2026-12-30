import test from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "../public/lab/reconix/engine.mjs";
import { solveRoute } from "../public/lab/ruta/engine.mjs";
import { endpoint } from "../lib/services/http.mjs";

const tx = (id, amount = 100, ref = "A-1", date = "2026-12-15") => ({id, amount, ref, date});
const base = {bank:[tx("B1"),tx("B2"),tx("B3",-50,"R")],ledger:[tx("L1"),tx("L2",-50,"R")]};
test("Reconix: never reuses reserved postings; net balance and count invariants", () => {
  const before = reconcile(base);
  assert.equal(before.counts.review,2);
  const result = reconcile({...base, decisions:[{bank:"B1",ledger:"L1",reason:"Soporte válido"}]});
  assert.equal(result.rows[1].status,"Asiento ocupado");
  assert.equal(result.rows[1].availableCandidates,0);
  assert.equal(result.counts.manual,1);
  assert.equal(result.counts.automatic,1);
  assert.equal(result.counts.occupied,1);
  assert.deepEqual(result.totals,{bank:150,ledger:50,matched:50,pendingBank:100,pendingLedger:0});
  assert.equal(result.difference,result.totals.pendingBank-result.totals.pendingLedger);
  assert.throws(()=>reconcile({...base,decisions:[{bank:"B1",ledger:"L1",reason:"Soporte válido"},{bank:"B2",ledger:"L1",reason:"Soporte válido"}]}),RangeError);
});
test("Reconix: a single remaining candidate is still reviewed; invalid calendar date fails",()=>{
  const batch={bank:[tx("B1"),tx("B2")],ledger:[tx("L1"),tx("L2")],decisions:[{bank:"B1",ledger:"L1",reason:"Soporte válido"}]};
  const result=reconcile(batch);
  assert.equal(result.rows[1].status,"Revisar");
  assert.equal(result.rows[1].availableCandidates,1);
  assert.throws(()=>reconcile({bank:[tx("B1",1,"R","2026-02-30")],ledger:[]}),RangeError);
});
const stops = [{name:"Base",lat:0,lon:0},{name:"A",lat:0,lon:1},{name:"B",lat:0,lon:2}];
test("Ruta: directed costs agree with brute-force alternatives; itinerary crosses midnight",()=>{
  const matrixKm=[[0,1,9],[5,0,2],[3,7,0]];
  const schedule={departure:"23:58",speedKmh:60,serviceMinutes:5};
  const round=solveRoute({stops,matrixKm,schedule});
  assert.deepEqual(round.path,[0,1,2,0]);
  assert.equal(round.optimalKm,6);
  assert.equal(round.itinerary.elapsedMinutes,16);
  assert.equal(round.itinerary.endMinute,1454);
  assert.equal(round.itinerary.visits.at(-1).serviceMinutes,0);
  const open=solveRoute({stops,matrixKm,schedule,roundTrip:false});
  assert.deepEqual(open.path,[0,1,2]);
  assert.equal(open.itinerary.elapsedMinutes,13);
});
test("Ruta: tiny legs are timed before rounding and invalid schedule fails",()=>{
  const r=solveRoute({stops:stops.slice(0,2),matrixKm:[[0,0.0001],[0,0]],schedule:{departure:"08:00",speedKmh:60,serviceMinutes:0}});
  assert.equal(r.legs[0].km,0);
  assert.equal(r.itinerary.elapsedMinutes,1);
  for (const schedule of [null,{departure:"24:00",speedKmh:10,serviceMinutes:1},{departure:"08:00",speedKmh:0,serviceMinutes:1}])
    assert.throws(()=>solveRoute({stops,schedule}),RangeError);
});
test("HTTP adapters: JSON, validation and content-type contract",async()=>{
  for (const [solve,body] of [[reconcile,base],[solveRoute,{stops,schedule:{departure:"08:00",speedKmh:30,serviceMinutes:15}}]]) {
    const post=endpoint(solve);
    const req=(data,contentType="application/json")=>new Request("https://example.invalid/api",{method:"POST",headers:{"content-type":contentType},body:data});
    let response=await post(req(JSON.stringify(body)));
    assert.equal(response.status,200);
    assert.equal(response.headers.get("Cache-Control"),"no-store");
    assert.deepEqual(await response.json(),solve(body));
    assert.equal((await post(req("{}"))).status,422);
    assert.equal((await post(req("{"))).status,400);
    assert.equal((await post(req("{}","text/plain"))).status,415);
  }
});
