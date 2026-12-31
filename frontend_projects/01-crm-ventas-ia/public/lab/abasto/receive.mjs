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
  return merged;
}
export function reviewNeeds(records,plan) {
  const catalog=new Map(plan.rows.map(row=>[row[1],row]));
  return records.map(n=>{
    const item=catalog.get(n.sku);
    return [n.siteId,n.sku,n.product,n.revision,n.units,item?.[0]??'Sin coincidencia exacta',item?.[4]??'—',item?.[5]??'—',item?plan.packs[n.sku]:'—'];
  });
}
export const needColumns=['Sede Norte','SKU','Producto','Revisión','Necesidad residual','Proveedor Abasto','Saldo + tránsito Abasto','Sugerido Abasto','Empaque'];
