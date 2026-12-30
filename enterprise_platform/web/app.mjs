import {createClient, roles, ApiError, uncertain, newCommand, findingPayload, aggregate, sortIncidents, incidentPermissions, createCommandState} from "./client.mjs";
const $ = id => document.getElementById(id);
const client = createClient();
const labels = {quality:"Calidad",safety:"Seguridad",logistics:"Logística",other:"Otro",low:"Baja",medium:"Media",high:"Alta",critical:"Crítica",open:"Abierto",assigned:"Asignado",corrected:"Corregido · por verificar",closed:"Verificado",operator:"Operador",supervisor:"Supervisor",viewer:"Lectura",auditor:"Auditor"};
const flow = createCommandState();
let user, incidents = [], epoch = 0, truncated = false;
const fmt = new Intl.DateTimeFormat("es-CO",{dateStyle:"medium",timeStyle:"short"});
function date(value) { if (!value) return "—"; const d = new Date(value); return Number.isFinite(d.valueOf()) ? fmt.format(d) : "—"; }
function localStamp(d = new Date()) { return new Date(d.valueOf()-d.getTimezoneOffset()*60000).toISOString().slice(0,16); }
function el(tag, text, cls) { const node = document.createElement(tag); if(text !== undefined) node.textContent = text; if(cls) node.className = cls; return node; }
function btn(text, cls, handler) { const node = el("button",text,cls); node.type="button";node.addEventListener("click",handler);return node; }
function notice(text, error=false) { const node=$(error?"error-notice":"notice"), other=$(error?"notice":"error-notice");other.textContent="";node.textContent=text; }
function errorMessage(error) {
  if (error instanceof ApiError) return error.message + (error.correlationId ? "\nReferencia: " + error.correlationId : "");
  return "No se pudo contactar al servicio local. Comprueba que está en ejecución.";
}
function displayPending() {
  const {busy,pending,fresh}=flow.snapshot;
  $("workspace").setAttribute("aria-busy",String(busy));
  $("pending").hidden=!pending; $("pending-detail").textContent=pending?.label || "";
  // Prevent separate operations while an uncertain operation is pending.
  document.querySelectorAll("#create-form button,#incidents button").forEach(b=>b.disabled=busy||!!pending||!fresh);
  $("retry").disabled=busy||!pending; $("cancel-pending").disabled=busy||!pending;
  $("refresh").disabled=busy; $("login-form").querySelector("button").disabled=busy;
}
function finish(ticket) { flow.finish(ticket);displayPending(); }
function logout(message="Sesión cerrada.") {
  epoch++; client.clear();flow.reset();user=undefined;incidents=[];truncated=false;
  $("token").value=""; $("site").value=""; $("detected").value=localStamp();
  $("workspace").hidden=true; $("login-panel").hidden=false;
  $("audit-panel").hidden=true;$("audit-events").replaceChildren();$("audit-title").textContent="Historial de auditoría";
  $("incidents").replaceChildren();$("site-options").replaceChildren();$("member-options").replaceChildren();$("identity").textContent="";$("pending-detail").textContent="";
  document.querySelectorAll(".metrics dd").forEach(node=>node.textContent="0");
  displayPending();notice(message);$("token").focus();
}
function isAuth(error) { return error instanceof ApiError && error.status===401; }
function detail(label, value) { const box=el("div");box.append(el("dt",label),el("dd",value||"—"));return box; }
function mayAct(item, action, cardEpoch) {
  const current = incidents.find(x=>x.id===item.id);
  const {busy,pending,fresh}=flow.snapshot;
  if (cardEpoch!==epoch || !current || current.version!==item.version || busy || pending || !fresh || !incidentPermissions(user,current)[action]) {
    notice("La operación ya no está disponible para esta revisión. Actualiza el listado.",true);
    return false;
  }
  return true;
}
async function showAudit(item,cardEpoch) {
  if (!mayAct(item,"audit",cardEpoch)) return;
  const ticket=flow.beginRead(false);if(!ticket)return;
  const before=epoch;displayPending();notice("");
  $("audit-panel").hidden=true;$("audit-events").replaceChildren();
  try {
    const data=await client.audit(item.id);
    if(before!==epoch)return;
    if(!Array.isArray(data.items))throw new ApiError(502,{});
    $("audit-title").textContent="Historial de auditoría · "+item.id;
    const names={"campo.hallazgo.reportado.v1":"Registrado","guardia.incidencia.asignada.v1":"Asignado","campo.hallazgo.corregido.v1":"Corrección declarada","campo.hallazgo.verificado.v1":"Verificado"};
    $("audit-events").replaceChildren(...data.items.map(e=>{
      const row=el("li");
      row.append(el("strong",names[e.eventType]||String(e.eventType||"Evento")),
        el("p","Revisión "+(e.aggregateVersion??"—")+" · "+date(e.occurredAt)+" · Actor "+(e.actorId||"—")));
      return row;
    }));
    $("audit-panel").hidden=false;$("audit-title").focus();
    notice("Historial recuperado.");
  } catch(error) {
    if(before===epoch){if(isAuth(error))logout("Sesión vencida. Inicia sesión de nuevo.");else notice(errorMessage(error),true);}
  } finally {if(before===epoch)finish(ticket);}
}
function card(item) {
  const cardEpoch=epoch;
  const root=el("article",undefined,"incident"), top=el("div",undefined,"incident-top");
  const title=el("h3",labels[item.category]||item.category);
  const badges=el("div",undefined,"badges");
  badges.append(el("span",labels[item.status]||item.status,"pill status-"+(["open","assigned","corrected","closed"].includes(item.status)?item.status:"open")));
  badges.append(el("span",labels[item.priority]||item.priority,"pill priority-"+(["low","medium","high","critical"].includes(item.priority)?item.priority:"medium")));
  top.append(title,badges);root.append(top,el("p","ID "+item.id,"incident-id"));
  const dl=el("dl");
  dl.append(detail("Sede",item.siteId),detail("Detección",date(item.detectedAt)),detail("Responsable",item.assignee),detail("Revisión",String(item.version)));
  if(item.receivedAt) dl.append(detail("Recibido por servidor",date(item.receivedAt)));
  if(item.correctedAt || item.corrector) dl.append(detail("Declaró corrección",item.corrector),detail("Corrección",date(item.correctedAt)));
  if(item.verifiedAt) dl.append(detail("Verificación",date(item.verifiedAt)));
  root.append(dl);
  const permissions=incidentPermissions(user,item);
  if(permissions.assign) {
    const form=el("form",undefined,"assign-form"), label=el("label","ID del responsable"), input=el("input");
    input.required=true;input.maxLength=128;input.value=item.assignee||"";input.placeholder="Actor autorizado";
    input.autocomplete="off";input.setAttribute("list","member-options");label.append(input);
    const submit=el("button",item.assignee?"Reasignar":"Asignar");
    form.append(label,submit);
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if(!mayAct(item,"assign",cardEpoch))return;
      const assignee=input.value.trim();
      if (!assignee) {notice("Ingresa el ID de un responsable autorizado.",true);return;}
      execute(newCommand("/incidents/"+encodeURIComponent(item.id)+"/assign",{version:item.version,assignee}),"Asignar hallazgo "+item.id);
    });
    root.append(form);
  }
  const actions=el("div",undefined,"actions incident-actions");
  if(permissions.correct) actions.append(btn("Declarar corrección","secondary",()=>{
    if(mayAct(item,"correct",cardEpoch) && confirm("¿Confirmas que realizaste la corrección? Un supervisor distinto deberá verificarla."))
      execute(newCommand("/findings/"+encodeURIComponent(item.id)+"/correct",{version:item.version,result:"corrected"}),"Declarar corrección "+item.id);
  }));
  if(permissions.verify) actions.append(btn("Verificar corrección","secondary",()=>{
    if(mayAct(item,"verify",cardEpoch) && confirm("¿Confirmas que revisaste y validaste la corrección declarada?"))
      execute(newCommand("/findings/"+encodeURIComponent(item.id)+"/verify",{version:item.version,result:"corrected"}),"Verificar hallazgo "+item.id);
  }));
  if(item.status==="corrected" && item.corrector===user.actorId)
    root.append(el("p","Pendiente de verificación por un supervisor distinto de quien corrigió.","help"));
  if(permissions.audit) actions.append(btn("Ver auditoría","secondary",()=>showAudit(item,cardEpoch)));
  if(actions.childElementCount)root.append(actions);
  return root;
}
function render() {
  if (!user) return;
  const totals=aggregate(incidents);
  for(const key of Object.keys(totals)) $(key+"-count").textContent=totals[key];
  const filter=$("filter").value;
  const visible=sortIncidents(incidents).filter(x=>filter==="all"||x.status===filter);
  $("queue-meta").textContent=visible.length+" de "+incidents.length+" registros · críticos primero"+(truncated?" · listado limitado a 200; los totales sólo reflejan registros visibles.":"");
  $("incidents").replaceChildren(...(visible.length ? visible.map(card) : [el("p","No hay incidencias para este filtro.","empty")]));
  displayPending();
}
async function refresh(sessionEpoch, ticket) {
  const data=await client.incidents();
  if(sessionEpoch !== epoch) return;
  if(!Array.isArray(data.items)) throw new ApiError(502,{});
  incidents=data.items;truncated=Boolean(data.truncated);flow.refreshed(ticket);render();
}
function upsert(incident) {
  if (!incident?.id) return;
  const existing=incidents.findIndex(x=>x.id===incident.id);
  if(existing===-1) incidents.push(incident);
  else if(Number(incident.version)>=Number(incidents[existing].version)) incidents[existing]=incident;
  render();
}
async function execute(command,label) {
  if (!user) return;
  const ticket=flow.beginCommand(command,label); if(!ticket)return;
  const before=epoch;displayPending();notice("");
  try {
    const result=await client.send(command);
    if(before!==epoch) return;
    if(!result.incident?.id) throw new ApiError(502,{});
    flow.confirmed(ticket);upsert(result.incident);
    if(command.path==="/findings") { $("detected").value=localStamp(); }
    notice("Operación confirmada: "+label+".");
    try {await refresh(before,ticket);} catch(error) {if(before===epoch) {if(isAuth(error)) logout("Sesión vencida. Inicia sesión de nuevo.");else notice("Operación confirmada, pero no se pudo actualizar el listado. Pulsa Actualizar.",true);}}
  } catch(error) {
    if(before!==epoch) return;
    if(isAuth(error)) {logout("Sesión vencida. Inicia sesión de nuevo.");return;}
    if(uncertain(error)) {
      flow.uncertain(ticket);notice("Sin confirmación. Reintenta la misma operación, sin generar un duplicado.\n"+errorMessage(error),true);
    } else {
      flow.rejected(ticket);notice(errorMessage(error)+"\nPulsa Actualizar antes de volver a enviar.",true);
      if(error.status===409 || error.status===412) {
        try {await refresh(before,ticket);if(before===epoch)notice("La revisión cambió o el comando no es válido. Se actualizó el listado; revisa antes de volver a enviar.\n"+errorMessage(error),true);}
        catch(e) {if(before===epoch){if(isAuth(e))logout("Sesión vencida. Inicia sesión de nuevo.");else notice("No se pudo recuperar la revisión. Pulsa Actualizar antes de intentar de nuevo.\n"+errorMessage(error),true);}}
      }
    }
  } finally {if(before===epoch)finish(ticket);}
}
$("login-form").addEventListener("submit",async event=>{
  event.preventDefault();const ticket=flow.beginRead();if(!ticket)return;const before=++epoch;displayPending();notice("");
  client.setToken($("token").value);$("token").value="";
  try {
    const identity=await client.me();
    if(before!==epoch)return;
    if(!identity.actorId||!identity.tenantId||!identity.role)throw new ApiError(502,{});
    user=identity;
    const results=await Promise.allSettled([client.sites(),client.members()]);
    if(before!==epoch)return;
    for(const [i, id] of ["site-options","member-options"].entries()) {
      const values=results[i].status==="fulfilled" ? results[i].value.items : [];
      $(id).replaceChildren(...(Array.isArray(values)?values.filter(x=>typeof x==="string").map(x=>{const option=el("option");option.value=x;return option;}):[]));
    }
    $("identity").textContent="Empresa "+identity.tenantId+" · "+(labels[identity.role]||identity.role)+" · Actor "+identity.actorId;
    $("create-panel").hidden=!roles.canCreate(identity.role);$("login-panel").hidden=true;$("workspace").hidden=false;
    $("detected").value=localStamp();$("filter").value="all";render();await refresh(before,ticket);if(before===epoch)notice("Sesión local iniciada.");
  } catch(error) {
    if(before===epoch) {
      if(user&&!isAuth(error))notice("Sesión iniciada, pero no se pudieron cargar incidencias. Pulsa Actualizar.",true);
      else {logout("");notice(errorMessage(error),true);}
    }
  } finally {if(before===epoch)finish(ticket);}
});
$("logout").addEventListener("click",()=>{const {pending,busy}=flow.snapshot;if(!(pending||busy)||confirm("¿Cerrar sesión sin recuperar la operación? Revisa el listado al volver."))logout();});
$("refresh").addEventListener("click",async()=>{
  if(!user)return;const ticket=flow.beginRead();if(!ticket)return;const before=epoch;displayPending();
  try {await refresh(before,ticket);if(before===epoch)notice("Listado actualizado.");} catch(e) {if(before===epoch){if(isAuth(e))logout("Sesión vencida. Inicia sesión de nuevo.");else notice(errorMessage(e),true);}}
  finally {if(before===epoch)finish(ticket);}
});
$("filter").addEventListener("change",render);
$("create-form").addEventListener("submit",event=>{
  event.preventDefault();const {busy,pending,fresh}=flow.snapshot;if(!user||!roles.canCreate(user.role)||busy||pending||!fresh)return;
  try {
    const payload=findingPayload({siteId:$("site").value,category:$("category").value,priority:$("priority").value,detectedAt:$("detected").value});
    execute(newCommand("/findings",payload),"Registrar hallazgo "+payload.id);
  } catch(error) {notice(error.message,true);}
});
$("retry").addEventListener("click",()=>{const {pending}=flow.snapshot;if(pending)execute(pending.command,pending.label);});
$("cancel-pending").addEventListener("click",()=>{
  const {pending,busy}=flow.snapshot;if(!pending||busy||!confirm("¿Descartar el reintento? La operación podría haber sido registrada. Consulta el listado antes de reenviar."))return;
  if(flow.discard()) {displayPending();$("refresh").click();}
});
$("audit-close").addEventListener("click",()=>{$("audit-panel").hidden=true;$("audit-events").replaceChildren();$("refresh").focus();});
displayPending();$("token").focus();
