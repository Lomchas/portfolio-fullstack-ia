import { parseEnvelope, mergeById } from '../ops-envelope.mjs';
import { read } from '../batch.mjs';
import { processBatch } from './engine.mjs';
const columns=['ticket','tipo','prioridad','minutos','estado'];
function incident(record) {
  if (Object.keys(record).sort().join(',')!=='ageMinutes,id,priority,team,type' || !/^[\w.-]{1,40}$/.test(record.id) || typeof record.id!=='string' || record.type!=='calidad' || record.team!=='Calidad' || !['alta','media','baja'].includes(record.priority) || !Number.isInteger(record.ageMinutes)||record.ageMinutes<0||record.ageMinutes>9999999) throw Error('Incidencia Campo inválida.');
  return {id:record.id,tipo:record.type,prioridad:record.priority,minutos:String(record.ageMinutes),estado:'abierto'};
}
export function previewCampo(raw,text,param,policy) {
  const envelope=parseEnvelope(text,{kind:'incidents',source:'campo'});
  const existing=read(raw,columns).records.map(({ticket,...fields})=>({id:ticket,...fields}));
  const incoming=envelope.records.map(incident);
  const merged=mergeById(existing,incoming);
  const nextRaw=[columns.join(';'),...merged.records.map(({id,tipo,prioridad,minutos,estado})=>[id,tipo,prioridad,minutos,estado].join(';'))].join('\n');
  processBatch(nextRaw,param,policy);
  return {...merged,raw:nextRaw,incoming};
}
