
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createCommandState,newCommand} from "./client.mjs";

test("command gate blocks duplicates, retries exact command and requires refresh after confirmation",()=>{
  const gate=createCommandState();
  const cmd=newCommand("/findings",{id:"synthetic"},"command-id");
  assert.equal(gate.beginCommand(cmd,"Registrar"),null);
  const read=gate.beginRead();gate.refreshed(read);gate.finish(read);
  const first=gate.beginCommand(cmd,"Registrar");
  assert.ok(first);assert.equal(gate.beginCommand(cmd,"Registrar"),null);
  gate.uncertain(first);gate.finish(first);
  const other=newCommand("/findings",{id:"other"},"new-id");
  assert.equal(gate.beginCommand(other,"Otro"),null);
  const retry=gate.beginCommand(gate.snapshot.pending.command,gate.snapshot.pending.label);
  assert.equal(retry.command,cmd);
  gate.confirmed(retry);gate.finish(retry);
  assert.equal(gate.snapshot.pending,undefined);
  assert.equal(gate.beginCommand(other,"Otro"),null);
  const next=gate.beginRead();gate.refreshed(next);gate.finish(next);
  assert.ok(gate.beginCommand(other,"Otro"));
});
test("discard stays stale; logout invalidates delayed completions and clears pending",()=>{
  const gate=createCommandState(), cmd=newCommand("/findings",{id:"a"},"key");
  let read=gate.beginRead();gate.refreshed(read);gate.finish(read);
  const write=gate.beginCommand(cmd,"Registrar");gate.uncertain(write);gate.finish(write);
  assert.equal(gate.discard(),true);
  assert.equal(gate.beginCommand(cmd,"Registrar"),null);
  read=gate.beginRead();gate.refreshed(read);gate.finish(read);
  const old=gate.beginCommand(cmd,"Registrar");
  gate.reset();
  const newRead=gate.beginRead();gate.uncertain(old);gate.finish(old);gate.refreshed(old);
  assert.deepEqual(gate.snapshot,{busy:true,pending:undefined,fresh:false});
  gate.refreshed(newRead);gate.finish(newRead);
  assert.equal(gate.snapshot.fresh,true);
});
test("conflict stays blocked until authoritative refresh and stale tickets cannot reopen state",()=>{
  const gate=createCommandState(), cmd=newCommand("/incidents/id/assign",{version:1},"key");
  const read=gate.beginRead();gate.refreshed(read);gate.finish(read);
  const first=gate.beginCommand(cmd,"Asignar");gate.rejected(first);gate.finish(first);
  assert.equal(gate.beginCommand(cmd,"Asignar"),null);
  const next=gate.beginRead();gate.refreshed(next);gate.finish(next);
  assert.ok(gate.beginCommand(newCommand("/incidents/id/assign",{version:2},"key2"),"Asignar"));
});

