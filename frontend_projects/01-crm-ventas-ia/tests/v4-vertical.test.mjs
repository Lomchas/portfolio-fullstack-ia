import test from "node:test";
import assert from "node:assert/strict";
import {seedQuotes} from "../app/lib/seed-misc.ts";
import {amountCOP,previewReceivable,addReceivable,validReceivables,receivablesEnvelope} from "../app/lib/receivables.ts";
import {parseEnvelope} from "../public/lab/ops-envelope.mjs";
import {prepareReceivables,reviewReceivables,collectionReviewEnvelope} from "../public/lab/reconix/receivables.mjs";
import {summarizeCollections,collectionSummaryCSV} from "../public/lab/caja/summary.mjs";

const day="2026-12-30", stamp=day+"T12:00:00Z";
const seed=seedQuotes.find(q=>q.id==="q-demo-cop");
const quotes=[structuredClone(seed),...["ambiguous","partial","pending"].map((suffix,i)=>({
  ...structuredClone(seed),id:"q-qa-"+suffix,number:"DEMO-"+suffix,notes:"Nota privada ficticia",
  items:[{...seed.items[0],id:"item-"+suffix,description:"Detalle privado ficticio",qty:i+2}]
}))];
const finance=()=>({quotes:structuredClone(quotes),leads:[{id:seed.leadId,ownerId:"actor-qa",name:"Contacto privado ficticio",email:"private@example.invalid"}],users:[{id:"actor-qa",name:"Responsable privado ficticio"}],receivables:[]});
const exportAll=()=>{
  let snapshot=finance();
  for(const q of snapshot.quotes){
    const previous=structuredClone(snapshot),preview=previewReceivable(snapshot,q.id,day);
    assert.deepEqual(snapshot,previous);
    const proposed=addReceivable(snapshot,preview);
    assert.deepEqual(snapshot,previous);
    snapshot={...snapshot,receivables:proposed};
    assert.equal(previous.receivables.length+1,snapshot.receivables.length);
  }
  return {snapshot,envelope:receivablesEnvelope(snapshot.receivables,"crm-v4-qa",stamp)};
};
const bank=(id,ref,amount,date=day)=>({id,ref,amount,date});
const currentFor=(rows)=>({days:2,ledger:[bank("OLD-1","OLD:1",1000)],bank:[
  bank("B-EXACT",rows[0].ref,rows[0].amount),
  bank("B-AMB-1",rows[1].ref,rows[1].amount),
  bank("B-AMB-2",rows[1].ref,rows[1].amount),
  bank("B-PARTIAL",rows[2].ref,100000),
  bank("B-LATE",rows[3].ref,rows[3].amount,"2026-12-15"),
]});

