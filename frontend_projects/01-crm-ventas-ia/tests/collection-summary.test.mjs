import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnvelope } from '../public/lab/ops-envelope.mjs';
import { summarizeCollections, collectionSummaryCSV } from '../public/lab/caja/summary.mjs';
import { mkdtempSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const wrap=(kind,source,records)=>createEnvelope({kind,source,id:'snapshot',createdAt:'2026-12-30T10:00:00Z',records});
const rx=(quoteId,amount,currency='COP')=>({id:`crm:${quoteId}`,quoteId,date:'2026-12-30',ref:`COBRO:${quoteId}`,amount,currency});
const rr=(r,status,reason)=>({id:r.id,ref:r.ref,amount:r.amount,status,reason});
const cash=records=>wrap('receivables','crm',records),review=records=>wrap('collection-review','reconix',records);
test('commercial amount partitions exact reviewed statuses and unreviewed without counting duplicates',()=>{
 const a=rx('A',100),b=rx('B',200),c=rx('C',300),d=rx('D',400),e=rx('E',500),f=rx('F',600),g=rx('G',700);
 const r=rr(a,'confirmed-auto','unique-exact'), reviews=[r,r,rr(b,'confirmed-manual','manual-documented'),rr(c,'pending','no-exact-candidate'),rr(d,'ambiguous','ambiguous-exact'),rr(e,'occupied','candidate-occupied'),rr(f,'partial-review','same-ref-different-amount')];
 const input=cash([a,b,c,d,e,f,g,a]), analysis=review(reviews), saved=JSON.stringify([input,analysis]);
 const result=summarizeCollections(input,analysis), group=result.groups[0];
 assert.equal(group.count,7);assert.equal(group.commercialAmount,2800);assert.equal(group.confirmedReviewAmount,300);assert.equal(group.pendingReviewAmount,2500);assert.equal(group.reviewedCount,6);assert.equal(group.byStatus.unreviewed.amount,700);
 assert.equal(group.commercialAmount,group.confirmedReviewAmount+group.pendingReviewAmount);assert.equal(JSON.stringify([input,analysis]),saved);
 const csv=collectionSummaryCSV(result);assert.match(csv,/TOTAL REVISIÓN CONFIRMADA \(no es pago\)/);assert.ok(!csv.includes('COBRO:'));assert.ok(!csv.includes('crm:A'));
});
test('reject unknown id, differing amount/ref, invalid status/reason and currency',()=>{
 const a=rx('A',100),b=rx('B',200),input=cash([a]);const good=rr(a,'confirmed-auto','unique-exact');
 for(const bad of [rr(b,'confirmed-auto','unique-exact'),{...good,amount:101},{...good,ref:'COBRO:B'},{...good,status:'paid'},{...good,reason:'other'}])assert.throws(()=>summarizeCollections(input,review([bad])));
 assert.throws(()=>summarizeCollections(cash([rx('A',100,'USD')])));
 assert.throws(()=>summarizeCollections(cash([a,{...b,date:'2026-02-30'}])));
 assert.throws(()=>summarizeCollections(cash([rx('A',Number.MAX_SAFE_INTEGER),rx('B',1)])));
 assert.throws(()=>summarizeCollections(input,review([good,{...good,status:'pending',reason:'no-exact-candidate'}])));
 assert.equal(summarizeCollections(input).groups[0].pendingReviewAmount,100);
});
test('CLI accepts exact package fixtures, rejects invalid review and emits no partial CSV',()=>{
 const dir=mkdtempSync(join(tmpdir(),'collection-summary-'));
 try{const a=rx('A',100),src=join(dir,'commercial.json'),rev=join(dir,'review.json');writeFileSync(src,JSON.stringify(cash([a])));writeFileSync(rev,JSON.stringify(review([rr(a,'confirmed-auto','unique-exact')])));
 const script=fileURLToPath(new URL('../scripts/collection-summary.mjs',import.meta.url));const execute=()=>spawnSync(process.execPath,[script,src,rev],{encoding:'utf8'});
 const ok=execute();assert.equal(ok.status,0,ok.stderr);assert.match(ok.stdout,/"confirmed-auto";"1";"100"/);
 writeFileSync(rev,JSON.stringify(review([{...rr(a,'confirmed-auto','unique-exact'),amount:999}])));const bad=execute();assert.equal(bad.status,1);assert.equal(bad.stdout,'');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
