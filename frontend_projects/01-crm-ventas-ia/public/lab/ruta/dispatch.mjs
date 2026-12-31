import {parseEnvelope} from "../ops-envelope.mjs";
import {solveRoute} from "./engine.mjs";
import {sameDayMinute,validDate} from "./constrained.mjs";
function check(ok,msg){if(!ok)throw new RangeError(msg);}
const fields="date,id,lat,lon,serviceMinutes,stopId,stopName,units,windowEnd,windowStart,workOrderId";
export function prepareDispatch(value,base){
 const envelope=parseEnvelope(value,{kind:"dispatch-ready",source:"orbita"});
 check(envelope.records.length>=1&&envelope.records.length<=9,"Despacho: selecciona entre 1 y 9 entregas en Órbita");
 const date=envelope.records[0].date,ids=new Set(),labels=new Set([typeof base?.name==="string"?base.name.trim().toLowerCase():""]);
 check(validDate(date),"Fecha inválida");
 const destinations=envelope.records.map(r=>{
   check(Object.keys(r).sort().join(",")===fields,"Registro de despacho inválido");
   check(typeof r.id==="string"&&r.id.startsWith("dispatch:"),"ID de despacho inválido");
   const quoteId=r.id.slice("dispatch:".length);
   check(quoteId.length>=1&&quoteId.length<=74&&r.workOrderId==="work:"+quoteId&&r.stopId==="stop:"+quoteId&&!ids.has(r.stopId),"ID de orden/parada contradictorio o duplicado");
   ids.add(r.stopId);
   check(r.date===date,"El viaje debe tener una única fecha");
   check(typeof r.stopName==="string"&&/^Demo parada [A-Z0-9-]{1,20}$/i.test(r.stopName)&&r.stopName.trim()===r.stopName&&r.stopName.length<=48,"Usa etiqueta sintética Demo parada CODE (1–20 caracteres)");
   const label=r.stopName.toLowerCase();
   check(!labels.has(label),"Etiqueta de parada repetida, incluso variando mayúsculas");
   labels.add(label);
   const lo=sameDayMinute(r.windowStart),hi=sameDayMinute(r.windowEnd);
   check(lo<hi&&Number.isInteger(r.serviceMinutes)&&r.serviceMinutes>=0&&r.serviceMinutes<=720&&lo+r.serviceMinutes<=hi,"Ventana o tiempo de servicio inválido");
   check(Number.isInteger(r.units)&&r.units>=1&&r.units<=1000000,"Unidades inválidas");
   return {id:r.stopId,name:r.stopName,lat:r.lat,lon:r.lon,windowStart:r.windowStart,windowEnd:r.windowEnd,serviceMinutes:r.serviceMinutes,units:r.units};
 });
 // Validate base/coordinates/name uniqueness before any replacement of UI state.
 const stops=[{name:base.name,lat:base.lat,lon:base.lon},...destinations];
 solveRoute({stops});
 return {envelope,stops,date,requiredUnits:destinations.reduce((s,r)=>s+r.units,0)};
}