test("V4 synthetic quote approvals -> ID-only commercial obligations -> documented Reconix review -> COP Caja conservation",()=>{
  const {snapshot,envelope}=exportAll(), before=structuredClone(snapshot);
  const commercial=parseEnvelope(envelope,{kind:"receivables",source:"crm"});
  assert.equal(validReceivables(snapshot),true);
  assert.deepEqual(commercial.records.map(r=>r.amount),[119000,238000,357000,476000]);
  for(const [i,r] of commercial.records.entries()){
    assert.equal(r.amount,amountCOP(snapshot.quotes[i]));
    assert.deepEqual(Object.keys(r).sort(),["amount","currency","date","id","quoteId","ref"]);
    assert.equal(r.id,"crm:"+r.quoteId);assert.equal(r.ref,"COBRO:"+r.quoteId);assert.equal(r.currency,"COP");
  }
  const exported=JSON.stringify(commercial);
  for(const fragment of ["private@example.invalid","privado ficticio","actor-qa","leadId","ownerId","notes","fingerprint","description"])assert.equal(exported.includes(fragment),false);
  assert.deepEqual(snapshot,before);
  const current=currentFor(commercial.records),original=structuredClone(current);
  const preview=prepareReceivables(exported,current);
  assert.deepEqual(current,original);
  assert.deepEqual(preview.batch.bank,original.bank);
  assert.equal(preview.batch.ledger.length,4);
  assert.equal(preview.result.totals.ledger,1190000);
  assert.deepEqual(reviewReceivables(commercial,preview.batch).records.map(r=>r.status),["confirmed-auto","ambiguous","partial-review","pending"]);
  assert.equal(preview.result.counts.automatic,1);
  const manual={bank:"B-AMB-1",ledger:commercial.records[1].id,reason:"Soporte ficticio control QA"};
  const stateBefore=structuredClone(preview.batch);
  // Manual judgment is permitted only for eligible ambiguous rows and with a reason.
  assert.throws(()=>reviewReceivables(commercial,preview.batch,[{...manual,reason:"  "}]));
  assert.throws(()=>reviewReceivables(commercial,preview.batch,[{...manual,bank:"B-EXACT",ledger:commercial.records[0].id}]));
  assert.throws(()=>reviewReceivables(commercial,preview.batch,[{...manual,bank:"B-PARTIAL",ledger:commercial.records[2].id}]));
  const checked=reviewReceivables(commercial,preview.batch,[manual]);
  assert.deepEqual(checked.records.map(r=>r.status),["confirmed-auto","confirmed-manual","partial-review","pending"]);
  assert.equal(checked.result.rows.find(r=>r.bank==="B-AMB-2").status,"Asiento ocupado");
  assert.equal(checked.result.counts.occupied,1);
  assert.throws(()=>reviewReceivables(commercial,preview.batch,[manual,{...manual,bank:"B-AMB-2"}]));
  assert.deepEqual(preview.batch,stateBefore);
  assert.equal(checked.result.totals.matched,357000);
  assert.equal(checked.result.totals.pendingLedger,833000);
  assert.equal(checked.result.totals.ledger,checked.result.totals.matched+checked.result.totals.pendingLedger);
  assert.equal(checked.result.totals.bank,checked.result.totals.matched+checked.result.totals.pendingBank);
  const evidence=collectionReviewEnvelope(commercial,preview.batch,[manual],{id:"review-v4-qa",createdAt:stamp});
  for(const row of evidence.records)assert.deepEqual(Object.keys(row).sort(),["amount","id","reason","ref","status"]);
  assert.equal(evidence.records[1].reason,"manual-documented");
  const serialized=JSON.stringify(evidence);
  assert.equal(serialized.includes(manual.reason),false);assert.equal(serialized.includes(manual.bank),false);
  const summary=summarizeCollections(commercial,evidence),group=summary.groups[0];
  assert.equal(summary.groups.length,1);assert.equal(group.currency,"COP");assert.equal(group.count,4);
  assert.equal(group.commercialAmount,1190000);assert.equal(group.confirmedReviewAmount,357000);assert.equal(group.pendingReviewAmount,833000);
  assert.equal(group.commercialAmount,group.confirmedReviewAmount+group.pendingReviewAmount);
  assert.equal(Object.values(group.byStatus).reduce((sum,x)=>sum+x.amount,0),group.commercialAmount);
  assert.equal(group.byStatus["occupied"].amount,0); // occupied is the duplicate bank row, not another receivable
  const csv=collectionSummaryCSV(summary);
  assert.ok(csv.includes("no es pago"));
  for(const fragment of ["COBRO:","crm:q-","B-AMB","Soporte ficticio"])assert.equal(csv.includes(fragment),false);
});

