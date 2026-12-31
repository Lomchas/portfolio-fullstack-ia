import test from "node:test";
import assert from "node:assert/strict";
import {previewWorkOrder,addWorkOrder,validWorkOrders,workOrdersEnvelope} from "../app/lib/work-orders.ts";
const q={id:"q-1",leadId:"l-1",status:"aprobada",items:[{description:"private",price:100}],currency:"USD"};
const d={acceptedDate:"2027-01-01",dueDate:"2027-01-02",stopName:"Demo parada 1",lat:6.24,lon:-75.57,units:8,windowStart:"09:00",windowEnd:"12:00",serviceMinutes:30};
const state=()=>({quotes:[structuredClone(q)],leads:[{id:"l-1",name:"Private name",phone:"123",email:"p@example.invalid"}],workOrders:[],receivables:[]});
test("approved quote previews only, explicit confirmation independent of payment",()=>{
 const s=state(),p=previewWorkOrder(s,q.id,d);assert.equal(s.workOrders.length,0);
 const next={...s,workOrders:addWorkOrder(s,p)};assert.equal(next.workOrders.length,1);assert.equal(next.receivables.length,0);
 assert.equal(validWorkOrders(next),true);assert.equal(validWorkOrders({...next,workOrders:undefined}),true);
 assert.equal(next.workOrders[0].quoteFingerprint,undefined);
 assert.throws(()=>addWorkOrder(next,p),/ya tiene/);
 const out=workOrdersEnvelope(next.workOrders,[p.id],"batch","2027-01-01T00:00:00Z");
 assert.deepEqual(out.records,[{id:"work:q-1",quoteId:"q-1",...d,stopId:"stop:q-1"}]);
 assert(!JSON.stringify(out).includes("Private"));assert(!JSON.stringify(out).includes("price"));
});
test("input constraints reject wrong dates, windows, units, coordinates and non-demo label",()=>{
 const s=state();
 for(const patch of [{acceptedDate:"2027-02-30"},{dueDate:"2026-01-01"},{stopName:"Customer 123"},{lat:91},{lon:181},{units:0},{units:1000001},{units:1.5},{windowEnd:"09:00"},{windowStart:"24:00"},{serviceMinutes:181},{serviceMinutes:721}]){
  assert.throws(()=>previewWorkOrder(s,q.id,{...d,...patch}));
 }
 assert.throws(()=>previewWorkOrder({...s,quotes:[{...q,status:"enviada"}]},q.id,d));
 const long="a".repeat(75);assert.throws(()=>previewWorkOrder({...s,quotes:[{...q,id:long}]},long,d));
 assert.equal(previewWorkOrder(s,q.id,{...d,units:1000000,windowStart:"06:00",windowEnd:"18:00",serviceMinutes:720}).serviceMinutes,720);
});
test("stale quote, malformed backups, and selection manifests fail without mutation",()=>{
 const s=state(),p=previewWorkOrder(s,q.id,d);s.quotes[0].items[0].price++;assert.throws(()=>addWorkOrder(s,p),/cambió/);
 const clean=state();clean.workOrders=addWorkOrder(clean,previewWorkOrder(clean,q.id,d));
 const w=clean.workOrders[0], before=structuredClone(clean);
 assert.equal(validWorkOrders({...clean,workOrders:[{...w,leadId:"missing"}]}),false);
 assert.equal(validWorkOrders({...clean,workOrders:[{...w,price:100}]}),false);
 assert.equal(validWorkOrders({...clean,workOrders:[w,w]}),false);
 const extra={...w,id:"work:q-2",quoteId:"q-2",stopId:"stop:q-2",dueDate:"2027-01-03"};
 assert.throws(()=>workOrdersEnvelope([w,extra],[w.id,extra.id],"batch","2027-01-01"),/misma fecha/);
 assert.throws(()=>workOrdersEnvelope([w,{...extra,dueDate:w.dueDate}],[w.id,extra.id],"batch","2027-01-01"),/repetida/);
 assert.throws(()=>previewWorkOrder({...clean,quotes:[q,{...q,id:"q-2"}]},"q-2",d),/distinta/);
 for(const ids of [[],[w.id,w.id],["unknown"],Array.from({length:10},(_,i)=>"work:"+i)])assert.throws(()=>workOrdersEnvelope([w],ids,"batch","2027-01-01"));
 assert.deepEqual(clean,before);
});
