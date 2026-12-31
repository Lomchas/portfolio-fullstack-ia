import { validWorkOrders } from "./work-orders.ts";
import { validReceivables } from "./receivables.ts";
/** Persistencia exclusivamente local. Nunca escribe durante hidratación. */
export const STORAGE_KEY = "crm-ia-v1";

export type StorageAccess = () => Pick<Storage, "getItem" | "setItem">;
export type Hydration<T> =
  | {kind: "empty" | "valid" | "invalid"; raw: string | null; state: T}
  | {kind: "unavailable"; state: T};
export type WriteResult =
  | {kind: "saved"; raw: string}
  | {kind: "conflict"; raw: string | null}
  | {kind: "write-error"};

export function readCrmStorage<T>(access: StorageAccess, fallback: T, sanitize: (raw: unknown) => T | null): Hydration<T> {
  let raw: string | null;
  try { raw = access().getItem(STORAGE_KEY); }
  catch { return {kind:"unavailable", state:fallback}; }
  if (raw === null) return {kind:"empty",raw,state:fallback};
  try {
    const state = sanitize(JSON.parse(raw));
    if (state !== null) return {kind:"valid",raw,state};
  } catch { /* conservar exactamente, incluso texto no JSON */ }
  return {kind:"invalid",raw,state:fallback};
}

/** No reemplaza una versión que no hemos leído. La comprobación reduce
 * conflictos entre pestañas, pero localStorage no es una base transaccional. */
export function writeCrmStorage(access: StorageAccess, expected: string | null, next: string): WriteResult {
  try {
    const storage = access();
    const raw = storage.getItem(STORAGE_KEY);
    if (raw !== expected) return {kind:"conflict",raw};
    if (raw !== next) storage.setItem(STORAGE_KEY, next);
    return {kind:"saved",raw:next};
  } catch { return {kind:"write-error"}; }
}
export function serializeCrm<T extends {hydrated: boolean}>(state: T): string {
  return JSON.stringify({...state,hydrated:undefined});
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function fields(value: unknown, strings: string[], numbers: string[] = []): value is Record<string, unknown> {
  return record(value) && strings.every(k => typeof value[k] === "string") &&
    numbers.every(k => typeof value[k] === "number" && Number.isFinite(value[k]));
}
function stringList(value: unknown): boolean { return Array.isArray(value) && value.every(x=>typeof x==="string"); }
export function storedShape(value: unknown): boolean {
  if (!record(value)) return false;
  const users=value.users, pipelines=value.pipelines, leads=value.leads, activities=value.activities, quotes=value.quotes;
  if (!Array.isArray(users)||!users.every(u=>fields(u,["id","name","role","email","avatarColor"]))) return false;
  if (!Array.isArray(pipelines)||!pipelines.every(p=>fields(p,["id","name","description"])&&Array.isArray(p.stages)&&
    p.stages.every((s:unknown)=>fields(s,["id","name","color"],["probability","order"])))) return false;
  if (!Array.isArray(leads)||!leads.every(l=>fields(l,["id","name","company","email","phone","currency","pipelineId","stageId","status","ownerId","source","expectedClose","createdAt","updatedAt"],["value"])&&stringList(l.tags))) return false;
  if (activities !== undefined && (!Array.isArray(activities)||!activities.every(a=>fields(a,["id","leadId","type","title","detail","date","createdBy"])&&typeof a.done==="boolean"))) return false;
  if (quotes !== undefined && (!Array.isArray(quotes)||!quotes.every(q=>fields(q,["id","leadId","number","status","notes","createdAt","validUntil"],["discount","tax"])&&(q.currency===undefined||typeof q.currency==="string")&&Array.isArray(q.items)&&q.items.every((i:unknown)=>fields(i,["id","description"],["qty","price"]))))) return false;
  if (value.settings !== undefined) {
    if(!record(value.settings)) return false;
    const s=value.settings;
    for(const key of ["companyName","currency","activePipelineId","activeRole","activeUserId"]) if(key in s && typeof s[key]!=="string") return false;
    for(const key of ["lossReasons","tags"]) if(key in s && !stringList(s[key])) return false;
  }
  return validReceivables(value)&&validWorkOrders(value);
}


export function shouldPersist(mode: string, reset: boolean, retry: boolean, serialized: string, baseline: string): boolean {
  if (reset) return true;
  if (mode !== "ready" && !(retry && mode === "write-error")) return false;
  return retry || serialized !== baseline;
}

/** An explicit full backup is stricter than legacy hydration; never invent or
 * drop records to "repair" a restore, and reject dangling relationships. */
export function completeBackup(value: unknown): boolean {
  if (!storedShape(value) || !record(value)) return false;
  const {users,pipelines,leads,activities,quotes,settings}=value;
  if(!Array.isArray(users)||!users.length||!Array.isArray(pipelines)||!pipelines.length||
    !Array.isArray(leads)||!Array.isArray(activities)||!Array.isArray(quotes)||!record(settings)) return false;
  const unique=(items: Record<string,unknown>[])=>items.every(x=>typeof x.id==="string"&&!!x.id.trim())&&new Set(items.map(x=>x.id)).size===items.length;
  if(![users,pipelines,leads,activities,quotes].every(unique)) return false;
  const roles=["admin","gerente","vendedor"];
  const userIds=new Set(users.map(x=>x.id)), leadIds=new Set(leads.map(x=>x.id));
  if(users.some(u=>!roles.includes(u.role)))return false;
  const stageIds=new Set<string>();
  for(const p of pipelines){
    if(!p.stages.length||!unique(p.stages))return false;
    for(const stage of p.stages){
      if(stageIds.has(stage.id)||stage.probability<0||stage.probability>100)return false;
      stageIds.add(stage.id);
    }
  }
  if(!["companyName","currency","activePipelineId","activeRole","activeUserId"].every(k=>typeof settings[k]==="string")||
      !stringList(settings.lossReasons)||!stringList(settings.tags)||!roles.includes(String(settings.activeRole))||
      !userIds.has(settings.activeUserId)||!pipelines.some(p=>p.id===settings.activePipelineId))return false;
  if(leads.some(l=>!userIds.has(l.ownerId)||!pipelines.some(p=>p.id===l.pipelineId&&p.stages.some((s:{id:string})=>s.id===l.stageId))||
      !["open","won","lost","archived"].includes(l.status)||
      (l.lostReason!==undefined&&typeof l.lostReason!=="string")||
      (l.score!==undefined&&(typeof l.score!=="number"||!Number.isFinite(l.score)))))return false;
  if(activities.some(a=>!leadIds.has(a.leadId)||!userIds.has(a.createdBy)||
     !["llamada","email","whatsapp","reunion","nota","tarea"].includes(a.type)||
     (a.reminder!==undefined&&typeof a.reminder!=="string")))return false;
  if(quotes.some(q=>!leadIds.has(q.leadId)||!unique(q.items)||
     !["borrador","enviada","aprobada","rechazada"].includes(q.status)))return false;
  return true;
}

export function restoreCrmStorage(access: StorageAccess, expected: string|null, value: unknown): WriteResult {
  if(!completeBackup(value))throw Error("Copia incompleta o con relaciones inválidas.");
  return writeCrmStorage(access,expected,JSON.stringify(value));
}
