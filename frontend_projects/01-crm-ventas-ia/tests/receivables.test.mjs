import test from "node:test";
import assert from "node:assert/strict";
import {createEnvelope,parseEnvelope} from "../public/lab/ops-envelope.mjs";
import {prepareReceivables,readReceivables,reviewReceivables,collectionReviewEnvelope} from "../public/lab/reconix/receivables.mjs";
const date="2026-12-30", createdAt=date+"T00:00:00Z";
const obligation=(id,ref,amount)=>({id:"receivable:"+id,quoteId:"quote:"+id,date,ref,amount,currency:"COP"});
const bank=(id,ref,amount,at=date)=>({id,date:at,ref,amount});
const envelope=records=>createEnvelope({kind:"receivables",source:"crm",id:"crm-export:1",createdAt,records});
const obligations=[obligation("1","R-1",100),obligation("2","R-2",200),obligation("3","R-3",300),obligation("4","R-4",400)];
const current={bank:[bank("B1","r1",100),bank("B2","R-2",200),bank("B3","R2",200),bank("B4","R3",150),bank("B5","R4",400,"2026-11-30")],
 ledger:[{id:"old",date,ref:"OLD",amount:900}],days:2};
test("CRM preview replaces only proposed ledger and leaves current extract unchanged",()=>{
 const original=structuredClone(current), input=envelope(obligations);
 const candidate=prepareReceivables(input,current);
 assert.deepEqual(current,original);
 assert.deepEqual(candidate.batch.bank,current.bank);
 assert.equal(candidate.result.totals.ledger,1000);
 assert.equal(candidate.batch.ledger[0].id,"receivable:1");
 assert.equal(candidate.result.matched,1);
 assert.equal(candidate.result.totals.pendingLedger,900);
});
test("obligation review distinguishes confirmed, ambiguous, partial and pending; evidence minimal",()=>{
 const input=envelope(obligations), {batch}=prepareReceivables(input,current);
 const initial=reviewReceivables(input,batch).records;
 assert.deepEqual(initial.map(r=>r.status),["confirmed-auto","ambiguous","partial-review","pending"]);
 const decisions=[{bank:"B2",ledger:"receivable:2",reason:"Synthetic PII reason example"}];
 const evidence=collectionReviewEnvelope(input,batch,decisions,{id:"review-1",createdAt});
 assert.equal(evidence.source,"reconix");
 assert.deepEqual(evidence.records.map(r=>r.status),["confirmed-auto","confirmed-manual","partial-review","pending"]);
 assert.deepEqual(Object.keys(evidence.records[0]).sort(),["amount","id","reason","ref","status"]);
 assert.equal(evidence.records[1].reason,"manual-documented");
 assert.ok(!JSON.stringify(evidence).includes("Synthetic PII"));
 assert.deepEqual(parseEnvelope(evidence,{kind:"collection-review",source:"reconix"}),evidence);
 assert.throws(()=>reviewReceivables(input,batch,[...decisions,{bank:"B3",ledger:"receivable:2",reason:"Otro documento"}]),/utilizado/);
 assert.throws(()=>reviewReceivables(input,batch,[{bank:"B4",ledger:"receivable:3",reason:"Parcial de prueba"}]),/elegible/);
});
test("invalid amount, currency, dates, field shape and contradictory references/quotes reject atomically",()=>{
 const original=structuredClone(current);
 for(const r of [
  {...obligations[0],amount:0},{...obligations[0],amount:-1},{...obligations[0],amount:2.5},
  {...obligations[0],amount:1e12},{...obligations[0],currency:"USD"},{...obligations[0],date:"2026-02-30"},
  {...obligations[0],name:"private"},{...obligations[0],ref:"private name"},
  {...obligations[0],quoteId:"not ASCII ñ"}]) {
  assert.throws(()=>prepareReceivables(envelope([r]),current));
  assert.deepEqual(current,original);
 }
 assert.throws(()=>readReceivables(envelope([obligations[0],obligation("different","r1",500)])),/referencia/);
 assert.throws(()=>readReceivables(envelope([obligations[0],{...obligations[1],quoteId:obligations[0].quoteId}])),/cotización/);
 assert.throws(()=>readReceivables(envelope([])));
 assert.equal(readReceivables(envelope([obligations[0],obligations[0]])).ledger.length,1);
});
test("review cannot export when ledger is replaced or amounts changed",()=>{
 const input=envelope(obligations), {batch}=prepareReceivables(input,current);
 assert.throws(()=>reviewReceivables(input,{...batch,ledger:[...batch.ledger.slice(1)]}),/corresponde/);
 assert.throws(()=>reviewReceivables(input,{...batch,ledger:batch.ledger.map((r,i)=>({...r,amount:i===0?999:r.amount}))}),/corresponde/);
});
