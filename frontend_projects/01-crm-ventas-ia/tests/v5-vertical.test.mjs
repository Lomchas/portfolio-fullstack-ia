import test from "node:test";
import assert from "node:assert/strict";
import {seedQuotes} from "../app/lib/seed-misc.ts";
import {previewWorkOrder,addWorkOrder,validWorkOrders,workOrdersEnvelope} from "../app/lib/work-orders.ts";
import {parseEnvelope} from "../public/lab/ops-envelope.mjs";
import {emptyWorkPlan,previewWorkOrders,editWorkTask,completeWorkTask,confirmReady,dispatchEnvelope,inspectWorkPlan} from "../public/lab/orbita/work-orders.mjs";
import {prepareDispatch} from "../public/lab/ruta/dispatch.mjs";
import {solveRoute} from "../public/lab/ruta/engine.mjs";

const acceptedDate="2027-01-04",dueDate="2027-01-08",stamp="2027-01-07T12:00:00Z";
const demoQuote=seedQuotes.find(q=>q.id==="q-demo-cop");
const quotes=["A","B","C"].map(s=>({...structuredClone(demoQuote),id:"q-v5-"+s,notes:"Detalle privado ficticio",number:"QA-"+s}));
const details=[
 {stopName:"Demo parada A",lat:6.200,lon:-75.500,units:2,windowStart:"09:00",windowEnd:"10:00",serviceMinutes:10},
 {stopName:"Demo parada B",lat:6.201,lon:-75.501,units:3,windowStart:"09:30",windowEnd:"11:00",serviceMinutes:15},
 {stopName:"Demo parada C",lat:6.202,lon:-75.502,units:2,windowStart:"12:00",windowEnd:"13:00",serviceMinutes:20}
].map(d=>({...d,acceptedDate,dueDate}));
const crm=()=>({quotes:structuredClone(quotes),leads:[{id:demoQuote.leadId,name:"Contacto ficticio privado",email:"qa-private@example.invalid",phone:"000-private"}],workOrders:[],receivables:[]});
const base={name:"Demo base",lat:6.250,lon:-75.600};
const directed=[[0,10,12,7],[15,0,8,4],[12,20,0,6],[9,5,11,0]];
const ids=quotes.map(q=>"work:"+q.id);
function issueOrders(state=crm(), inputs=details){
  for(const [i,q] of state.quotes.entries()){
    const before=structuredClone(state),p=previewWorkOrder(state,q.id,inputs[i]);
    assert.deepEqual(state,before);
    assert.equal(p.id,"work:"+q.id);assert.equal(p.stopId,"stop:"+q.id);
    const proposed=addWorkOrder(state,p);assert.deepEqual(state,before);
    state={...state,workOrders:proposed};
  }
  return {state,envelope:workOrdersEnvelope(state.workOrders,state.workOrders.map(w=>w.id),"crm-v5-qa",stamp)};
}
function readyPlan(envelope){
  let plan=previewWorkOrders(emptyWorkPlan(),envelope).state;
  for(let i=1;i<=plan.tasks.length;i++)plan=editWorkTask(plan,i,{owner:"Equipo QA "+i,days:1});
  for(let i=1;i<=plan.tasks.length;i++)plan=completeWorkTask(plan,i);
  for(const order of plan.orders)plan=confirmReady(plan,order.id);
  return plan;
}
const schedule=departure=>({departure,speedKmh:60,serviceMinutes:0});
const body=(p,matrixKm,departure)=>({stops:p.stops,matrixKm,roundTrip:true,schedule:schedule(departure),constraints:{date:p.date,vehicleCapacity:5}});
const matrixFor=(indices)=>[0,...indices].map(i=>[0,...indices].map(j=>directed[i][j]));
const nonBase=result=>result.itinerary.visits.filter(v=>v.stopIndex!==0);
const min=t=>Number(t.slice(0,2))*60+Number(t.slice(3));

