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
