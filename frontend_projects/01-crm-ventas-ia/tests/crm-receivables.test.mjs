import test from "node:test";
import assert from "node:assert/strict";
import {amountCOP,previewReceivable,addReceivable,validReceivables,receivablesEnvelope} from "../app/lib/receivables.ts";
import {seedQuotes} from "../app/lib/seed-misc.ts";
const q=seedQuotes.find(x=>x.id==="q-demo-cop");
const date="2027-01-01";
const state=()=>({quotes:[structuredClone(q)],leads:[{id:q.leadId,ownerId:"u",name:"private",email:"private@example.invalid"}],users:[{id:"u"}],receivables:[]});
test("approved demo quote requires explicit preview and confirmation",()=>{
 const s=state(),p=previewReceivable(s,q.id,date);
 assert.equal(p.amount,119000);assert.equal(p.status,"pending");assert.equal(s.receivables.length,0);
 const next={...s,receivables:addReceivable(s,p)};assert.equal(next.receivables.length,1);assert.equal(validReceivables(next),true);
 assert.throws(()=>addReceivable(next,p));assert.deepEqual(next.receivables,JSON.parse(JSON.stringify(next.receivables)));
 const out=receivablesEnvelope(next.receivables,"batch-1","2027-01-01T00:00:00Z");
 assert.deepEqual(out.records,[{id:"crm:q-demo-cop",quoteId:q.id,date,ref:"COBRO:q-demo-cop",amount:119000,currency:"COP"}]);
 assert(!JSON.stringify(out).includes("private"));
});
test("legacy currency, USD, nonapproved, fractional amount and invalid date reject",()=>{
 for(const patch of [{currency:undefined},{currency:"USD"},{status:"enviada"},{items:[{qty:1,price:1}],tax:19},{discount:101}]){
  const s=state();s.quotes[0]={...q,...patch};assert.throws(()=>previewReceivable(s,q.id,date));
 }
 assert.throws(()=>previewReceivable(state(),q.id,"2027-02-30"));
 assert.equal(amountCOP({...q,items:[{qty:1,price:200}],tax:0,discount:12.5}),175);
 assert.throws(()=>amountCOP({...q,items:[{qty:1,price:100}],tax:0,discount:12.5}));
});
test("stale preview rejects quote modifications or owner changes; malformed stored claims reject",()=>{
 const s=state(),p=previewReceivable(s,q.id,date);
 s.quotes[0].items[0].price+=100;assert.throws(()=>addReceivable(s,p));
 const next=state();next.receivables=addReceivable(next,previewReceivable(next,q.id,date));
 assert.equal(validReceivables({...next,receivables:undefined}),true);
 assert.equal(validReceivables({...next,receivables:[{...next.receivables[0],status:"paid"}]}),false);
 assert.equal(validReceivables({...next,receivables:[{...next.receivables[0],amount:1}]}),false);
 assert.equal(validReceivables({...next,receivables:[next.receivables[0],next.receivables[0]]}),false);
 const other=state(),preview=previewReceivable(other,q.id,date);other.users.push({id:"v"});other.leads[0].ownerId="v";assert.throws(()=>addReceivable(other,preview));
});

test("Reconix amount and reference limits are enforced at creation and export without truncation",()=>{
 const s=state();s.quotes[0]={...q,id:"x".repeat(74),items:[{id:"i",description:"X",qty:1,price:100000000000}],tax:0};
 const bound=previewReceivable(s,s.quotes[0].id,date);assert.equal(bound.amount,100000000000);assert.equal(bound.ref.length,80);
 assert.equal(receivablesEnvelope([bound],"batch","2027-01-01T00:00:00Z").records[0].ref,bound.ref);
 s.quotes[0].items[0].price++;assert.throws(()=>previewReceivable(s,s.quotes[0].id,date),/100.000.000.000/);
 assert.throws(()=>receivablesEnvelope([{...bound,amount:100000000001}],"batch","2027-01-01"),/100.000.000.000/);
 s.quotes[0].id="x".repeat(75);assert.throws(()=>previewReceivable(s,s.quotes[0].id,date),/74/);
 assert.throws(()=>receivablesEnvelope([{...bound,quoteId:"x".repeat(75),id:"crm:"+"x".repeat(75),ref:"COBRO:"+"x".repeat(75)}],"batch","2027-01-01"),/74/);
});
test("normalized duplicate references and over-limit batch stop creation and export",()=>{
 const s=state();s.quotes=[{...q,id:"q-a"},{...q,id:"q.a"}];const p=previewReceivable(s,"q-a",date),other=previewReceivable(s,"q.a",date);
 s.receivables=[p];assert.throws(()=>previewReceivable(s,"q.a",date),/duplicada/);
 const pair=[p,other],before=structuredClone(pair);
 assert.throws(()=>receivablesEnvelope(pair,"batch","2027-01-01"),/duplicada/);assert.deepEqual(pair,before);
 s.receivables=Array.from({length:1000},(_,i)=>({...p,quoteId:"old"+i,id:"crm:old"+i,ref:"COBRO:old"+i}));
 assert.throws(()=>previewReceivable(s,"q.a",date),/1000/);
 assert.equal(receivablesEnvelope(s.receivables,"batch","2027-01-01").records.length,1000);
 assert.throws(()=>receivablesEnvelope([...s.receivables,p],"batch","2027-01-01"),/1000/);
});
test("existing legacy out-of-limit record remains a valid backup but cannot be exported",()=>{
 const s=state();s.quotes[0]={...q,id:"z".repeat(75),items:[{id:"i",description:"Old",qty:1,price:100000000001}],tax:0};
 const quote=s.quotes[0],r={id:"crm:"+quote.id,quoteId:quote.id,leadId:quote.leadId,ownerId:"u",date,ref:"COBRO:"+quote.id,amount:100000000001,currency:"COP",status:"pending",
 fingerprint:JSON.stringify([quote.id,quote.leadId,quote.currency,quote.status,quote.discount,quote.tax,quote.items.map(i=>[i.id,i.description,i.qty,i.price]),"u"])};
 s.receivables=[r];const before=structuredClone(s);assert.equal(validReceivables(s),true);
 assert.throws(()=>receivablesEnvelope(s.receivables,"batch","2027-01-01"));assert.deepEqual(s,before);
});