test("V5 approved quotes → privacy-minimal work orders → human-confirmed dependency and resource plan → capacity-safe directed trips",()=>{
  const {state,envelope}=issueOrders();
  assert.equal(validWorkOrders(state),true);assert.deepEqual(state.receivables,[]);
  assert.ok(state.quotes.every(q=>q.status==="aprobada"));
  const commercial=parseEnvelope(envelope,{kind:"work-orders",source:"crm"});
  assert.equal(commercial.records.reduce((s,r)=>s+r.units,0),7);
  for(const row of commercial.records){
    assert.deepEqual(Object.keys(row).sort(),["acceptedDate","dueDate","id","lat","lon","quoteId","serviceMinutes","stopId","stopName","units","windowEnd","windowStart"]);
    assert.equal(row.id,"work:"+row.quoteId);assert.equal(row.stopId,"stop:"+row.quoteId);
  }
  for(const field of ["leadId","quoteFingerprint","ownerId","amount","currency","price","notes","payment","qa-private@example.invalid","000-private","Detalle privado"])assert.ok(!JSON.stringify(commercial).includes(field));
  const initial=emptyWorkPlan(),initialBefore=structuredClone(initial);
  const preview=previewWorkOrders(initial,commercial);
  assert.deepEqual(initial,initialBefore);assert.equal(preview.added,3);assert.equal(preview.state.tasks.length,9);
  let plan=preview.state;
  for(let i=1;i<=9;i++)plan=editWorkTask(plan,i,{owner:"Equipo etapa "+((i-1)%3),days:1});
  const conflict=inspectWorkPlan(plan);
  assert.equal(conflict.orders.filter(o=>o.conflict).length,3);
  assert.throws(()=>completeWorkTask(plan,1));assert.throws(()=>confirmReady(plan,ids[0]));
  const beforeResolve=structuredClone(plan);
  for(let i=4;i<=9;i++)plan=editWorkTask(plan,i,{owner:"Equipo separado "+i,days:1});
  assert.ok(inspectWorkPlan(beforeResolve).orders.every(o=>o.conflict));
  assert.ok(inspectWorkPlan(plan).orders.every(o=>!o.conflict&&!o.late));
  assert.throws(()=>completeWorkTask(plan,2)); // predecessor must be completed
  assert.throws(()=>dispatchEnvelope(plan,[ids[0]],stamp));
  for(let i=1;i<=3;i++)plan=completeWorkTask(plan,i);
  plan=confirmReady(plan,ids[0]);
  assert.throws(()=>dispatchEnvelope(plan,[ids[0],ids[1]],stamp));
  const replay=previewWorkOrders(plan,commercial);
  assert.equal(replay.added,0);assert.equal(replay.duplicates,3);
  assert.deepEqual(replay.state,plan); // human decisions preserved
  for(let i=4;i<=9;i++)plan=completeWorkTask(plan,i);
  for(const order of ids.slice(1))plan=confirmReady(plan,order);
  assert.equal(plan.ready.length,3);
  const readyBefore=structuredClone(plan);
  const full=dispatchEnvelope(plan,ids,stamp);
  assert.deepEqual(plan,readyBefore);
  assert.equal(full.records.length,3);
  for(const row of full.records){
    assert.deepEqual(Object.keys(row).sort(),["date","id","lat","lon","serviceMinutes","stopId","stopName","units","windowEnd","windowStart","workOrderId"]);
    assert.equal(row.id,"dispatch:"+row.workOrderId.slice(5));
    assert.equal(row.stopId,"stop:"+row.workOrderId.slice(5));
    assert.equal(row.date,dueDate);
  }
  const unmodifiedBase=structuredClone(base);
  const all=prepareDispatch(full,base);
  assert.deepEqual(base,unmodifiedBase);assert.equal(all.requiredUnits,7);
  const impossible=solveRoute(body(all,directed,"08:50"));
  assert.equal(impossible.feasible,false);assert.equal(impossible.reason,"capacity");assert.equal(impossible.requiredUnits,7);
  assert.ok(!("path" in impossible)); // no partially dispatched route
  // Manual selection for two single-vehicle trips; not a fleet optimizer.
  const first=prepareDispatch(dispatchEnvelope(plan,ids.slice(0,2),stamp),base);
  const second=prepareDispatch(dispatchEnvelope(plan,ids.slice(2),"2027-01-07T12:01:00Z"),base);
  assert.notEqual(first.envelope.id,second.envelope.id);
  assert.equal(first.requiredUnits,5);assert.equal(second.requiredUnits,2);
  const t1=solveRoute(body(first,matrixFor([1,2]),"08:50"));
  const t2=solveRoute(body(second,matrixFor([3]),"11:40"));
  assert.equal(t1.feasible,true);assert.equal(t2.feasible,true);
  assert.deepEqual(t1.path,[0,1,2,0]);assert.deepEqual(t2.path,[0,1,0]);
  assert.equal(t1.optimalKm,30);assert.equal(t2.optimalKm,16);
  assert.equal(t1.itinerary.endMinute,597);assert.equal(t2.itinerary.endMinute,749);
  assert.ok(t1.itinerary.endMinute<=t2.itinerary.startMinute); // same vehicle can do both trips
  const visits=[...nonBase(t1),...nonBase(t2)];
  assert.deepEqual(visits.map(v=>[v.travelMinutes,v.arrivalMinute,v.waitMinutes,v.serviceMinutes,v.departureMinute]),[
    [10,540,0,10,550],[8,558,12,15,585],[7,707,13,20,740]
  ]);
  assert.equal(visits.reduce((n,v)=>n+v.units,0),7);
  assert.deepEqual(new Set(visits.map(v=>v.stopId)),new Set(full.records.map(r=>r.stopId)));
  assert.equal(visits.length,3);
  for(const visit of visits){
    const stop=full.records.find(r=>r.stopId===visit.stopId);
    assert.ok(visit.serviceStartMinute>=min(stop.windowStart));assert.ok(visit.departureMinute<=min(stop.windowEnd));
    assert.equal(visit.serviceStartMinute,visit.arrivalMinute+visit.waitMinutes);
  }
  assert.deepEqual(plan,readyBefore);assert.deepEqual(state.receivables,[]);
});

