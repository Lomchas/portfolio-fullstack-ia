import test from "node:test";
import assert from "node:assert/strict";
import {ApiError,createClient} from "./client.mjs";
import {createInventoryPanel,createInventoryModel,proposalCommand,permissions,readSummary,reviewCommand} from "./inventory.mjs";
const site="dock-1", stock={siteId:site,sku:"SKU-01",quantity:10,revision:1};
const proposal={id:"p",siteId:site,sku:"SKU-01",status:"pending",proposedBy:"operator",version:1};
const summary={siteId:site,skuCount:3,unitsTotal:60,proposals:{pending:25,approved:2,rejected:1},movementCount:30};
const client=()=>({inventorySummary:async()=>summary,inventoryStock:async()=>({items:[stock],truncated:true}),inventoryProposals:async()=>({items:[proposal],truncated:true}),inventoryMovements:async()=>({items:[],truncated:true}),inventoryAudit:async()=>({items:[{proposalId:"p",eventId:"e"}]}),send:async()=>({proposal})});
test("scope and exact summary; role and validation guards",async()=>{
 const c=client(),operator=createInventoryModel(c,{actorId:"operator",role:"operator"},[site]);
 assert.equal(await operator.load("dock-2"),false);await operator.load();assert.equal(operator.snapshot.summary.proposals.pending,25);
 assert.equal(operator.snapshot.proposals.length,1);assert.equal(operator.snapshot.truncated.proposals,true);assert.equal(operator.snapshot.movements.length,0);
 assert.equal(permissions({role:"operator"}).propose,true);assert.equal(permissions({role:"auditor"}).propose,false);
 assert.equal(permissions({role:"supervisor",actorId:"operator"},proposal).review,false);
 assert.throws(()=>proposalCommand(stock,10,"damage"));assert.throws(()=>proposalCommand(stock,1e9+1,"damage"));
 assert.throws(()=>readSummary({...summary,siteId:"other"},site));assert.throws(()=>reviewCommand(proposal,"reject","bad"));
});
test("network uncertainty retries identical body and key, then refresh failure shows unknown",async()=>{
 const c=client(),sent=[];let failure=false;
 c.send=async cmd=>{sent.push(cmd);if(sent.length===1)throw Error("lost response");failure=true;return {proposal};};
 c.inventorySummary=async()=>{if(failure)throw Error("offline");return summary;};
 const m=createInventoryModel(c,{actorId:"operator",role:"operator"},[site]);await m.load();
 await m.propose(stock,12,"count-discrepancy");assert(m.snapshot.pending);assert.equal(m.snapshot.summary,null);
 assert.equal(await m.propose(stock,13,"damage"),false);assert.equal(sent.length,1);
 await m.retry();assert.equal(sent.length,2);assert.equal(sent[0],sent[1]);assert.equal(m.snapshot.pending,undefined);assert.equal(m.snapshot.summary,null);
 assert.equal(m.snapshot.fresh,false);failure=false;await m.load();assert.equal(m.snapshot.summary.unitsTotal,60);
});
test("supervisor conflict refresh no automatic retry; auditor only logs",async()=>{
 const c=client(),sent=[];c.send=async command=>{sent.push(command);throw new ApiError(409,{error:{message:"stale"}});};
 const supervisor=createInventoryModel(c,{actorId:"supervisor",role:"supervisor"},[site]);await supervisor.load();await supervisor.review(proposal,"approve");
 assert.equal(sent.length,1);assert.equal(supervisor.snapshot.fresh,true);assert.match(supervisor.snapshot.message,/Conflicto/);
 const auditor=createInventoryModel(c,{actorId:"auditor",role:"auditor"},[site]);await auditor.load();assert.equal(await auditor.propose(stock,11,"damage"),false);
 assert.equal(await auditor.review(proposal,"approve"),false);await auditor.showAudit(proposal);assert.equal(auditor.snapshot.auditId,"p");assert.equal(sent.length,1);
});
test("logout invalidates delayed response and clears state; client scoped URL encoding",async()=>{
 const c=client();let release;c.inventorySummary=()=>new Promise(resolve=>release=resolve);
 let renders=0;const m=createInventoryModel(c,{actorId:"operator",role:"operator"},[site],()=>renders++);
 const pending=m.load();m.clear();const count=renders;release(summary);await pending;assert.equal(m.snapshot.summary,null);assert.equal(m.snapshot.stock.length,0);assert.equal(renders,count);
 const requests=[];const api=createClient(async(path,opts)=>{requests.push([path,opts.headers.get("Authorization")]);return new Response(JSON.stringify({items:[],truncated:false}),{status:200});});
 api.setToken("fixture");await api.inventoryStock("dock&1");assert.equal(requests[0][0],"/api/v1/inventory/stock?siteId=dock%261");api.clear();await api.inventoryStock("dock&1");assert.notEqual(requests[1][1],"Bearer fixture");
});

test("inventory DOM: operator preview, supervisor approval button, auditor read-only",async()=>{
 class Node {
  constructor(tag="div"){this.tagName=tag;this.children=[];this.textContent="";this.events={};this.attrs={};this.value="";}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
  addEventListener(name,fn){this.events[name]=fn;}
  fire(name){return this.events[name]?.({preventDefault(){}});}
  focus(){}
 }
 const find=(node,p)=>p(node)?node:node.children.map(x=>find(x,p)).find(Boolean);
 const old={document:globalThis.document,confirm:globalThis.confirm};globalThis.document={createElement:t=>new Node(t),getElementById:()=>null};
 globalThis.confirm=()=>true;
 try{
  const c=client(),sent=[];c.send=async cmd=>{sent.push(cmd);return {proposal};};
  const root=new Node(),operator=createInventoryPanel(root,c,{actorId:"operator",role:"operator"},[site]);await operator.load();
  const form=find(root,x=>x.tagName==="form");assert(form);const count=find(form,x=>x.tagName==="input");count.value="13";form.fire("submit");
  await new Promise(resolve=>setImmediate(resolve));assert.equal(sent.length,1);assert.equal(JSON.parse(sent[0].body).counted,13);
  operator.clear();assert.equal(root.children.length,0);
  const supervisor=createInventoryPanel(root,c,{actorId:"supervisor",role:"supervisor"},[site]);await supervisor.load();
  const approve=find(root,x=>x.textContent==="Aprobar ajuste");assert(approve);approve.fire("click");await new Promise(resolve=>setImmediate(resolve));assert.match(sent[1].path,/approve$/);
  supervisor.clear();
  const auditor=createInventoryPanel(root,c,{actorId:"auditor",role:"auditor"},[site]);await auditor.load();
  assert(!find(root,x=>x.textContent==="Aprobar ajuste"));assert(!find(root,x=>x.tagName==="form"));assert(find(root,x=>x.textContent==="Ver auditoría"));auditor.clear();
 }finally{Object.assign(globalThis,old);}
});
