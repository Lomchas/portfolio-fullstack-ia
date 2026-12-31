export const roles = { canCreate: role => ["operator","supervisor"].includes(role), canManage: role => role === "supervisor" };
export function incidentPermissions(user, item) {
  const supervisor = user?.role === "supervisor";
  const corrector = item?.corrector;
  return {
    assign: supervisor && ["open","assigned"].includes(item?.status),
    correct: !!user?.actorId && roles.canCreate(user.role) && item?.status==="assigned" && item.assignee===user.actorId,
    verify: supervisor && item?.status==="corrected" && typeof corrector==="string" && !!corrector && corrector!==user.actorId,
    audit: ["supervisor","auditor"].includes(user?.role)
  };
}
export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error?.message || "El servicio no confirmó la operación.");
    this.name = "ApiError";
    this.status = status;
    this.code = data?.error?.code || "unknown";
    this.currentVersion = data?.error?.currentVersion;
    this.correlationId = data?.correlationId;
  }
}
export function uncertain(error) {
  return !(error instanceof ApiError) || error.status >= 500 || error.status === 408 || error.status === 429;
}
export function newCommand(path, body, key = crypto.randomUUID()) {
  return Object.freeze({path, body: JSON.stringify(body), key});
}
export function createClient(fetcher = fetch) {
  let token = "";
  function setToken(value) { token = String(value || "").trim(); }
  async function request(path, command) {
    const headers = new Headers({Accept: "application/json", Authorization: "Bearer " + token});
    if (command) {
      headers.set("Content-Type", "application/json"); headers.set("Idempotency-Key", command.key);
    }
    const res = await fetcher("/api/v1" + path, {
      method: command ? "POST" : "GET", headers, body: command?.body, cache: "no-store",
      credentials: "omit", redirect: "error"
    });
    let data;
    try { data = await res.json(); } catch { throw new ApiError(res.ok ? 502 : res.status, {}); }
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  }
  return { setToken, me: ()=>request("/me"), incidents: (filters={})=>request(incidentQuery(filters)),
    sites:()=>request("/sites"), members:()=>request("/members"), audit:id=>request("/incidents/"+encodeURIComponent(id)+"/audit"),
    inventoryStock:siteId=>request(inventoryQuery("stock",siteId)), inventoryProposals:(siteId,status="all")=>request(inventoryQuery("proposals",siteId,{status})),
    inventorySummary:siteId=>request(inventoryQuery("summary",siteId)),inventoryMovements:siteId=>request(inventoryQuery("movements",siteId)),
    inventoryAudit:id=>request("/inventory/proposals/"+encodeURIComponent(id)+"/audit"),send: command=>request(command.path, command), clear: ()=>setToken("") };
}
// Treat cursors as opaque; URLSearchParams escapes them without decoding.
export function incidentQuery({limit, cursor, siteId, status, priority, category} = {}) {
  const query = new URLSearchParams();
  for (const [key,value] of Object.entries({limit,cursor,siteId,status,priority,category})) {
    if (value !== undefined && value !== null && value !== "") query.set(key,String(value));
  }
  return "/incidents" + (query.size ? "?" + query.toString() : "");
}
export const totalFields = ["total","active","open","assigned","corrected","closed","criticalActive"];
export function readIncidentPage(data) {
  if (!Array.isArray(data?.items) || !totalFields.every(k=>Number.isSafeInteger(data.totals?.[k]) && data.totals[k]>=0) ||
      !(data.nextCursor===null || typeof data.nextCursor==="string" && data.nextCursor.length>0) ||
      typeof data.truncated!=="boolean" || data.truncated!==Boolean(data.nextCursor) ||
      data.items.length>data.totals.total || data.totals.active!==data.totals.open+data.totals.assigned+data.totals.corrected ||
      data.totals.total!==data.totals.active+data.totals.closed || data.totals.criticalActive>data.totals.active)
    throw new ApiError(502,{});
  return data;
}
export function findingPayload({ siteId, category, priority, detectedAt }, id = crypto.randomUUID()) {
  if (!siteId.trim()) throw new Error("Ingresa la sede.");
  if (!["quality","safety","logistics","other"].includes(category) || !["low","medium","high","critical"].includes(priority)) throw new Error("Clasificación inválida.");
  const stamp = new Date(detectedAt);
  if (!detectedAt || !Number.isFinite(stamp.valueOf())) throw new Error("Fecha de detección inválida.");
  return {id, siteId:siteId.trim(), category, priority, detectedAt:stamp.toISOString()};
}
export function aggregate(items) {
  return {open:items.filter(x=>x.status==="open").length,
    assigned:items.filter(x=>x.status==="assigned").length,
    corrected:items.filter(x=>x.status==="corrected").length,
    closed:items.filter(x=>x.status==="closed").length,
    critical:items.filter(x=>x.priority==="critical"&&x.status!=="closed").length};
}
export function sortIncidents(items) {
  const priority = {critical:0,high:1,medium:2,low:3};
  return [...items].sort((a,b)=>Number(a.status==="closed")-Number(b.status==="closed") ||
    (priority[a.priority]??9)-(priority[b.priority]??9) ||
    String(a.detectedAt).localeCompare(String(b.detectedAt)) || String(a.id).localeCompare(String(b.id)));
}

// Single in-memory session command gate, independent from the DOM.
// Only the active ticket may mutate state; reset invalidates any delayed response.
export function createCommandState() {
  let ticket, pending, fresh = false;
  const valid = t => !!t && t === ticket;
  return {
    get snapshot() { return {busy:!!ticket, pending, fresh}; },
    beginRead(invalidate = true) {
      if (ticket) return null;
      if(invalidate) fresh = false;
      ticket = Object.freeze({kind:"read"});
      return ticket;
    },
    beginCommand(command,label) {
      if (ticket || (!fresh && !pending) || (pending && pending.command !== command)) return null;
      fresh = false;
      ticket = Object.freeze({kind:"command",command,label});
      return ticket;
    },
    refreshed(t) { if(valid(t)) fresh=true; },
    confirmed(t) { if(valid(t)) {pending=undefined;fresh=false;} },
    uncertain(t) { if(valid(t) && t.kind==="command") {pending=Object.freeze({command:t.command,label:t.label});fresh=false;} },
    rejected(t) { if(valid(t)) {pending=undefined;fresh=false;} },
    finish(t) { if(valid(t)) ticket=undefined; },
    discard() {
      if(ticket || !pending) return false;
      pending=undefined;fresh=false;return true;
    },
    reset() {ticket=undefined;pending=undefined;fresh=false;}
  };
}

export function inventoryQuery(resource,siteId,filters={}) {
  const params=new URLSearchParams({siteId});
  for(const [key,value] of Object.entries(filters))if(value!==undefined&&value!==null&&value!=="")params.set(key,String(value));
  return "/inventory/"+resource+"?"+params.toString();
}