// Minimal DOM contract; no browser package. This exercises the real app event handlers
// and fake HTTP responses, not layout, accessibility announcement, or native form validation.
class Node {
  constructor(tag="div"){this.tagName=tag;this.value="";this.textContent="";this.hidden=false;this.disabled=false;this.events={};this.children=[];this.attrs={};}
  get childElementCount(){return this.children.length;}
  append(...x){this.children.push(...x);}
  replaceChildren(...x){this.children=x;}
  addEventListener(name,fn){this.events[name]=fn;}
  setAttribute(k,v){this.attrs[k]=v;}
  querySelector(){return this.button??=new Node("button");}
  focus(){this.focused=true;}
  click(){if(!this.disabled)return this.fire("click");}
  fire(name){return this.events[name]?.({preventDefault(){}});}
}
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const queue=(items,extra={})=>{
  const count=status=>items.filter(x=>x.status===status).length;
  return {items,truncated:false,nextCursor:null,totals:{total:items.length,active:items.length-count("closed"),open:count("open"),assigned:count("assigned"),corrected:count("corrected"),closed:count("closed"),criticalActive:items.filter(x=>x.priority==="critical"&&x.status!=="closed").length},...extra};
};
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});
test("actual UI: double submit, uncertain retry, refresh failure, logout and access status",async()=>{
  const nodes=new Map(), get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
  const formButton=get("create-form").querySelector("button");
  const globals={document:globalThis.document,fetch:globalThis.fetch,confirm:globalThis.confirm};
  globalThis.document={getElementById:get,createElement:tag=>new Node(tag),querySelectorAll:s=>s===".metrics dd"?["open","assigned","corrected","closed","critical"].map(x=>get(x+"-count")):[formButton]};
  globalThis.confirm=()=>true;
  let posts=[], rejectFirst, releaseLast, queueFail=false, holdLast=false, activeToken="fixture-token";
  globalThis.fetch=async(path,init)=>{
    if(path.endsWith("/me"))return response({actorId:"operator",tenantId:"demo-a",role:"operator"});
    if(path.endsWith("/sites"))return response({items:["dock-1"]});
    if(path.endsWith("/members"))return response({items:["operator"]});
    if(path.startsWith("/api/v1/incidents?")){if(queueFail)throw Error("offline");return response(queue([]));}
    if(init.method==="POST"){
      posts.push({path,body:init.body,key:init.headers.get("Idempotency-Key"),auth:init.headers.get("Authorization")});
      if(posts.length===1)return new Promise((_,rej)=>{rejectFirst=rej;});
      if(holdLast)return new Promise(res=>{releaseLast=res;});
      queueFail=true;
      return response({incident:{id:"fixture",siteId:"dock-1",category:"quality",priority:"high",status:"open",version:1}},201);
    }
    throw Error("unexpected path");
  };
  try{
    const clientSrc=await readFile(new URL("./client.mjs",import.meta.url),"utf8");
    const appSrc=await readFile(new URL("./app.mjs",import.meta.url),"utf8");
    const dataURL=src=>"data:text/javascript;base64,"+Buffer.from(src).toString("base64");
    await import(dataURL(appSrc.replace('"./client.mjs"',JSON.stringify(dataURL(clientSrc)))));
    get("token").value=activeToken;
    await get("login-form").fire("submit");
    assert.equal(get("workspace").hidden,false);assert.equal(formButton.disabled,false);
    assert.equal(get("token").value,"");
    get("site").value="dock-1";get("category").value="quality";get("priority").value="high";get("detected").value="2026-12-30T12:00";
    get("create-form").fire("submit");get("create-form").fire("submit");
    assert.equal(posts.length,1);assert.equal(formButton.disabled,true);
    assert.equal(get("workspace").attrs["aria-busy"],"true");
    rejectFirst(Error("response lost"));await turn();await turn();
    assert.equal(get("pending").hidden,false);assert.equal(get("retry").disabled,false);
    assert.match(get("error-notice").textContent,/Sin confirmación/);
    get("create-form").fire("submit");assert.equal(posts.length,1);
    get("retry").click();await turn();await turn();
    assert.equal(posts.length,2);assert.deepEqual(posts[0],posts[1]);
    assert.equal(get("pending").hidden,true);assert.equal(formButton.disabled,true);
    assert.match(get("error-notice").textContent,/Operación confirmada/);
    queueFail=false;await get("refresh").click();assert.equal(formButton.disabled,false);
    holdLast=true;get("create-form").fire("submit");assert.equal(posts.length,3);
    get("logout").click();assert.equal(get("workspace").hidden,true);assert.equal(get("pending").hidden,true);
    releaseLast(response({incident:{id:"late",status:"open",version:1}},201));await turn();await turn();
    assert.equal(get("workspace").hidden,true);assert.equal(get("incidents").children.length,0);
    assert.equal(get("token").value,"");assert.equal(get("notice").textContent,"Sesión cerrada.");
  }finally{Object.assign(globalThis,globals);}
});

