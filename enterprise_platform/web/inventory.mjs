import {ApiError,uncertain,newCommand,createCommandState} from "./client.mjs";
const safe=x=>Number.isSafeInteger(x)&&x>=0;
const reasons={"count-discrepancy":"Diferencia de conteo","damage":"Daño","entry-correction":"Corrección de entrada","stale-count":"Conteo desactualizado","invalid-count":"Conteo inválido","insufficient-evidence":"Evidencia insuficiente"};
const statuses={pending:"Pendiente",approved:"Aprobada",rejected:"Rechazada"};
export function permissions(user,proposal={}) {
 return {propose:user?.role==="operator",review:user?.role==="supervisor"&&proposal.status==="pending"&&proposal.proposedBy!==user.actorId,
 audit:["supervisor","auditor"].includes(user?.role)};
}
export function proposalCommand(stock,counted,reason,id=crypto.randomUUID(),key=crypto.randomUUID()){
 if(!stock||!stock.siteId||!stock.sku||!safe(stock.quantity)||stock.quantity>1e9||!safe(stock.revision)||stock.revision<1||stock.revision>2147483647||!safe(counted)||counted>1e9||counted===stock.quantity||
 !["count-discrepancy","damage","entry-correction"].includes(reason))throw Error("Revisa conteo entero distinto del saldo y motivo.");
 return newCommand("/inventory/proposals",{id,siteId:stock.siteId,sku:stock.sku,expectedStock:stock.quantity,expectedRevision:stock.revision,counted,reason},key);
}
export function reviewCommand(proposal,action,reason,key=crypto.randomUUID()){
 if(!proposal?.id||!safe(proposal.version)||proposal.status!=="pending"||!["approve","reject"].includes(action))throw Error("Propuesta no disponible.");
 if(action==="reject"&&!["stale-count","invalid-count","insufficient-evidence"].includes(reason))throw Error("Elige motivo de rechazo.");
 return newCommand("/inventory/proposals/"+encodeURIComponent(proposal.id)+"/"+action,{version:proposal.version,...(action==="reject"?{reason}:{})},key);
}
export function readSummary(value,siteId){
 if(!value||value.siteId!==siteId||!safe(value.skuCount)||!safe(value.unitsTotal)||!safe(value.movementCount)||
 !["pending","approved","rejected"].every(k=>safe(value.proposals?.[k])))throw new ApiError(502,{});
 return value;
}
function scopedList(data,siteId){
 if(!Array.isArray(data?.items)||typeof data.truncated!=="boolean"||data.items.some(x=>!x||x.siteId!==siteId))throw new ApiError(502,{});
 return data;
}
export function createInventoryModel(client,user,sites,onChange=()=>{},onAuth=()=>{}){
 const allowed=[...new Set(sites.filter(x=>typeof x==="string"&&x))], flow=createCommandState();
 let active=true,siteId=allowed[0]||"",summary=null,stock=[],proposals=[],movements=[],truncated={},audit=[],auditId="",message="",error=false;
 const view=()=>({siteId,sites:allowed,summary:flow.snapshot.fresh?summary:null,stock,proposals,movements,truncated,audit,auditId,message,error,...flow.snapshot});
 const emit=()=>{if(active)onChange(view());};
 const note=(text,bad=false)=>{message=text;error=bad;emit();};
 const clearData=()=>{summary=null;stock=[];proposals=[];movements=[];truncated={};audit=[];auditId="";};
 const messageOf=e=>e instanceof ApiError?e.message+(e.correlationId?" · Referencia: "+e.correlationId:""):"No se pudo contactar al servicio local.";
 const auth=e=>{if(e instanceof ApiError&&e.status===401){onAuth();return true;}return false;};
 async function refreshWithin(ticket){
  const selected=siteId;
  const [totals,s,p,m]=await Promise.all([client.inventorySummary(selected),client.inventoryStock(selected),client.inventoryProposals(selected),permissions(user).audit?client.inventoryMovements(selected):Promise.resolve({items:[],truncated:false})]);
  if(!active||siteId!==selected)return;
  const a=readSummary(totals,selected),b=scopedList(s,selected),c=scopedList(p,selected),d=scopedList(m,selected);
  summary=a;stock=b.items;proposals=c.items;movements=d.items;truncated={stock:b.truncated,proposals:c.truncated,movements:d.truncated};
  flow.refreshed(ticket);emit();
 }
 async function load(next=siteId){
  if(!active||flow.snapshot.pending||!allowed.includes(next))return false;
  const ticket=flow.beginRead();if(!ticket)return false;
  siteId=next;clearData();message="Consultando sede…";error=false;emit();
  try{await refreshWithin(ticket);if(active)note("Sede actualizada. Las listas pueden estar limitadas; los totales son del servidor.");return true;}
  catch(e){if(active&&!auth(e))note(messageOf(e)+" Actualiza antes de operar.",true);return false;}
  finally{if(active){flow.finish(ticket);emit();}}
 }
 async function execute(command,label){
  if(!active)return false;
  const ticket=flow.beginCommand(command,label);if(!ticket)return false;
  clearData();note("Enviando "+label+"…");
  try{
   const result=await client.send(command);
   if(!active)return false;
   if(!result?.proposal?.id)throw new ApiError(502,{});
   flow.confirmed(ticket);note("Operación confirmada.");
   try{await refreshWithin(ticket);}catch(e){if(active&&!auth(e))note("Operación confirmada; consulta falló. Pulsa Actualizar.",true);}
   return true;
  }catch(e){
   if(!active)return false;
   if(auth(e))return false;
   if(uncertain(e)){flow.uncertain(ticket);note("Sin confirmación. Reintenta exactamente la misma operación. "+messageOf(e),true);}
   else{flow.rejected(ticket);note(messageOf(e)+" Actualiza antes de operar.",true);if(e.status===409||e.status===412){
      try{await refreshWithin(ticket);if(active)note("Conflicto: se actualizaron las revisiones. Revisa antes de volver a enviar. "+messageOf(e),true);}
      catch(refreshError){if(active&&!auth(refreshError))note("Conflicto y actualización fallida. Pulsa Actualizar.",true);}
   }}
   return false;
  }finally{if(active){flow.finish(ticket);emit();}}
 }
 function propose(item,counted,reason){
  if(!permissions(user).propose||!flow.snapshot.fresh||item.siteId!==siteId||!stock.some(x=>x.siteId===siteId&&x.sku===item.sku&&x.revision===item.revision&&x.quantity===item.quantity))return Promise.resolve(false);
  return execute(proposalCommand(item,counted,reason),"propuesta "+item.sku);
 }
 function review(item,action,reason){
  if(!permissions(user,item).review||!flow.snapshot.fresh||item.siteId!==siteId||!proposals.some(x=>x.id===item.id&&x.version===item.version&&x.status==="pending"))return Promise.resolve(false);
  return execute(reviewCommand(item,action,reason),action==="approve"?"aprobación":"rechazo");
 }
 async function showAudit(item){
  if(!active||!flow.snapshot.fresh||flow.snapshot.pending||!permissions(user).audit||!proposals.some(x=>x.id===item.id&&x.version===item.version))return;
  const ticket=flow.beginRead(false);if(!ticket)return; audit=[];auditId="";emit();
  try{const data=await client.inventoryAudit(item.id);if(!active)return;if(!Array.isArray(data?.items)||data.items.some(x=>x.proposalId!==item.id))throw new ApiError(502,{});audit=data.items;auditId=item.id;note("Auditoría recuperada.");}
  catch(e){if(active&&!auth(e))note(messageOf(e),true);}
  finally{if(active){flow.finish(ticket);emit();}}
 }
 return {get snapshot(){return view();},load,propose,review,showAudit,
  retry(){const p=flow.snapshot.pending;return p?execute(p.command,p.label):Promise.resolve(false);},
  discard(){if(flow.discard())return load();return Promise.resolve(false);},
  clear(){active=false;flow.reset();clearData();siteId="";allowed.length=0;message="";error=false;}
 };
}