test("V4 conflicting packets, currency mix, stale preview and replay fail atomically",()=>{
  const s=finance(), first=previewReceivable(s,seed.id,day);
  const changed=structuredClone(s);changed.quotes[0].items[0].price+=100;
  const changedBefore=structuredClone(changed);
  assert.throws(()=>addReceivable(changed,first));assert.deepEqual(changed,changedBefore);
  const next={...s,receivables:addReceivable(s,first)},nextBefore=structuredClone(next);
  assert.throws(()=>addReceivable(next,first));assert.deepEqual(next,nextBefore);
  const usd={...s,quotes:[{...structuredClone(seed),currency:"USD"}]};
  assert.throws(()=>previewReceivable(usd,seed.id,day));
  const {envelope}=exportAll(),commercial=parseEnvelope(envelope),current=currentFor(commercial.records);
  const preview=prepareReceivables(commercial,current);
  const evidence=collectionReviewEnvelope(commercial,preview.batch,[],{id:"review-v4-qa",createdAt:stamp});
  const before=structuredClone([commercial,current,preview.batch,evidence]);
  const firstRecord=commercial.records[0],firstReview=evidence.records[0];
  const duplicateRef={...firstRecord,id:"crm:other",quoteId:"other"};
  assert.throws(()=>prepareReceivables({...commercial,records:[...commercial.records,duplicateRef]},current));
  const exactReplay={...commercial,records:[...commercial.records,firstRecord]};
  const exactEvidence={...evidence,records:[...evidence.records,firstReview]};
  assert.equal(prepareReceivables(exactReplay,current).batch.ledger.length,4);
  assert.deepEqual(summarizeCollections(exactReplay,exactEvidence),summarizeCollections(commercial,evidence));
  for(const malformed of [
    {...commercial,records:[...commercial.records,{...firstRecord,amount:firstRecord.amount+1}]},
    {...commercial,records:[{...firstRecord,currency:"USD"},...commercial.records.slice(1)]},
    {...commercial,records:[{...firstRecord,contact:"private"},...commercial.records.slice(1)]},
  ]){
    assert.throws(()=>prepareReceivables(malformed,current));
    assert.throws(()=>summarizeCollections(malformed,evidence));
  }
  for(const malformed of [
    {...evidence,records:[...evidence.records,{...firstReview,amount:firstReview.amount+1}]},
    {...evidence,records:[{...firstReview,amount:firstReview.amount+1},...evidence.records.slice(1)]},
    {...evidence,records:[{...firstReview,status:"paid"},...evidence.records.slice(1)]},
  ])assert.throws(()=>summarizeCollections(commercial,malformed));
  assert.deepEqual([commercial,current,preview.batch,evidence],before);
});

test("V4 CRM rejects out-of-contract amounts, references, collisions and counts before cross-module export",()=>{
  const {snapshot}=exportAll(),r=snapshot.receivables[0];
  const before=structuredClone(snapshot.receivables);
  const long="x".repeat(75);
  const pair=(id)=>({...r,id:"crm:"+id,quoteId:id,ref:"COBRO:"+id});
  for(const invalid of [
    [{...r,amount:100000000001}],
    [pair(long)],
    [pair("q-a"),pair("q.a")],
    Array.from({length:1001},(_,i)=>pair("qa-"+i))
  ])assert.throws(()=>receivablesEnvelope(invalid,"too-large-v4",stamp));
  assert.deepEqual(snapshot.receivables,before);
  const edgeQuote={...structuredClone(seed),id:"x".repeat(74),discount:0,tax:0,items:[{...seed.items[0],qty:1,price:100000000000}]};
  const edgeState={...finance(),quotes:[edgeQuote]};
  const edgePreview=previewReceivable(edgeState,edgeQuote.id,day);
  assert.equal(edgePreview.amount,100000000000);
  const edge=[...addReceivable(edgeState,edgePreview),
    ...Array.from({length:999},(_,i)=>pair("qa-"+i))];
  const valid=receivablesEnvelope(edge,"boundary-v4",stamp);
  const imported=prepareReceivables(valid,{bank:[],ledger:[],days:2});
  assert.equal(imported.batch.ledger.length,1000);
  assert.equal(imported.batch.ledger[0].ref.length,80);
  assert.equal(imported.result.totals.ledger,100000000000+999*r.amount);
  assert.equal(summarizeCollections(valid).groups[0].commercialAmount,imported.result.totals.ledger);
});
