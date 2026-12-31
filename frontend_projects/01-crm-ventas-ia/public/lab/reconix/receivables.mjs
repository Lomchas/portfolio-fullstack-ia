import {parseEnvelope,createEnvelope} from "../ops-envelope.mjs";
import {reconcile} from "./engine.mjs";

const ID=/^[A-Za-z0-9:_.-]{1,128}$/;
const REF=/^[A-Za-z0-9:_.-]{1,80}$/;
const NORMALIZE=ref=>ref.toUpperCase().replace(/[\s.-]+/g,"");
function check(ok,message){if(!ok) throw new RangeError(message);}
function match(pattern,value){return typeof value==="string" && pattern.test(value) && pattern.exec(value)[0]===value;}
const rowFields=["amount","currency","date","id","quoteId","ref"];
export const REVIEW_STATUS=Object.freeze({
  "confirmed-auto":"Cruce exacto automático", "confirmed-manual":"Cruce exacto revisado",
  pending:"Pendiente sin cruce", ambiguous:"Coincidencia ambigua", occupied:"Candidato ocupado",
  "partial-review":"Revisar importe distinto / posible parcial"
});

export function readReceivables(value) {
  const envelope=parseEnvelope(value,{kind:"receivables",source:"crm"});
  check(envelope.records.length>0 && envelope.records.length<=1000,"CRM: se requieren 1 a 1000 obligaciones");
  const refs=new Set(), quotes=new Set();
  const ledger=envelope.records.map((r,i)=>{
    const prefix="CRM #"+(i+1)+": ";
    check(Object.keys(r).sort().join(",")===rowFields.join(","),prefix+"campos inválidos");
    check(match(ID,r.id) && match(ID,r.quoteId) && r.quoteId.length<=74 && r.id==="crm:"+r.quoteId && r.ref==="COBRO:"+r.quoteId,prefix+"ID o referencia no corresponde a la cotización CRM");
    check(match(REF,r.ref) && NORMALIZE(r.ref),prefix+"referencia interna inválida");
    check(!refs.has(NORMALIZE(r.ref)),prefix+"referencia normalizada repetida o contradictoria");
    check(!quotes.has(r.quoteId),prefix+"cotización repetida");
    check(r.currency==="COP" && Number.isSafeInteger(r.amount) && r.amount>0 && r.amount<=1e11,prefix+"importe debe ser entero COP positivo");
    refs.add(NORMALIZE(r.ref)); quotes.add(r.quoteId);
    return {id:r.id,date:r.date,ref:r.ref,amount:r.amount};
  });
  // Same validation engine as CSV/API: real ISO calendar dates, amounts and IDs.
  reconcile({bank:[],ledger,days:0});
  return {envelope,ledger};
}

export function prepareReceivables(value,currentBatch) {
  const {envelope,ledger}=readReceivables(value);
  const batch={bank:currentBatch.bank,ledger,days:currentBatch.days};
  const result=reconcile({...batch,decisions:[]});
  return {envelope,batch,result};
}
function sameLedger(actual,expected) {
  return actual.length===expected.length && expected.every((x,i)=>
    ["id","date","ref","amount"].every(k=>actual[i]?.[k]===x[k]));
}
export function reviewReceivables(value,batch,decisions=[]) {
  const {envelope,ledger}=readReceivables(value);
  check(Array.isArray(batch.ledger) && sameLedger(batch.ledger,ledger),"Libro actual no corresponde a las obligaciones CRM");
  const result=reconcile({...batch,decisions});
  const byLedger=new Map(result.rows.filter(r=>r.ledger!==null).map(r=>[r.ledger,r]));
  const byBank=new Map(result.rows.map(r=>[r.bank,r]));
  const bankByRef=new Map();
  for(const row of batch.bank){
    const key=NORMALIZE(row.ref);
    if(!bankByRef.has(key)) bankByRef.set(key,[]);
    bankByRef.get(key).push(row);
  }
  const records=envelope.records.map(r=>{
    const matched=byLedger.get(r.id);
    let status,reason;
    if(matched?.status==="Conciliado"){status="confirmed-auto";reason="unique-exact";}
    else if(matched?.status==="Verificado"){status="confirmed-manual";reason="manual-documented";}
    else {
      const near=(bankByRef.get(NORMALIZE(r.ref))||[]).filter(b=>Math.abs(Date.parse(b.date)-Date.parse(r.date))<=(batch.days??2)*86400000);
      const exact=near.filter(b=>b.amount===r.amount);
      if(exact.length){
        if(exact.every(b=>byBank.get(b.id)?.ledger)){status="occupied";reason="candidate-occupied";}
        else {status="ambiguous";reason="ambiguous-exact";}
      }else if(near.some(b=>b.amount>0 && b.amount!==r.amount)){
        status="partial-review";reason="same-ref-different-amount";
      }else {status="pending";reason="no-exact-candidate";}
    }
    return {id:r.id,ref:r.ref,amount:r.amount,status,reason};
  });
  return {records,result};
}
export function collectionReviewEnvelope(value,batch,decisions,{id,createdAt}) {
  const {records}=reviewReceivables(value,batch,decisions);
  return createEnvelope({kind:"collection-review",source:"reconix",id,createdAt,records});
}
