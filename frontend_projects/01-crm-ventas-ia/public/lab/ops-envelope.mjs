// Shared, versioned, local-only transfer envelope. No persistence or network I/O.
export const OPS_SCHEMA_VERSION = 1;
export const OPS_MAX_RECORDS = 2000;
export const OPS_MAX_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 32;
const MAX_NODES = 100000;
const ID = /^[A-Za-z0-9:_\-.]{1,128}$/;
const FORBIDDEN = new Set(["__proto__", "prototype", "constructor"]);
const encoder = new TextEncoder();

function fail(message) { throw new RangeError(message); }
function check(ok, message) { if (!ok) fail(message); }
function size(value) { return encoder.encode(value).byteLength; }
function plain(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function stableId(value, field) {
  check(typeof value === "string" && ID.test(value) && !/[^A-Za-z0-9:_.-]/.test(value), field + " inválido");
  return value;
}

// Clone only JSON data. Reject unsafe keys at any depth, getters, symbols,
// sparse arrays, cycles, non-finite numbers and custom prototypes.
function normalize(value, state = {nodes:0, bytes:0, seen:new Set()}, depth = 0) {
  check(depth <= MAX_DEPTH && ++state.nodes <= MAX_NODES, "Datos demasiado complejos");
  const charge = input => {
    check(input.length <= OPS_MAX_BYTES - state.bytes, "Datos exceden 2 MiB");
    state.bytes += size(input);
    check(state.bytes <= OPS_MAX_BYTES, "Datos exceden 2 MiB");
  };
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") {
    check(Number.isFinite(value), "Número no finito");
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value === "string") { charge(value); return value; }
  check(typeof value === "object" && !state.seen.has(value), "Datos no JSON o cíclicos");
  state.seen.add(value);
  try {
    if (Array.isArray(value)) {
      check(Object.getPrototypeOf(value)===Array.prototype && value.length <= MAX_NODES, "Array no JSON o demasiado largo");
      const keys = Reflect.ownKeys(value);
      check(keys.length === value.length + 1, "Array disperso o con propiedades adicionales");
      const result = [];
      for (let i=0; i<value.length; i++) {
        const d=Object.getOwnPropertyDescriptor(value,String(i));
        check(d && Object.hasOwn(d,"value") && d.enumerable, "Array no JSON");
        result.push(normalize(d.value,state,depth+1));
      }
      return result;
    }
    check(plain(value), "Se esperaba objeto plano");
    const keys=Reflect.ownKeys(value);
    check(keys.every(k=>typeof k==="string" && !FORBIDDEN.has(k)), "Clave de objeto no permitida");
    const result={};
    for (const key of keys.sort()) {
      const d=Object.getOwnPropertyDescriptor(value,key);
      check(d && Object.hasOwn(d,"value") && d.enumerable, "Propiedad no JSON");
      charge(key);
      result[key]=normalize(d.value,state,depth+1);
    }
    return result;
  } finally { state.seen.delete(value); }
}
function bounded(value) {
  check(size(JSON.stringify(value)) <= OPS_MAX_BYTES, "Datos exceden 2 MiB");
  return value;
}
function canonicalTime(value) {
  check(typeof value==="string", "createdAt inválido");
  const match=/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(\.\d{1,3})?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(value);
  check(match && match[0]===value, "createdAt debe ser ISO 8601 con zona horaria");
  if (match[6] !== "Z") check(match[6].slice(1,3)!=="14" || match[6].slice(4)==="00", "Zona horaria inválida");
  const date=Date.parse(match[1]+"T00:00:00.000Z");
  check(Number.isFinite(date) && new Date(date).toISOString().slice(0,10)===match[1], "Fecha inválida");
  const instant=Date.parse(value);
  check(Number.isFinite(instant), "createdAt inválido");
  const canonical=new Date(instant).toISOString();
  check(/^\d{4}-/.test(canonical), "createdAt fuera de rango");
  return canonical;
}
function evaluateRecords(records, seen = new Map()) {
  check(Array.isArray(records) && records.length <= OPS_MAX_RECORDS, "Máximo 2000 registros");
  let duplicates=0, added=0;
  for (const row of records) {
    check(plain(row), "Cada registro debe ser objeto plano");
    const id=stableId(row.id,"record.id"), signature=JSON.stringify(row);
    const prior=seen.get(id);
    if (prior) {
      check(prior.signature===signature, "ID con contenido contradictorio: "+id);
      duplicates++;
    } else {
      seen.set(id,{row,signature});
      added++;
      check(seen.size <= OPS_MAX_RECORDS, "Máximo 2000 registros");
    }
  }
  return {seen,added,duplicates};
}
function canonicalRecords(rows) {
  const validated=normalize(rows);
  const {seen}=evaluateRecords(validated);
  return bounded(Array.from(seen.values(),v=>v.row));
}
export function parseEnvelope(value, expected = {}) {
  let decoded=value;
  if (typeof value==="string") {
    check(value.length <= OPS_MAX_BYTES && size(value) <= OPS_MAX_BYTES, "Datos exceden 2 MiB");
    try { decoded=JSON.parse(value); } catch { fail("JSON inválido"); }
  }
  check(plain(decoded), "Envelope debe ser objeto plano");
  const e=normalize(decoded);
  check(Object.keys(e).join(",")==="createdAt,id,kind,records,schemaVersion,source", "Campos de envelope inválidos");
  check(e.schemaVersion===OPS_SCHEMA_VERSION, "Versión de envelope no soportada");
  const kind=stableId(e.kind,"kind"), source=stableId(e.source,"source"), id=stableId(e.id,"id");
  check(expected.kind===undefined || expected.kind===kind, "kind no coincide");
  check(expected.source===undefined || expected.source===source, "source no coincide");
  // Bound the entire normalized input before deduplication, not only the output.
  bounded(e);
  return bounded({schemaVersion:OPS_SCHEMA_VERSION,kind,source,id,createdAt:canonicalTime(e.createdAt),records:canonicalRecords(e.records)});
}
export function createEnvelope(value) {
  check(plain(value), "Envelope debe ser objeto plano");
  const data=normalize(value);
  check(Object.keys(data).join(",")==="createdAt,id,kind,records,source", "Campos de envelope inválidos");
  return parseEnvelope({...data,schemaVersion:OPS_SCHEMA_VERSION});
}
export function mergeById(existing,incoming) {
  const old=normalize(existing), next=normalize(incoming);
  bounded(old); bounded(next);
  const {seen}=evaluateRecords(old);
  const {added,duplicates}=evaluateRecords(next,seen);
  return {records:bounded(Array.from(seen.values(),v=>v.row)),added,duplicates};
}