test("V5 stale, duplicated and malformed work/dispatch packages rejected atomically; no real fulfillment state",()=>{
  const {state,envelope}=issueOrders();
  const before=structuredClone(state);
  const stale=crm(),p=previewWorkOrder(stale,quotes[0].id,details[0]);stale.quotes[0].items[0].price++;
  assert.throws(()=>addWorkOrder(stale,p));
  assert.throws(()=>previewWorkOrder(state,quotes[0].id,details[0]));
  assert.deepEqual(state,before);
  const plan=readyPlan(envelope),saved=structuredClone(plan);
  const unknown={...envelope.records[0],quoteId:"new",id:"work:new",stopId:"stop:new",stopName:"Demo parada new"};
  assert.throws(()=>previewWorkOrders(plan,{...envelope,records:[unknown,{...envelope.records[0],units:4}]}));
  assert.throws(()=>previewWorkOrders(plan,{...envelope,records:[{...unknown,dueDate:"2027-01-09"}]}));
  const invalidated=editWorkTask(plan,1,{owner:"Equipo alterno",days:2});
  assert.equal(invalidated.ready.length,0);assert.throws(()=>dispatchEnvelope(invalidated,ids,stamp));
  const full=dispatchEnvelope(plan,ids,stamp);
  const duplicated={...full,records:[...full.records,full.records[0]]};
  assert.deepEqual(prepareDispatch(duplicated,base),prepareDispatch(full,base));
  for(const malformed of [
    {...full.records[0],units:0},{...full.records[0],stopId:"stop:other"},{...full.records[0],date:"2027-01-09"},
    {...full.records[0],windowEnd:"09:01"},{...full.records[0],paid:true}
  ])assert.throws(()=>prepareDispatch({...full,records:[malformed,...full.records.slice(1)]},base));
  const part=prepareDispatch(dispatchEnvelope(plan,[ids[0]],stamp),base);
  const invalidWindow=solveRoute(body(part,matrixFor([1]),"09:55"));
  assert.equal(invalidWindow.feasible,false);assert.equal(invalidWindow.reason,"windows");assert.ok(!("path" in invalidWindow));
  assert.deepEqual(plan,saved);assert.deepEqual(state,before);
});

test("V5 CRM boundary schema survives both importers; cross-envelope duplicate labels and invalid IDs reject",()=>{
  const q={...structuredClone(quotes[0]),id:"x".repeat(74)};
  const d={...details[0],stopName:"demo parada "+"x".repeat(20),serviceMinutes:720,windowStart:"06:00",windowEnd:"18:00"};
  const state={...crm(),quotes:[q]};
  const p=previewWorkOrder(state,q.id,d);
  const saved=addWorkOrder(state,p);
  const envelope=workOrdersEnvelope(saved,[p.id],"boundary-v5",stamp);
  assert.equal(envelope.records[0].stopName,d.stopName);
  const fullPlan=readyPlan(envelope);
  const ready=dispatchEnvelope(fullPlan,[p.id],stamp);
  const imported=prepareDispatch(ready,base);
  assert.equal(imported.stops[1].name,d.stopName);assert.equal(imported.stops[1].serviceMinutes,720);
  assert.equal(imported.stops[1].id,"stop:"+q.id);
  // Same label, different case and order, exported from another valid CRM snapshot.
  const anotherQuote={...q,id:"q-other"};
  const anotherState={...state,quotes:[anotherQuote]};
  const p2=previewWorkOrder(anotherState,anotherQuote.id,{...d,stopName:d.stopName.toUpperCase()});
  const incoming=workOrdersEnvelope(addWorkOrder(anotherState,p2),[p2.id],"other-qa",stamp);
  const before=structuredClone(fullPlan);
  assert.throws(()=>previewWorkOrders(fullPlan,incoming));assert.deepEqual(fullPlan,before);
  for(const patch of [
    {stopName:"Demo parada "+"y".repeat(21)},
    {stopName:"Demo private address"},
    {serviceMinutes:721,windowEnd:"19:00"},
    {acceptedDate:"2100-01-04",dueDate:"2100-01-08"},
    {quoteId:"z".repeat(75),id:"work:"+"z".repeat(75),stopId:"stop:"+"z".repeat(75)}
  ])assert.throws(()=>previewWorkOrders(emptyWorkPlan(),{...envelope,records:[{...envelope.records[0],...patch}]}));
  for(const patch of [
    {stopName:"Demo parada "+"y".repeat(21)},
    {stopName:"Demo private address"},
    {serviceMinutes:721,windowEnd:"19:00"},
    {date:"2100-01-08"},{date:"1999-12-31"},
    {id:"dispatch:"+"z".repeat(75),workOrderId:"work:"+"z".repeat(75),stopId:"stop:"+"z".repeat(75)}
  ])assert.throws(()=>prepareDispatch({...ready,records:[{...ready.records[0],...patch}]},base));
  const conflicting={...ready.records[0],id:"dispatch:q-other",workOrderId:"work:q-other",stopId:"stop:q-other",stopName:d.stopName.toUpperCase()};
  assert.throws(()=>prepareDispatch({...ready,records:[...ready.records,conflicting]},base));
});
