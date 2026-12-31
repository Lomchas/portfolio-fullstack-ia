import {createEnvelope} from "./ops-envelope.mjs";
import {validateConteo} from "./mobile-backup.mjs";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Export only the identifiers and classification needed to prioritize open cases.
// Do not spread local inspection objects: they include private names and images.
export function campoIncidents(records,{id=crypto.randomUUID(),now=Date.now()}={}) {
  if(!Number.isFinite(now))throw Error("Fecha de exportación inválida.");
  const rows=records.filter(r=>r.failed===true && !r.closed).map(r=>{
    const timestamp=Date.parse(r.created);
    if(!UUID.test(r.id)||!Number.isFinite(timestamp)||!["alta","media","baja"].includes(r.priority))
      throw Error("Hay un hallazgo abierto con ID, fecha o prioridad inválida.");
    return {id:r.id,type:"calidad",priority:r.priority,ageMinutes:Math.max(0,Math.floor((now-timestamp)/60000)),team:"Calidad"};
  });
  if(!rows.length)throw Error("No hay hallazgos abiertos para entregar.");
  if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("Identificadores repetidos en los hallazgos.");
  return createEnvelope({kind:"incidents",source:"campo",id,createdAt:new Date(now).toISOString(),records:rows});
}

// The immutable closure and its persisted row order define stable proposal IDs.
// Never export an active count or an equal quantity, and never apply stock here.
export function conteoAdjustments(records,closureId) {
  if(new Set(records.map(r=>r.id)).size!==records.length)throw Error("Historial con ID duplicado.");
  validateConteo(records);
  const closure=records.find(r=>r.id===closureId && r.kind==="close");
  if(!closure || !UUID.test(closure.id))throw Error("Selecciona un cierre válido del historial.");
  const rows=closure.rows.flatMap(([sku,product,expected,counted,delta],index)=>delta===0?[]:[
    {id:closure.id+":"+index,closureId:closure.id,siteId:closure.site,sku,product,expected,counted,delta}
  ]);
  if(!rows.length)throw Error("Este corte no tiene diferencias para proponer.");
  return createEnvelope({kind:"inventory-adjustments",source:"conteo",id:closure.id,createdAt:new Date(closure.time).toISOString(),records:rows});
}
