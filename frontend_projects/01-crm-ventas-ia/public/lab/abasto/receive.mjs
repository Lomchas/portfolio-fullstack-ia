import { parseEnvelope, mergeById } from '../ops-envelope.mjs';
const cleanString=(value,max)=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=max&&!/[\x00-\x1f]/.test(value);
export function validateNeeds(records) {
  if(!Array.isArray(records)||records.length>2000) throw Error('Límite de necesidades: 2.000.');
  return records.map(record=>{
    if(!record||Object.keys(record).sort().join(',')!=='demand,id,product,revision,siteId,sku,stock,units'||typeof record.id!=='string'||!/^[-A-Za-z0-9:_.]{1,128}$/.test(record.id)||!cleanString(record.siteId,100)||!cleanString(record.sku,100)||!cleanString(record.product,100)||![record.units,record.demand,record.stock,record.revision].every(v=>Number.isSafeInteger(v)&&v>=0)||record.units<=0||record.units!==Math.max(0,record.demand-record.stock)) throw Error('Necesidad Norte inválida.');
    return {...record};
  });
}
export function validateStoredNeeds(records) {
  const clean=validateNeeds(records), merged=mergeById([],clean);
  if(merged.duplicates) throw Error("ID repetido en sesión de necesidades.");
  return merged.records;
}
export function previewNorte(existing,text) {
  const envelope=parseEnvelope(text,{kind:'replenishment-needs',source:'norte'});
  const merged=mergeById(validateNeeds(existing),validateNeeds(envelope.records));
  validateNeeds(merged.records);
  return {...merged,envelope};
}
export function reviewNeeds(records,plan) {
  const catalog=new Map(plan.rows.map(row=>[row[1],row]));
  return records.map(n=>{
    const item=catalog.get(n.sku);
    return [n.siteId,n.sku,n.product,n.revision,n.units,item?.[0]??'Sin coincidencia exacta',item?.[4]??'—',item?.[5]??'—',item?plan.packs[n.sku]:'—'];
  });
}
export const needColumns=['Sede Norte','SKU','Producto','Revisión','Necesidad residual','Proveedor Abasto','Saldo + tránsito Abasto','Sugerido Abasto','Empaque'];

// Scenario uses one selected package, never the combined review history.
export function validateBatches(batches) {
  if(!Array.isArray(batches)||batches.length>100)throw Error("Máximo 100 paquetes de Norte.");
  const clean=batches.map(b=>{const e=parseEnvelope(b,{kind:"replenishment-needs",source:"norte"});validateNeeds(e.records);return e;});
  const unique=new Set();
  for(const b of clean){if(unique.has(b.id))throw Error("Paquete repetido en sesión.");unique.add(b.id);}
  return clean;
}
export function acceptBatch(batches,envelope){
  const incoming=validateBatches([envelope])[0], current=validateBatches(batches);
  const found=current.find(b=>b.id===incoming.id);
  if(found){if(JSON.stringify(found.records)!==JSON.stringify(incoming.records))throw Error("Paquete con ID y contenido contradictorio.");return {batches:current,added:false};}
  return {batches:validateBatches([...current,incoming]),added:true};
}
export const scenarioColumns=["SKU","Proveedor","Sedes","Residual","Empaque","Paquetes propuestos","Unidades propuestas","Costo COP","Brecha","Estado"];
export function scenarioNorte(envelope, plan, prices, budget){
  if(!Number.isSafeInteger(budget)||budget<0)throw Error("Presupuesto inválido.");
  const records=validateBatches([envelope])[0].records;
  if(!records.length||new Set(records.map(r=>r.revision)).size!==1)throw Error("Elige un paquete con una única revisión y necesidades.");
  const seen=new Set(),groups=new Map(),catalog=new Map(plan.rows.map(row=>[row[1],row]));
  for(const n of records){
    const key=JSON.stringify([n.siteId,n.sku]);if(seen.has(key))throw Error("Necesidad ambigua dentro de una sede/SKU.");seen.add(key);
    const group=groups.get(n.sku)??{sku:n.sku,product:n.product,units:0,sites:0};
    if(group.product!==n.product)throw Error("Producto contradictorio para SKU "+n.sku);
    group.units+=n.units;group.sites++;if(!Number.isSafeInteger(group.units))throw Error("Cantidad fuera de rango.");groups.set(n.sku,group);
  }
  let total=0;const rows=[];
  for(const g of [...groups.values()].sort((a,b)=>b.units-a.units||a.sku.localeCompare(b.sku))){
    const item=catalog.get(g.sku),pack=plan.packs[g.sku],price=prices.get(g.sku);
    if(!item||!Number.isSafeInteger(pack)||pack<=0||!Number.isSafeInteger(price)||price<=0){rows.push([g.sku,item?.[0]??"—",g.sites,g.units,item?pack:"—",0,0,0,g.units,item?"Precio sin confirmar":"SKU no emparejado"]);continue;}
    const packCost=pack*price;if(!Number.isSafeInteger(packCost))throw Error("Costo de empaque fuera de rango.");
    const qty=Math.min(Math.ceil(g.units/pack),Math.floor((budget-total)/packCost)),units=qty*pack,cost=qty*packCost;
    if(![units,cost,total+cost].every(Number.isSafeInteger))throw Error("Importe fuera de rango.");
    total+=cost;rows.push([g.sku,item[0],g.sites,g.units,pack,qty,units,cost,Math.max(0,g.units-units),units<g.units?"Presupuesto limitado":"Cubierto en propuesta"]);
  }
  return {rows,total,balance:budget-total,revision:records[0].revision};
}
