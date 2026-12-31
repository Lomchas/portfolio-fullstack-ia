import {test} from "node:test";
import assert from "node:assert/strict";
import {createClient, roles, ApiError, uncertain, newCommand, findingPayload, aggregate, sortIncidents, incidentPermissions} from "./client.mjs";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});
test("bearer lives in client closure; logout clears it; relative origin only",async()=>{
  const calls=[];const c=createClient(async(path,init)=>{calls.push({path,init});return json({tenantId:"demo-a",actorId:"operator",role:"operator"});});
  c.setToken("fixture-token");await c.me();c.clear();await c.me();
  assert.equal(calls[0].path,"/api/v1/me");assert.equal(calls[0].init.headers.get("Authorization"),"Bearer fixture-token");
  assert.notEqual(calls[1].init.headers.get("Authorization"),"Bearer fixture-token");
  assert.equal(calls[0].init.cache,"no-store");assert.equal(calls[0].init.redirect,"error");
});
test("retry keeps command body and idempotency key after network failure",async()=>{
  const calls=[];const c=createClient(async(path,init)=>{calls.push({path,init});if(calls.length===1)throw Error("lost");return json({incident:{id:"demo-id"}},201);});
  c.setToken("fixture-token");
  const command=newCommand("/findings",{id:"demo-id",siteId:"dock-1"},"fixture-command");
  await assert.rejects(c.send(command),uncertain);await c.send(command);
  assert.equal(calls[0].path,calls[1].path);assert.equal(calls[0].init.body,calls[1].init.body);
  assert.equal(calls[0].init.headers.get("Idempotency-Key"),calls[1].init.headers.get("Idempotency-Key"));
  assert.equal(JSON.parse(calls[0].init.body).tenantId,undefined);
});
test("conflicts are not uncertain; preserve error correlation and version",async()=>{
  const c=createClient(async()=>json({error:{code:"conflict",message:"conflict",currentVersion:3},correlationId:"ref-123"},409));
  await assert.rejects(c.send(newCommand("/incidents/x/assign",{version:2,assignee:"operator"})),e=>e instanceof ApiError && e.currentVersion===3 && e.correlationId==="ref-123" && !uncertain(e));
  assert.equal(uncertain(new ApiError(503,{})),true);
});
test("role controls, classification and timestamps",()=>{
  assert.equal(roles.canCreate("operator"),true);assert.equal(roles.canManage("operator"),false);assert.equal(roles.canManage("supervisor"),true);assert.equal(roles.canCreate("auditor"),false);
  const payload=findingPayload({siteId:" dock-1 ",category:"quality",priority:"high",detectedAt:"2026-12-30T15:00:00-05:00"},"id");
  assert.deepEqual(payload,{id:"id",siteId:"dock-1",category:"quality",priority:"high",detectedAt:"2026-12-30T20:00:00.000Z"});
  assert.throws(()=>findingPayload({siteId:"x",category:"fake",priority:"high",detectedAt:"bad"}));
});
test("queue counts and prioritizes active critical cases without mutating data",()=>{
  const items=[{id:"a",priority:"low",status:"open"},{id:"b",priority:"critical",status:"closed"},{id:"c",priority:"critical",status:"assigned"}];
  assert.deepEqual(aggregate(items),{open:1,assigned:1,corrected:0,closed:1,critical:1});
  assert.deepEqual(sortIncidents(items).map(x=>x.id),["c","a","b"]);assert.equal(items[0].id,"a");
});
test("separación exacta de corrección, verificación, asignación y auditoría",()=>{
  const op={role:"operator",actorId:"operator"}, sup={role:"supervisor",actorId:"supervisor"}, auditor={role:"auditor",actorId:"auditor"};
  const assigned={status:"assigned",assignee:"operator"}, corrected={...assigned,status:"corrected",corrector:"operator"};
  assert.deepEqual(incidentPermissions(op,assigned),{assign:false,correct:true,verify:false,audit:false});
  assert.deepEqual(incidentPermissions(sup,assigned),{assign:true,correct:false,verify:false,audit:true});
  assert.deepEqual(incidentPermissions(sup,corrected),{assign:false,correct:false,verify:true,audit:true});
  assert.equal(incidentPermissions(sup,{...corrected,corrector:"supervisor"}).verify,false);
  assert.equal(incidentPermissions(sup,{...corrected,corrector:null}).verify,false);
  assert.equal(incidentPermissions(sup,{status:"assigned",assignee:"supervisor"}).correct,true);
  assert.deepEqual(incidentPermissions(auditor,corrected),{assign:false,correct:false,verify:false,audit:true});
  assert.deepEqual(incidentPermissions(sup,{status:"closed",corrector:null}),{assign:false,correct:false,verify:false,audit:true});
  assert.deepEqual(aggregate([{status:"corrected",priority:"critical"}]),{open:0,assigned:0,corrected:1,closed:0,critical:1});
});
test("GET auditoría usa ruta relativa, sin tenant del cliente ni mutación",async()=>{
  const calls=[];const c=createClient(async(path,init)=>{calls.push({path,init});return json({items:[]});});
  c.setToken("fixture");await c.audit("id/extra");
  assert.equal(calls[0].path,"/api/v1/incidents/id%2Fextra/audit");
  assert.equal(calls[0].init.method,"GET");assert.equal(calls[0].init.body,undefined);
  assert.equal(calls[0].init.headers.get("Authorization"),"Bearer fixture");
});
test("GET paginado conserva cursor opaco y envía sólo filtros admitidos",async()=>{
  const calls=[], c=createClient(async(path,init)=>{calls.push({path,init});return json({items:[]});});
  await c.incidents({limit:50,cursor:"opaque+/=&",siteId:"dock-1",status:"active",priority:"critical",category:"quality",tenantId:"not-allowed"});
  const url=new URL(calls[0].path,"http://local");
  assert.equal(url.pathname,"/api/v1/incidents");
  assert.deepEqual(Object.fromEntries(url.searchParams),{limit:"50",cursor:"opaque+/=&",siteId:"dock-1",status:"active",priority:"critical",category:"quality"});
  assert.equal(calls[0].init.method,"GET");
  assert.equal(calls[0].init.body,undefined);
});
test("requiere totales y cursor coherentes; no fabrica totales de una página",async()=>{
  const {readIncidentPage}=await import("./client.mjs");
  const info={items:[{id:"one"}],nextCursor:"opaque",truncated:true,totals:{total:110,active:90,open:60,assigned:20,corrected:10,closed:20,criticalActive:50}};
  assert.equal(readIncidentPage(info),info);
  assert.throws(()=>readIncidentPage({items:[]}),ApiError);
  assert.throws(()=>readIncidentPage({...info,truncated:false}),ApiError);
  assert.throws(()=>readIncidentPage({...info,totals:{...info.totals,total:111}}),ApiError);
});
