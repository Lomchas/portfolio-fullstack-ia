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
  const previous=new Map(existing.map(row=>[row.id,row])), fresh=[], changes=[];
  let stale=0,duplicates=0;
  for(const row of incoming){
    const old=previous.get(row.id);
    if(!old){fresh.push(row);continue;}
    if(old.estado!=="abierto"||old.tipo!==row.tipo||old.prioridad!==row.prioridad)throw Error("ID con clasificación o estado contradictorio: "+row.id);
    if(+row.minutos < +old.minutos){stale++;continue;}
    if(+row.minutos === +old.minutos){duplicates++;continue;}
    changes.push(row);
  }
  const replacements=new Map(changes.map(row=>[row.id,row]));
  const merged=mergeById(existing.map(row=>replacements.get(row.id)??row),fresh);
  merged.updated=changes.length;merged.stale=stale;merged.duplicates+=duplicates;
  const nextRaw=[columns.join(';'),...merged.records.map(({id,tipo,prioridad,minutos,estado})=>[id,tipo,prioridad,minutos,estado].join(';'))].join('\n');
  processBatch(nextRaw,param,policy);
  return {...merged,raw:nextRaw,incoming};
}