test("UI actual: actor asignado declara, reintenta exactamente, supervisor distinto verifica; auditor lee",async()=>{
  const nodes=new Map(), get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
  const traverse=(node,pred)=>[...(pred(node)?[node]:[]),...(node.children||[]).flatMap(n=>traverse(n,pred))];
  const buttons=()=>traverse(get("incidents"),n=>n.tagName==="button");
  const action=text=>buttons().find(n=>n.textContent===text);
  const formButton=get("create-form").querySelector("button");
  const globals={document:globalThis.document,fetch:globalThis.fetch,confirm:globalThis.confirm};
  globalThis.document={getElementById:get,createElement:tag=>new Node(tag),querySelectorAll:s=>s===".metrics dd"?["open","assigned","corrected","closed","critical"].map(x=>get(x+"-count")):[formButton,...buttons()]};
  globalThis.confirm=()=>true;
  let item={id:"fixed-id",siteId:"dock-1",category:"quality",priority:"critical",status:"assigned",version:2,assignee:"operator"}, posts=[], auditReads=0, lost=true;
  const events=[{eventType:"campo.hallazgo.corregido.v1",aggregateVersion:3,occurredAt:"2026-12-30T15:00:00Z",actorId:"operator"}];
  globalThis.fetch=async(path,init)=>{
    const actor=init.headers.get("Authorization").replace("Bearer ","");
    const role=actor==="operator"?"operator":actor==="auditor"?"auditor":"supervisor";
    if(path.endsWith("/me"))return response({actorId:actor,tenantId:"demo-a",role});
    if(path.endsWith("/sites"))return response({items:["dock-1"]});
    if(path.endsWith("/members"))return response({items:["operator","supervisor"]});
    if(path.startsWith("/api/v1/incidents?"))return response(queue([item].filter(x=>{const status=new URL(path,"http://local").searchParams.get("status");return status==="all"||status===x.status;})));
    if(path.endsWith("/audit")){auditReads++;return response({items:events});}
    if(init.method==="POST"){
      posts.push({path,key:init.headers.get("Idempotency-Key"),body:init.body,actor});
      if(path.endsWith("/correct")){
        assert.equal(actor,"operator");assert.deepEqual(JSON.parse(init.body),{version:2,result:"corrected"});
        item={...item,status:"corrected",version:3,corrector:actor,correctedAt:"2026-12-30T15:00:00Z"};
        if(lost){lost=false;throw Error("response lost after commit");}
        return response({incident:item});
      }
      if(path.endsWith("/verify")){
        assert.equal(actor,"supervisor");assert.deepEqual(JSON.parse(init.body),{version:3,result:"corrected"});
        item={...item,status:"closed",version:4,verifiedAt:"2026-12-30T16:00:00Z"};
        return response({incident:item});
      }
    }
    throw Error("unexpected path "+path);
  };
  const login=async actor=>{get("token").value=actor;await get("login-form").fire("submit");};
  const logout=()=>get("logout").click();
  const settle=async()=>{await turn();await turn();};
  try{
    const clientSrc=await readFile(new URL("./client.mjs",import.meta.url),"utf8");
    const appSrc=await readFile(new URL("./app.mjs",import.meta.url),"utf8");
    const dataURL=src=>"data:text/javascript;base64,"+Buffer.from(src).toString("base64");
    await import(dataURL(appSrc.replace('"./client.mjs"',JSON.stringify(dataURL(clientSrc)))+"\n// correction-flow"));
    await login("supervisor");
    assert.ok(action("Reasignar"));assert.equal(action("Verificar corrección"),undefined);assert.equal(action("Declarar corrección"),undefined);logout();
    await login("operator");
    assert.ok(action("Declarar corrección"));assert.equal(action("Verificar corrección"),undefined);
    const stale=action("Declarar corrección");stale.click();stale.fire("click");await settle();
    assert.equal(posts.length,1);assert.equal(get("pending").hidden,false);
    get("retry").click();await settle();
    assert.deepEqual(posts[0],posts[1]);assert.equal(get("corrected-count").textContent,1);
    assert.equal(get("critical-count").textContent,1);assert.equal(action("Declarar corrección"),undefined);
    assert.equal(action("Verificar corrección"),undefined);logout();
    // Un supervisor que haya corregido por sí mismo no verifica.
    item={...item,corrector:"supervisor"};await login("supervisor");assert.equal(action("Verificar corrección"),undefined);assert.equal(action("Reasignar"),undefined);logout();
    item={...item,corrector:"operator"};await login("supervisor");assert.ok(action("Verificar corrección"));assert.equal(action("Reasignar"),undefined);
    get("filter").value="corrected";await get("filter").fire("change");assert.ok(action("Verificar corrección"));
    action("Ver auditoría").click();await settle();assert.equal(auditReads,1);assert.equal(get("audit-panel").hidden,false);assert.equal(get("audit-events").children[0].children[0].textContent,"Corrección declarada");
    action("Verificar corrección").click();await settle();assert.equal(posts.length,3);assert.equal(get("closed-count").textContent,0);assert.equal(get("corrected-count").textContent,0);get("filter").value="all";await get("filter").fire("change");assert.equal(get("closed-count").textContent,1);
    assert.equal(action("Verificar corrección"),undefined);logout();
    assert.equal(get("audit-panel").hidden,true);assert.equal(get("audit-events").children.length,0);
    await login("auditor");assert.ok(action("Ver auditoría"));assert.equal(action("Verificar corrección"),undefined);assert.equal(action("Reasignar"),undefined);
    assert.equal(get("create-panel").hidden,true);
  }finally{Object.assign(globalThis,globals);}
});

