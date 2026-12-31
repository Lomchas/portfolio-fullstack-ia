import { parseEnvelope } from '../ops-envelope.mjs';

const reasonByStatus = new Map([
  ['confirmed-auto','unique-exact'],
  ['confirmed-manual','manual-documented'],
  ['pending','no-exact-candidate'],
  ['ambiguous','ambiguous-exact'],
  ['occupied','candidate-occupied'],
  ['partial-review','same-ref-different-amount'],
]);
export const collectionStatuses = ['unreviewed', ...reasonByStatus.keys()];
const confirmed = new Set(['confirmed-auto','confirmed-manual']);
const exactKeys=(record,keys)=>Object.keys(record).sort().join(',')===keys;
const validId=value=>typeof value==='string' && /^[A-Za-z0-9:_.-]{1,124}$/.test(value);
const validMoney=n=>Number.isSafeInteger(n)&&n>0;
const safeSum=(a,b)=>{const sum=a+b;if(!Number.isSafeInteger(sum))throw Error('Importe agregado fuera de precisión segura.');return sum;};
const validDate=date=>{
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const ms=Date.parse(date+'T00:00:00.000Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===date;
};
function validateReceivable(r){
  if(!exactKeys(r,'amount,currency,date,id,quoteId,ref')||!validId(r.quoteId)||r.id!==`crm:${r.quoteId}`||r.ref!==`COBRO:${r.quoteId}`||!validDate(r.date)||!validMoney(r.amount))throw Error('Obligación comercial inválida.');
  // The V4 review has no currency field and is explicitly COP. Never infer conversion.
  if(r.currency!=='COP')throw Error('Moneda no admitida en contrato V4; no se convierten divisas.');
}
function validateReview(r){
  if(!exactKeys(r,'amount,id,reason,ref,status')||!validMoney(r.amount)||reasonByStatus.get(r.status)!==r.reason||!reasonByStatus.has(r.status))throw Error('Resultado de revisión inválido.');
}
/** Pure snapshot report. Does not reconcile, mutate CRM/Reconix, or certify actual payment. */
export function summarizeCollections(receivablesEnvelope, reviewEnvelope=null){
  const commercial=parseEnvelope(receivablesEnvelope,{kind:'receivables',source:'crm'});
  const review=reviewEnvelope===null?null:parseEnvelope(reviewEnvelope,{kind:'collection-review',source:'reconix'});
  const obligations=new Map();
  for(const r of commercial.records){validateReceivable(r);obligations.set(r.id,r);}
  const reviews=new Map();
  for(const r of review?.records??[]){
    validateReview(r);
    const expected=obligations.get(r.id);
    if(!expected||r.ref!==expected.ref||r.amount!==expected.amount)throw Error('Revisión sin obligación idéntica: '+r.id);
    reviews.set(r.id,r);
  }
  const byCurrency=new Map();
  for(const r of obligations.values()){
    const status=reviews.get(r.id)?.status??'unreviewed';
    if(!byCurrency.has(r.currency))byCurrency.set(r.currency,{currency:r.currency,count:0,commercialAmount:0,reviewedCount:0,confirmedReviewAmount:0,pendingReviewAmount:0,byStatus:Object.fromEntries(collectionStatuses.map(s=>[s,{count:0,amount:0}]))});
    const group=byCurrency.get(r.currency), item=group.byStatus[status];
    group.count++;group.commercialAmount=safeSum(group.commercialAmount,r.amount);
    item.count++;item.amount=safeSum(item.amount,r.amount);
    if(status!=='unreviewed')group.reviewedCount++;
    if(confirmed.has(status))group.confirmedReviewAmount=safeSum(group.confirmedReviewAmount,r.amount);
    else group.pendingReviewAmount=safeSum(group.pendingReviewAmount,r.amount);
  }
  return {schemaVersion:1,commercialSnapshotId:commercial.id,reviewSnapshotId:review?.id??null,groups:[...byCurrency.values()].sort((a,b)=>a.currency.localeCompare(b.currency))};
}
const safeCell=value=>{const string=String(value);return '"'+(typeof value==='string'&&/^\s*[-+@=]/.test(string)?"'":"")+string.replaceAll('"','""')+'"';};
// CSV deliberately excludes individual IDs, dates and references. Separate rows per currency/state.
export function collectionSummaryCSV(result){
  const rows=[['Moneda','Estado revisión','Obligaciones','Importe comercial COP (contrato V4)']];
  for(const g of result.groups){
    rows.push([g.currency,'TOTAL COMERCIAL (no es efectivo)',g.count,g.commercialAmount]);
    rows.push([g.currency,'TOTAL REVISIÓN CONFIRMADA (no es pago)',g.byStatus['confirmed-auto'].count+g.byStatus['confirmed-manual'].count,g.confirmedReviewAmount]);
    rows.push([g.currency,'TOTAL SIN REVISIÓN CONFIRMADA',g.count-g.byStatus['confirmed-auto'].count-g.byStatus['confirmed-manual'].count,g.pendingReviewAmount]);
    for(const s of collectionStatuses)rows.push([g.currency,s,g.byStatus[s].count,g.byStatus[s].amount]);
  }
  return '\uFEFF'+rows.map(row=>row.map(safeCell).join(';')).join('\r\n');
}