const element=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const button=(text,handler,disabled=false,cls="secondary")=>{const b=element("button",text,cls);b.type="button";b.disabled=disabled;b.addEventListener("click",handler);return b;};
function field(name,node){const l=element("label",name);l.append(node);return l;}
function select(options,value){const s=element("select");for(const [key,label] of options){const o=element("option",label);o.value=key;s.append(o);}s.value=value;return s;}
function detail(label,value){const d=element("div");d.append(element("dt",label),element("dd",value??"—"));return d;}
function metrics(s){
 const dl=element("dl",undefined,"inventory-metrics");
 for(const [name,n] of [["SKU",s?.skuCount],["Unidades",s?.unitsTotal],["Pendientes",s?.proposals?.pending],["Aprobadas",s?.proposals?.approved],["Rechazadas",s?.proposals?.rejected],["Movimientos",s?.movementCount]]){
  const box=element("div",undefined,"card");box.append(element("dt",name),element("dd",n??"—"));dl.append(box);
 }
 return dl;
}
function list(title,items,truncated,create){
 const section=element("section",undefined,"card inventory-list");section.append(element("h3",title));
 if(truncated)section.append(element("p","Lista limitada por el servidor. Los indicadores corresponden al ámbito completo.","help"));
 if(!items.length)section.append(element("p","Sin registros visibles.","help"));else section.append(...items.map(create));
 return section;
}
export function createInventoryPanel(root,client,user,sites,{onAuth=()=>{},onState=()=>{}}={}){
 let model;
 function render(v){
  onState(v);
  root.replaceChildren();root.setAttribute("aria-busy",String(v.busy));
  const heading=element("div",undefined,"inventory-heading");
  const text=element("div");text.append(element("p","INVENTARIO · PILOTO LOCAL","eyebrow"),element("h2","Existencias y ajustes"),element("p","Sólo datos sintéticos; los conteos proponen diferencias, la aprobación de otro actor modifica existencias.","help"));
  const scope=select(v.sites.map(x=>[x,x]),v.siteId);scope.disabled=v.busy||!!v.pending;scope.addEventListener("change",()=>model.load(scope.value));
  heading.append(text,field("Sede autorizada",scope),button("Actualizar",()=>model.load(),v.busy||!!v.pending||!v.siteId));root.append(heading);
  if(!v.siteId)root.append(element("p","No hay sede autorizada disponible. Cierra sesión y revisa el acceso.","help"));
  root.append(metrics(v.summary));
  if(!v.fresh)root.append(element("p","Indicadores desconocidos; consulta el servidor antes de operar.","help"));
  const status=element("p",v.message,"inventory-status");status.setAttribute("role",v.error?"alert":"status");status.setAttribute("aria-live",v.error?"assertive":"polite");root.append(status);
  if(v.pending){
   const box=element("section",undefined,"card pending");box.append(element("h3","Operación sin confirmación"),element("p",v.pending.label),element("p","Se conserva exactamente la clave y cuerpo del comando hasta resolverlo.","help"),
    button("Reintentar exactamente",()=>model.retry(),v.busy,""),button("Descartar y actualizar",()=>{if(confirm("¿Descartar el reintento? Puede haber sido registrado; consulta el servidor."))model.discard();},v.busy));
   root.append(box);
  }
  if(!v.fresh)return;
  const grid=element("div",undefined,"inventory-grid");
  grid.append(list("Existencias",v.stock,v.truncated.stock,item=>{
   const box=element("article",undefined,"inventory-entry");box.append(element("h4",item.sku));
   const facts=element("dl",undefined,"inventory-facts");facts.append(detail("Cantidad",item.quantity),detail("Revisión",item.revision));box.append(facts);
   if(permissions(user).propose){
    const form=element("form",undefined,"inventory-form"),count=element("input");count.type="number";count.min="0";count.max="1000000000";count.step="1";count.value=String(item.quantity);count.required=true;
    const reason=select([["count-discrepancy",reasons["count-discrepancy"]],["damage",reasons.damage],["entry-correction",reasons["entry-correction"]]],"count-discrepancy");
    const submit=element("button","Revisar propuesta");submit.disabled=v.busy||!!v.pending;form.append(field("Cantidad contada",count),field("Motivo",reason),submit);
    form.addEventListener("submit",event=>{event.preventDefault();try{
      const n=Number(count.value);if(count.value.trim()==="")throw Error("Indica la cantidad.");
      proposalCommand(item,n,reason.value);
      if(confirm(item.sku+" · saldo "+item.quantity+" → conteo "+n+" · diferencia "+(n-item.quantity)+" · "+reasons[reason.value]+". ¿Registrar propuesta? No modifica existencias."))model.propose(item,n,reason.value);
    }catch(e){status.textContent=e.message;status.setAttribute("role","alert");}});
    box.append(form);
   }
   return box;
  }));
  grid.append(list("Propuestas",v.proposals,v.truncated.proposals,item=>{
   const box=element("article",undefined,"inventory-entry");box.append(element("h4",item.sku+" · "+(statuses[item.status]||item.status)),element("p",item.id,"incident-id"));
   const facts=element("dl",undefined,"inventory-facts");facts.append(detail("Esperado",item.expectedStock),detail("Contado",item.counted),detail("Diferencia",item.delta),detail("Autor",item.proposedBy),detail("Motivo",reasons[item.reason]||item.reason),detail("Revisión de saldo",item.expectedRevision),detail("Revisión propuesta",item.version));
   if(item.reviewedBy)facts.append(detail("Revisado por",item.reviewedBy),detail("Rechazo",reasons[item.rejectionReason]||item.rejectionReason));
   box.append(facts);const p=permissions(user,item);
   if(p.review){
    box.append(button("Aprobar ajuste",()=>{if(confirm("¿Aprobar ajuste "+item.sku+" de "+item.delta+" unidades? El servidor comprobará versión y saldo."))model.review(item,"approve");},v.busy||!!v.pending,""));
    const reject=select([["stale-count",reasons["stale-count"]],["invalid-count",reasons["invalid-count"]],["insufficient-evidence",reasons["insufficient-evidence"]]],"stale-count");
    box.append(field("Motivo de rechazo",reject),button("Rechazar propuesta",()=>{if(confirm("¿Rechazar la propuesta sin ajustar el saldo?"))model.review(item,"reject",reject.value);},v.busy||!!v.pending));
   }
   if(p.audit)box.append(button("Ver auditoría",async()=>{await model.showAudit(item);document.getElementById("inventory-audit-title")?.focus();},v.busy||!!v.pending));
   return box;
  }));
  root.append(grid);
  if(permissions(user).audit)root.append(list("Movimientos",v.movements,v.truncated.movements,item=>{
   const row=element("article",undefined,"inventory-entry");row.append(element("h4",item.sku+" · "+item.before+" → "+item.after),element("p","Diferencia "+item.delta+" · "+item.actorId+" · "+item.occurredAt,"help"),element("p","Propuesta "+item.proposalId+" · revisión "+item.revisionBefore+" → "+item.revisionAfter,"help"));return row;
  }));
  if(v.auditId){
   const section=element("section",undefined,"card inventory-list"),title=element("h3","Auditoría · "+v.auditId);title.id="inventory-audit-title";title.tabIndex=-1;
   section.append(title,...v.audit.map(item=>{const row=element("article",undefined,"inventory-entry");row.append(element("h4",item.eventType),element("p","Versión "+item.version+" · actor "+item.actorId+" · "+item.occurredAt,"help"),element("p","Correlación "+item.correlationId,"help"));return row;}));root.append(section);
  }
 }
 model=createInventoryModel(client,user,sites,render,onAuth);
 render(model.snapshot);
 return {get snapshot(){return model.snapshot;},load:()=>model.load(),clear(){model.clear();root.replaceChildren();root.removeAttribute("aria-busy");}};
}
