import { createEnvelope, parseEnvelope, mergeById } from '../ops-envelope.mjs';
import { schedule } from './engine.mjs';
import { calendar } from './calendar.mjs';
const stages=['Validar','Preparar','Verificar'];
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>='2000-01-01'&&d<='2099-12-31'&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const minutes=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)?+t.slice(0,2)*60 + +t.slice(3):NaN;
export function validateWorkOrders(records){
 if(!Array.isArray(records)||records.length>9)throw Error('Máximo nueve órdenes en un plan.');
 const ids=new Set(),labels=new Set();
 for(const r of records){
  if(!r||Object.keys(r).sort().join(',')!=='acceptedDate,dueDate,id,lat,lon,quoteId,serviceMinutes,stopId,stopName,units,windowEnd,windowStart'||typeof r.quoteId!=='string'||!/^[A-Za-z0-9:_.-]{1,74}$/.test(r.quoteId)||r.id!==`work:${r.quoteId}`||r.stopId!==`stop:${r.quoteId}`||ids.has(r.id)||!dateOK(r.acceptedDate)||!dateOK(r.dueDate)||r.acceptedDate>r.dueDate||typeof r.stopName!=='string'||!/^Demo parada [A-Z0-9-]{1,20}$/i.test(r.stopName)||r.stopName.trim()!==r.stopName||labels.has(r.stopName.toLowerCase())||/[\x00-\x1f]/.test(r.stopName)||!Number.isFinite(r.lat)||Math.abs(r.lat)>90||!Number.isFinite(r.lon)||Math.abs(r.lon)>180||!Number.isInteger(r.units)||r.units<1||r.units>1e6||!Number.isInteger(r.serviceMinutes)||r.serviceMinutes<0||r.serviceMinutes>720||!(minutes(r.windowStart)<minutes(r.windowEnd))||r.serviceMinutes>minutes(r.windowEnd)-minutes(r.windowStart))throw Error('Orden operativa inválida.');
  ids.add(r.id);labels.add(r.stopName.toLowerCase());
 }
 if(new Set(records.map(r=>r.dueDate)).size>1)throw Error('El plan requiere una única fecha de entrega.');
 return records;
}
export const emptyWorkPlan=()=>({version:1,orders:[],tasks:[],ready:[],start:null});
function template(orders){return orders.flatMap((o,i)=>stages.map((stage,j)=>({id:i*3+j+1,days:1,owner:'',done:false})));}
function rows(state){return state.orders.flatMap((o,i)=>stages.map((stage,j)=>{const task=state.tasks[i*3+j];return {...task,name:`${stage} ${o.quoteId.slice(0,40)}`,after:j?[i*3+j]:[],orderId:o.id};}));}
export function inspectWorkPlan(state){
 if(!state||state.version!==1||Object.keys(state).sort().join(',')!=='orders,ready,start,tasks,version')throw Error('Versión de plan inválida.');
 const orders=validateWorkOrders(state.orders), blueprint=template(orders);
 if(!Array.isArray(state.tasks)||state.tasks.length!==blueprint.length||!Array.isArray(state.ready)||new Set(state.ready).size!==state.ready.length)throw Error('Estado de tareas inválido.');
 if(orders.length===0){if(state.start!==null||state.ready.length)throw Error('Plan vacío inválido.');return {rows:[],orders:[]};}
 if(!dateOK(state.start)||state.start<orders.map(o=>o.acceptedDate).sort().at(-1))throw Error('Inicio anterior a la última aceptación.');
 for(const [i,t] of state.tasks.entries())if(!t||Object.keys(t).sort().join(',')!=='days,done,id,owner'||t.id!==blueprint[i].id||!Number.isInteger(t.days)||t.days<1||t.days>365||typeof t.owner!=='string'||t.owner.length>50||/[\x00-\x1f]/.test(t.owner)||typeof t.done!=='boolean'||(t.done&&(!t.owner.trim()||(i%3!==0&&!state.tasks[i-1].done))))throw Error('Tarea inválida o predecesora pendiente.');
 const timeline=calendar(schedule(rows(state)),state.start,true,[]);
 const results=orders.map(o=>{const tasks=timeline.filter(t=>t.orderId===o.id);return {id:o.id,tasks,late:tasks.at(-1).last>o.dueDate,conflict:tasks.some(t=>t.conflicts.length>0),complete:tasks.every(t=>t.done&&t.owner.trim())};});
 for(const id of state.ready){const r=results.find(o=>o.id===id);if(!r||!r.complete||r.late||r.conflict)throw Error('Confirmación lista incompatible con el plan.');}
 return {rows:timeline,orders:results};
}
export function previewWorkOrders(state,input){
 inspectWorkPlan(state);const envelope=parseEnvelope(input,{kind:'work-orders',source:'crm'});if(!envelope.records.length)throw Error("Selecciona al menos una orden.");validateWorkOrders(envelope.records);
 const merged=mergeById(state.orders,envelope.records);validateWorkOrders(merged.records);
 if(!merged.added)return {...merged,state};
 const next={...emptyWorkPlan(),orders:merged.records,start:merged.records.map(o=>o.acceptedDate).sort().at(-1),tasks:template(merged.records)};
 // Existing effort and ownership retained, but any structural change invalidates manual completion/readiness.
 next.tasks=next.tasks.map((t,i)=>state.tasks[i]?{...state.tasks[i],done:false}:t);inspectWorkPlan(next);
 return {...merged,state:next};
}
export function editWorkTask(state,id,{owner,days}){
 inspectWorkPlan(state);if(!state.tasks.some(t=>t.id===id))throw Error('Tarea desconocida.');
 const next={...state,ready:[],tasks:state.tasks.map(t=>({...t,done:false,...(t.id===id?{owner,days}:{})}))};inspectWorkPlan(next);return next;
}
export function startWorkPlan(state,start){inspectWorkPlan(state);const next={...state,start,ready:[],tasks:state.tasks.map(t=>({...t,done:false}))};inspectWorkPlan(next);return next;}
export function completeWorkTask(state,id){
 const view=inspectWorkPlan(state),row=view.rows.find(t=>t.id===id);
 if(!row||!row.owner.trim()||row.conflicts.length||row.after.some(p=>!state.tasks.find(t=>t.id===p)?.done))throw Error('Resuelve responsable, dependencias y conflictos antes de completar.');
 const next={...state,tasks:state.tasks.map(t=>t.id===id?{...t,done:true}:t)};inspectWorkPlan(next);return next;
}
export function confirmReady(state,id){
 const result=inspectWorkPlan(state).orders.find(o=>o.id===id);
 if(!result||!result.complete||result.late||result.conflict)throw Error('Orden no lista: faltan tareas, existe conflicto o incumple fecha.');
 const next={...state,ready:[...new Set([...state.ready,id])]};inspectWorkPlan(next);return next;
}
export function dispatchEnvelope(state,selected,createdAt){
 inspectWorkPlan(state);if(!Array.isArray(selected)||!selected.length||selected.length>9||new Set(selected).size!==selected.length||selected.some(id=>!state.ready.includes(id)))throw Error('Selecciona únicamente órdenes confirmadas listas.');
 const records=state.orders.filter(o=>selected.includes(o.id)).map(o=>({id:`dispatch:${o.quoteId}`,workOrderId:o.id,stopId:o.stopId,stopName:o.stopName,lat:o.lat,lon:o.lon,date:o.dueDate,windowStart:o.windowStart,windowEnd:o.windowEnd,serviceMinutes:o.serviceMinutes,units:o.units}));
 return createEnvelope({kind:'dispatch-ready',source:'orbita',id:`dispatch-${createdAt.replace(/[^0-9]/g,'')}`,createdAt,records});
}
