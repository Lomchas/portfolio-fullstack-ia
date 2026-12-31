import type {Quote,Lead} from "./types";
export type WorkDetails={acceptedDate:string;dueDate:string;stopName:string;lat:number;lon:number;units:number;windowStart:string;windowEnd:string;serviceMinutes:number};
export type WorkRecord=WorkDetails&{id:string;quoteId:string;stopId:string};
export type WorkOrder=WorkRecord&{leadId:string};
export type WorkPreview=WorkOrder&{quoteFingerprint:string};
export type WorkState={quotes:Quote[];leads:Lead[];workOrders:WorkOrder[]};
const idOk=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9:_\-.]{1,74}$/.test(x);
const dateOk=(x:unknown):x is string=>typeof x==="string"&&/^20\d\d-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const minute=(x:unknown):number=>typeof x==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x)?Number(x.slice(0,2))*60+Number(x.slice(3)):NaN;
function validateDetails(d:WorkDetails):void{
 if(!dateOk(d.acceptedDate)||!dateOk(d.dueDate)||d.dueDate<d.acceptedDate)throw Error("Fechas válidas 2000–2099: entrega no anterior a aceptación.");
 if(typeof d.stopName!=="string"||!/^Demo parada [A-Z0-9-]{1,20}$/i.test(d.stopName))throw Error("Usa una etiqueta ficticia como Demo parada 1, sin nombres ni direcciones.");
 if(!Number.isFinite(d.lat)||Math.abs(d.lat)>90||!Number.isFinite(d.lon)||Math.abs(d.lon)>180)throw Error("Coordenadas ficticias inválidas.");
 if(!Number.isSafeInteger(d.units)||d.units<1||d.units>1e6)throw Error("Unidades: entero de 1 a 1.000.000.");
 const start=minute(d.windowStart),end=minute(d.windowEnd);
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)throw Error("Ventana Medellín del mismo día, inicio anterior al fin.");
 if(!Number.isSafeInteger(d.serviceMinutes)||d.serviceMinutes<0||d.serviceMinutes>720||d.serviceMinutes>end-start)throw Error("Servicio de 0 a 720 min, sin exceder la ventana.");
}
function recordDetails(x:WorkDetails):WorkDetails{
 return {acceptedDate:x.acceptedDate,dueDate:x.dueDate,stopName:x.stopName,lat:x.lat,lon:x.lon,units:x.units,windowStart:x.windowStart,windowEnd:x.windowEnd,serviceMinutes:x.serviceMinutes};
}
export function previewWorkOrder(s:WorkState,quoteId:string,details:WorkDetails):WorkPreview{
 const q=s.quotes.find(q=>q.id===quoteId);
 if(!q||!idOk(q.id)||q.status!=="aprobada")throw Error("Selecciona una cotización aprobada y guardada (ID máximo 74).");
 if(s.workOrders.some(w=>w.quoteId===q.id))throw Error("La cotización ya tiene una orden operativa.");
 if(!s.leads.some(l=>l.id===q.leadId))throw Error("La cotización no tiene lead válido.");
 const d=recordDetails(details);validateDetails(d);
 if(s.workOrders.some(w=>w.dueDate===d.dueDate&&w.stopName.toLowerCase()===d.stopName.toLowerCase()))throw Error("Usa una etiqueta de parada distinta para cada orden de la misma fecha.");
 return {id:"work:"+q.id,quoteId:q.id,...d,stopId:"stop:"+q.id,leadId:q.leadId,quoteFingerprint:JSON.stringify(q)};
}
export function addWorkOrder(s:WorkState,p:WorkPreview):WorkOrder[]{
 const current=previewWorkOrder(s,p.quoteId,p);
 if(JSON.stringify(current)!==JSON.stringify(p))throw Error("La cotización cambió. Revisa la orden de nuevo.");
 const saved:WorkOrder={id:current.id,quoteId:current.quoteId,...recordDetails(current),stopId:current.stopId,leadId:current.leadId};
 return [...s.workOrders,saved];
}
export function validWorkOrders(value:unknown):boolean {
 if(!value||typeof value!=="object")return false;
 const s=value as WorkState;
 if(s.workOrders===undefined)return true;
 if(!Array.isArray(s.workOrders)||!Array.isArray(s.quotes)||!Array.isArray(s.leads))return false;
 const ids=new Set<string>(), labels=new Set<string>();
 try{
  for(const w of s.workOrders){
   if(!w||ids.has(w.quoteId)||labels.has(JSON.stringify([w.dueDate,w.stopName.toLowerCase()])))return false;
   const expected=previewWorkOrder({...s,workOrders:[]},w.quoteId,w);
   if(Object.keys(w).some(k=>!Object.hasOwn(expected,k)||k==="quoteFingerprint")||Object.keys(expected).some(k=>k!=="quoteFingerprint"&&expected[k as keyof WorkOrder]!==w[k as keyof WorkOrder]))return false;
   ids.add(w.quoteId);labels.add(JSON.stringify([w.dueDate,w.stopName.toLowerCase()]));
  }
 }catch{return false;}
 return true;
}
export function workOrdersEnvelope(orders:WorkOrder[],ids:string[],id:string,createdAt:string){
 if(typeof id!=="string"||!/^[A-Za-z0-9:_\-.]{1,128}$/.test(id)||!Number.isFinite(Date.parse(createdAt)))throw Error("Metadatos inválidos.");
 if(ids.length<1||ids.length>9||new Set(ids).size!==ids.length)throw Error("Selecciona entre 1 y 9 órdenes distintas.");
 const records=ids.map(id=>{
  const w=orders.find(x=>x.id===id);if(!w||!idOk(w.quoteId)||w.id!=="work:"+w.quoteId||w.stopId!=="stop:"+w.quoteId)throw Error("Orden inválida o inexistente.");
  validateDetails(w);return {id:w.id,quoteId:w.quoteId,...recordDetails(w),stopId:w.stopId};
 });
 if(records.some(w=>w.dueDate!==records[0].dueDate))throw Error("Selecciona órdenes de la misma fecha de entrega.");
 if(new Set(records.map(w=>w.stopId)).size!==records.length||new Set(records.map(w=>w.stopName.toLowerCase())).size!==records.length)throw Error("Parada repetida: ID o etiqueta.");
 return {schemaVersion:1,kind:"work-orders",source:"crm",id,createdAt:new Date(createdAt).toISOString(),records};
}
