import type { Quote, Lead, User } from "./types";
export type Receivable = {id:string;quoteId:string;leadId:string;ownerId:string;date:string;ref:string;amount:number;currency:"COP";status:"pending";fingerprint:string};
export type FinanceState={quotes:Quote[];leads:Lead[];users:User[];receivables:Receivable[]};
const idOk=(x:unknown)=>typeof x==="string"&&/^[A-Za-z0-9:_\-.]{1,100}$/.test(x);
const dateOk=(x:unknown):x is string=>{
 if(typeof x!=="string"||!/^\d{4}-\d\d-\d\d$/.test(x))return false;
 const d=new Date(x+"T00:00:00Z");return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===x;
};
const bp=(x:number)=>{const n=Math.round(x*100);if(!Number.isSafeInteger(n)||n<0||n>10000||n/100!==x)throw Error("Descuento e impuesto deben estar entre 0 y 100 con máximo dos decimales.");return BigInt(n);};
function amountLegacy(q:Quote):number {
 if(q.currency!=="COP")throw Error("La cotización debe declarar COP expresamente; no se convierte moneda.");
 if(!q.items.length)throw Error("Agrega al menos un ítem.");
 let subtotal=BigInt(0);
 for(const i of q.items){
  if(!Number.isSafeInteger(i.qty)||i.qty<=0||!Number.isSafeInteger(i.price)||i.price<0)throw Error("Para cobros COP, cantidades y precios deben ser enteros no negativos (cantidad positiva).");
  subtotal+=BigInt(i.qty)*BigInt(i.price);
 }
 const numerator=subtotal*(BigInt(10000)-bp(q.discount))*(BigInt(10000)+bp(q.tax)),denom=BigInt(100000000);
 if(numerator%denom!==BigInt(0))throw Error("El total contiene fracciones de peso. Ajusta los ítems o porcentajes sin redondear.");
 const total=numerator/denom;
 if(total<=BigInt(0)||total>BigInt(Number.MAX_SAFE_INTEGER))throw Error("Importe COP inválido.");
 return Number(total);
}
function buildReceivable(s:FinanceState,quoteId:string,date:string):Receivable{
 const q=s.quotes.find(x=>x.id===quoteId);
 if(!q||!idOk(q.id)||q.status!=="aprobada")throw Error("Selecciona una cotización aprobada y guardada.");
 if(s.receivables.some(x=>x.quoteId===q.id))throw Error("La cotización ya tiene una obligación.");
 if(!dateOk(date))throw Error("Fecha de cobro inválida.");
 const lead=s.leads.find(x=>x.id===q.leadId);
 if(!lead||!s.users.some(u=>u.id===lead.ownerId))throw Error("Lead o responsable inválido.");
 const amount=amountLegacy(q);
 const fingerprint=JSON.stringify([q.id,q.leadId,q.currency,q.status,q.discount,q.tax,q.items.map(i=>[i.id,i.description,i.qty,i.price]),lead.ownerId]);
 return {id:"crm:"+q.id,quoteId:q.id,leadId:lead.id,ownerId:lead.ownerId,date,ref:"COBRO:"+q.id,amount,currency:"COP",status:"pending",fingerprint};
}
const MAX_AMOUNT=100_000_000_000;
const MAX_RECORDS=1000;
const normalizeRef=(ref:string)=>ref.toUpperCase().replace(/[\s.-]+/g,"");
export function amountCOP(q:Quote):number {
 const amount=amountLegacy(q);
 if(amount>MAX_AMOUNT)throw Error("Reconix admite máximo 100.000.000.000 COP por obligación.");
 return amount;
}
function compatible(r:Receivable):void {
 if(!idOk(r.quoteId)||r.quoteId.length>74||r.ref!=="COBRO:"+r.quoteId||r.ref.length>80||r.id!=="crm:"+r.quoteId)throw Error("Referencia incompatible con Reconix: ID de cotización máximo 74 caracteres ASCII y referencia máximo 80.");
 if(r.currency!=="COP"||!Number.isSafeInteger(r.amount)||r.amount<=0||r.amount>MAX_AMOUNT)throw Error("Reconix sólo admite importes enteros positivos hasta 100.000.000.000 COP.");
 if(!dateOk(r.date))throw Error("Fecha de obligación inválida.");
 if(r.status!=="pending")throw Error("Sólo se exportan obligaciones pendientes.");
}
export function previewReceivable(s:FinanceState,quoteId:string,date:string):Receivable {
 if(quoteId.length>74)throw Error("Reconix admite ID de cotización de máximo 74 caracteres.");
 const next=buildReceivable(s,quoteId,date);
 compatible(next);
 if(s.receivables.length>=MAX_RECORDS)throw Error("Reconix admite máximo 1000 obligaciones por archivo; no se registró una nueva.");
 if(s.receivables.some(r=>normalizeRef(r.ref)===normalizeRef(next.ref)))throw Error("Referencia duplicada después de normalizar en Reconix.");
 return next;
}
export function addReceivable(s:FinanceState,p:Receivable):Receivable[]{
 const current=previewReceivable(s,p.quoteId,p.date);
 if(JSON.stringify(current)!==JSON.stringify(p))throw Error("La cotización o responsable cambió. Revisa la obligación de nuevo.");
 return [...s.receivables,current];
}
/** Legacy backups without receivables are valid; present data is never repaired. */
export function validReceivables(value:unknown):boolean{
 if(!value||typeof value!=="object")return false;
 const v=value as FinanceState;
 if(v.receivables===undefined)return true;
 if(!Array.isArray(v.receivables)||!Array.isArray(v.quotes)||!Array.isArray(v.leads)||!Array.isArray(v.users))return false;
 const ids=new Set<string>();
 try{
  for(const r of v.receivables){
   if(!r||ids.has(r.quoteId))return false;
   const q=v.quotes.find(x=>x.id===r.quoteId),l=v.leads.find(x=>x.id===r.leadId);
   if(!q||!l||q.leadId!==l.id||!v.users.some(u=>u.id===r.ownerId))return false;
   // Ownership may be reassigned later; the original owner is retained in the obligation.
   const fixed={...v,receivables:[],leads:v.leads.map(x=>x.id===l.id?{...x,ownerId:r.ownerId}:x)};
   const expected=buildReceivable(fixed,r.quoteId,r.date);
   if(Object.keys(expected).some(k=>expected[k as keyof Receivable]!==r[k as keyof Receivable]))return false;
   ids.add(r.quoteId);
  }
 }catch{return false;}
 return true;
}
export function receivablesEnvelope(records:Receivable[],id:string,createdAt:string){
 if(!idOk(id)||!Number.isFinite(Date.parse(createdAt)))throw Error("Metadatos inválidos.");
 if(records.length>MAX_RECORDS)throw Error("Reconix admite máximo 1000 obligaciones por archivo; no se exportó ninguna.");
 const references=new Set<string>();
 for(const record of records){compatible(record);const normalized=normalizeRef(record.ref);if(references.has(normalized))throw Error("Referencia duplicada después de normalizar en Reconix. El archivo no se exportó.");references.add(normalized);}
 return {schemaVersion:1,kind:"receivables",source:"crm",id,createdAt:new Date(createdAt).toISOString(),records:records.map(({id,quoteId,date,ref,amount,currency})=>({id,quoteId,date,ref,amount,currency}))};
}
