import type { Adjustment, Snapshot } from "./plan";
const idOk=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9:_\-.]{1,128}$/.test(x);
const label=(x:unknown):x is string=>typeof x==="string"&&!!x.trim()&&x.length<=128;
const qty=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0&&Number(x)<=299999997;
const timeOk=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(x)&&Number.isFinite(Date.parse(x));
export type AdjustmentEnvelope={schemaVersion:1;kind:"inventory-adjustments";source:"conteo";id:string;createdAt:string;records:Adjustment[]};
export function adjustmentRecord(x:unknown):Adjustment {
 if(!x||typeof x!=="object")throw Error("Ajuste inválido.");
 const a=x as Adjustment;
 if(!idOk(a.id)||!idOk(a.closureId)||!label(a.siteId)||!label(a.sku)||!label(a.product)||!qty(a.expected)||!qty(a.counted)||a.delta!==a.counted-a.expected)throw Error("Ajuste inválido: revisión de cantidades e identificadores.");
 return {id:a.id,closureId:a.closureId,siteId:a.siteId,sku:a.sku,product:a.product,expected:a.expected,counted:a.counted,delta:a.delta};
}
export function parseAdjustments(raw:string):AdjustmentEnvelope{
 if(new TextEncoder().encode(raw).length>2*1024*1024)throw Error("Máximo 2 MiB.");
 const e=JSON.parse(raw);
 if(!e||e.schemaVersion!==1||e.kind!=="inventory-adjustments"||e.source!=="conteo"||!idOk(e.id)||!timeOk(e.createdAt)||!Array.isArray(e.records)||e.records.length>2000)throw Error("Se requiere un sobre Conteo v1 válido.");
 const seen=new Map<string,Adjustment>(), pairs=new Set<string>(), codes=new Map<string,string>(), names=new Map<string,string>();
 for(const item of e.records){
  const a=adjustmentRecord(item), previous=seen.get(a.id);
  if(previous){if(JSON.stringify(previous)!==JSON.stringify(a))throw Error("ID de ajuste contradictorio.");continue;}
  if((codes.has(a.sku)&&codes.get(a.sku)!==a.product)||(names.has(a.product)&&names.get(a.product)!==a.sku))throw Error("SKU y producto tienen un mapeo contradictorio.");codes.set(a.sku,a.product);names.set(a.product,a.sku);
  const pair=JSON.stringify([a.siteId,a.product]);if(pairs.has(pair))throw Error("Más de un ajuste para la misma sede y producto.");pairs.add(pair);seen.set(a.id,a);
 }
 return {schemaVersion:1,kind:"inventory-adjustments",source:"conteo",id:e.id,createdAt:new Date(e.createdAt).toISOString(),records:[...seen.values()]};
}
export function reviewAdjustments(s:Snapshot,e:AdjustmentEnvelope) {
 return e.records.map(a=>{
   const item=s.items.findIndex(x=>x.name===a.product),store=s.stores.indexOf(a.siteId);
   const current=item>=0&&store>=0?s.items[item].stock[store]:null;
   const previous=s.adjustments?.find(x=>x.id===a.id);
   const mapped=s.adjustments?.find(x=>x.product===a.product && x.sku!==a.sku);
   const skuMapped=s.adjustments?.find(x=>x.sku===a.sku && x.product!==a.product);
   const status=previous?(JSON.stringify(adjustmentRecord(previous))===JSON.stringify(a)?"duplicate":"conflict"):
     mapped||skuMapped||s.history.some(x=>x.id===a.id)?"conflict":current===null?"unknown":current!==a.expected?"conflict":a.delta===0?"unchanged":"ready";
   return {record:a,current,item,store,status};
 });
}
export function applyAdjustments(s:Snapshot,e:AdjustmentEnvelope,ids:string[],revision:number,time:string):Snapshot {
 if(s.revision!==revision)throw Error("El inventario cambió; revisa los ajustes.");
 if(!timeOk(time)||!ids.length||new Set(ids).size!==ids.length)throw Error("Selecciona ajustes válidos.");
 const reviewed=reviewAdjustments(s,e), selected=ids.map(id=>reviewed.find(x=>x.record.id===id));
 if(selected.some(x=>!x||x.status!=="ready"))throw Error("Hay ajustes no aplicables; revisa los conflictos.");
 const next=structuredClone(s);next.adjustments??=[];
 for(const row of selected){
   if(!row)throw Error("Ajuste ausente.");
   next.items[row.item].stock[row.store]=row.record.counted;
   next.revision++;
   next.adjustments.unshift({...row.record,revision:next.revision,time,envelopeId:e.id});
 }
 return next;
}
export async function residualEnvelope(s:Snapshot,demand:number,factors:number[],id:string,createdAt:string) {
 if(!idOk(id)||!timeOk(createdAt)||!Number.isFinite(demand)||factors.length!==3||factors.some(f=>!Number.isFinite(f)||demand+f<0||demand+f>500))throw Error("Parámetros inválidos.");
 const records=[];
 for(const product of s.items)for(const [i,siteId] of s.stores.entries()){
   const required=Math.ceil(product.demand[i]*(demand+factors[i])/100),stock=product.stock[i],units=Math.max(0,required-stock);
   if(!units)continue;
   const sku=s.adjustments?.find(a=>a.product===product.name)?.sku??product.name;
   const payload={siteId,sku,product:product.name,units,demand:required,stock,revision:s.revision};
   const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(payload)));
   records.push({id:"norte:"+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join(""),...payload});
 }
 return {schemaVersion:1,kind:"replenishment-needs",source:"norte",id,createdAt:new Date(createdAt).toISOString(),records};
}