test("UI paginada usa KPI servidor, respeta orden y filtros, recupera cursor, refresca mutación y bloquea tarjeta obsoleta",async()=>{
  const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
  const traverse=(node,pred)=>[...(pred(node)?[node]:[]),...(node.children||[]).flatMap(n=>traverse(n,pred))];
  const buttons=()=>traverse(get("incidents"),n=>n.tagName==="button");
  const audit=()=>buttons().find(n=>n.textContent==="Ver auditoría");
  const formButton=get("create-form").querySelector("button");
  const globals={document:globalThis.document,fetch:globalThis.fetch,confirm:globalThis.confirm};
  globalThis.document={getElementById:get,createElement:tag=>new Node(tag),querySelectorAll:s=>s===".metrics dd"?["open","assigned","corrected","closed","critical"].map(x=>get(x+"-count")):[formButton,...buttons()]};
  globalThis.confirm=()=>true;
  const rows=[{id:"newest",siteId:"dock-1",category:"quality",priority:"critical",status:"open",version:1,receivedAt:"2026-12-30T20:00:00Z"}, {id:"older",siteId:"dock-1",category:"quality",priority:"critical",status:"open",version:1,receivedAt:"2026-12-30T10:00:00Z"}];
  const another={...rows[0],id:"page-two"};
  let reads=[],posts=0,auditReads=0,cursorFailure=0,offline=false;
  const totals={total:105,active:101,open:100,assigned:1,corrected:0,closed:4,criticalActive:100};
  globalThis.fetch=async(path,init)=>{
    if(path.endsWith("/me"))return response({actorId:"supervisor",tenantId:"demo-a",role:"supervisor"});
    if(path.endsWith("/sites"))return response({items:["dock-1"]});
    if(path.endsWith("/members"))return response({items:["supervisor"]});
    if(path.endsWith("/audit")){auditReads++;return response({items:[]});}
    if(init.method==="POST"){posts++;return response({incident:{...rows[0],id:"created"}},201);}
    const q=Object.fromEntries(new URL(path,"http://local").searchParams);reads.push(q);
    if(offline)throw Error("offline");
    if(q.cursor&&cursorFailure)return response({error:{message:"cursor rejected"}},cursorFailure);
    return response(queue(q.cursor?[another]:rows,{totals,truncated:!q.cursor,nextCursor:q.cursor?null:"opaque+/=&"}));
  };
  try{
    const clientSrc=await readFile(new URL("./client.mjs",import.meta.url),"utf8"),appSrc=await readFile(new URL("./app.mjs",import.meta.url),"utf8");
    const dataURL=src=>"data:text/javascript;base64,"+Buffer.from(src).toString("base64");
    await import(dataURL(appSrc.replace('"./client.mjs"',JSON.stringify(dataURL(clientSrc)))+"\n// pagination-flow"));
    get("token").value="fixture";await get("login-form").fire("submit");
    assert.deepEqual(reads[0],{limit:"50",status:"all"});
    assert.equal(get("open-count").textContent,100);
    assert.match(get("queue-meta").textContent,/2 mostradas · 105 coincidencias/);
    assert.match(get("incidents").children[0].children[1].textContent,/newest/);
    const stale=audit();
    await get("next-page").click();
    assert.equal(reads.at(-1).cursor,"opaque+/=&");assert.match(get("queue-meta").textContent,/Página 2/);
    assert.equal(get("open-count").textContent,100);assert.equal(get("next-page").disabled,true);
    stale.fire("click");assert.equal(auditReads,0);
    get("filter").value="active";get("filter-site").value="dock-1";get("filter-priority").value="critical";get("filter-category").value="quality";
    await get("filter-category").fire("change");
    assert.deepEqual(reads.at(-1),{limit:"50",siteId:"dock-1",status:"active",priority:"critical",category:"quality"});
    assert.match(get("queue-meta").textContent,/Página 1/);
    for (const status of [400,409]) {
      cursorFailure=status;await get("next-page").click();assert.equal(reads.at(-2).cursor,"opaque+/=&");assert.equal(reads.at(-1).cursor,undefined);
      assert.match(get("error-notice").textContent,/cursor dejó de ser válido/);
      assert.equal(get("next-page").disabled,false);
    }
    cursorFailure=0;await get("next-page").click();
    get("site").value="dock-1";get("category").value="quality";get("priority").value="high";get("detected").value="2026-12-30T12:00";
    get("create-form").fire("submit");await turn();await turn();
    assert.equal(posts,1);assert.equal(reads.at(-1).cursor,undefined);assert.match(get("queue-meta").textContent,/Página 1/);
    offline=true;await get("next-page").click();assert.equal(get("open-count").textContent,"—");assert.equal(get("queue-stale").hidden,false);
    assert.equal(formButton.disabled,true);assert.equal(get("next-page").disabled,true);
    offline=false;await get("refresh").click();assert.equal(formButton.disabled,false);assert.equal(get("open-count").textContent,100);
  }finally{Object.assign(globalThis,globals);}
});
