import {test} from "node:test";
import assert from "node:assert/strict";
import {createClient, roles, ApiError, uncertain, newCommand, findingPayload, aggregate, sortIncidents} from "./client.mjs";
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
  assert.deepEqual(aggregate(items),{open:1,assigned:1,closed:1,critical:1});
  assert.deepEqual(sortIncidents(items).map(x=>x.id),["c","a","b"]);assert.equal(items[0].id,"a");
});