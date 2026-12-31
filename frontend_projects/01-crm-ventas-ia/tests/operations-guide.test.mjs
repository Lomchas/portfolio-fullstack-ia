import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {figures,journeys,modules,moduleById,progress,resources} from "../public/lab/operaciones/manifest.mjs";
const path=url=>fileURLToPath(new URL(url,import.meta.url));
test("guide covers nine actual module routes exactly once and three real integration fixtures",()=>{
 assert.equal(modules.length,9);assert.equal(new Set(modules.map(m=>m.id)).size,9);
 assert.equal(new Set(modules.map(m=>m.href)).size,9);
 const seen=new Set(journeys.flatMap(j=>j.steps.map(s=>s.module)));
 assert.deepEqual(seen,new Set(modules.map(m=>m.id)));
 for(const m of modules){
   assert.equal(moduleById(m.id),m);
   assert.ok(m.href.startsWith("/")&&!m.href.startsWith("//"));
   assert.ok(existsSync(path(m.href==="/"?"../app/page.tsx":"../public"+m.href)),m.id);
 }
 assert.equal(journeys.length,3);
 for(const j of journeys){
   assert.ok(j.steps.every(s=>s.title&&s.instruction&&s.expected));
   assert.ok(j.setup&&j.limit&&j.metrics.length===3);
   assert.ok(existsSync(path("../../../"+j.evidence.path)),j.id);
   assert.equal(j.evidence.command,"node --test "+j.evidence.path);
   assert.ok(j.evidence.url.endsWith(j.evidence.path));
 }
 for(const [key,href] of Object.entries(resources)){
  const u=new URL(href);assert.equal(u.protocol,"https:");assert.notEqual(u.hostname,"localhost");
  if(u.pathname.includes("/blob/main/"))assert.ok(existsSync(path("../../../"+u.pathname.split("/blob/main/")[1])),key);
 }
});
test("expected synthetic values conserve units, commercial amounts and explicit vehicle split",()=>{
 const i=figures.inventory,c=figures.collections,d=figures.dispatch;
 assert.equal(i.received-i.defective,i.counted);assert.equal(i.received-i.counted,i.need);
 assert.equal(i.proposed%i.pack,0);assert.equal(i.proposed*i.unitPrice,i.budget);assert.equal(i.need-i.proposed,i.remaining);
 assert.equal(i.fullProposed%i.pack,0);assert.equal(i.fullProposed*i.unitPrice,i.fullBudget);assert.equal(Math.max(0,i.need-i.fullProposed),i.fullRemaining);
 assert.equal(c.reviewed+c.pending,c.commercial);assert.equal(c.obligations,4);
 assert.equal(c.auto+c.manual,2);
 assert.equal(d.tripUnits.reduce((a,b)=>a+b,0),d.units);assert.ok(d.tripUnits.every(u=>u<=d.capacity));assert.ok(d.units>d.capacity);assert.equal(d.stops,3);
 assert.equal(d.tripKm.reduce((a,b)=>a+b,0),46);
 assert.deepEqual(d.waitMinutes,[0,12,13]);assert.deepEqual(d.returnTimes,["09:57","12:29"]);
 assert.deepEqual(journeys[0].metrics.map(m=>m.value),["30 → 27","3","2 / 3"]);
 assert.deepEqual(journeys[1].metrics.map(m=>m.value),["$1.190.000 COP","$357.000 COP","$833.000 COP"]);
 assert.deepEqual(journeys[2].metrics.map(m=>m.value),["7 = 5 + 2","30 + 16 km","3 de 3"]);
});
test("progress is explicit, isolated by journey and bounded to existing steps",()=>{
 const done=new Set(["recepcion:0","recepcion:3","recepcion:100","not-a-journey:0"]);
 assert.deepEqual(progress(journeys[0],done),{done:2,total:5,label:"2 de 5 pasos que marcaste"});
 assert.equal(progress(journeys[1],done).done,0);
 done.clear();assert.equal(progress(journeys[0],done).done,0);
 const html=readFileSync(path("../public/lab/operaciones/index.html"),"utf8");
 assert.match(html,/role="status" aria-live="polite"/);assert.match(html,/Saltar al contenido/);
 assert.match(html,/No es un SaaS desplegado/);assert.match(html,/no indicadores de clientes ni de sistemas en vivo/);
 assert.ok(!html.includes("127.0.0.1")&&!html.includes("localhost"));
 const css=readFileSync(path("../public/lab/operaciones/styles.css"),"utf8");
 assert.match(css,/:focus-visible/);assert.match(css,/@media\(max-width:700px\)/);
 assert.match(readFileSync(path("../app/components/Sidebar.tsx"),"utf8"),/href="\/lab\/operaciones\/index.html"/);
});

test("real guide handlers render journeys and module links; checkbox and reset update status without persistence",async()=>{
 class Element {
   constructor(tag="div"){this.tagName=tag;this.children=[];this.events={};this.attributes={};this.dataset={};this.checked=false;}
   append(...items){this.children.push(...items);}
   get firstChild(){return this.children[0];}
   setAttribute(k,v){this.attributes[k]=v;}
   addEventListener(k,fn){this.events[k]=fn;}
 }
 const ids=new Map(["journey-nav","journeys","modules","progress-status","evidence-links","reset"].map(id=>[id,new Element()]));
 const walk=node=>[node,...node.children.flatMap(walk)];
 const all=()=>Array.from(ids.values()).flatMap(walk);
 const original=globalThis.document;
 globalThis.document={getElementById:id=>ids.get(id)??all().find(el=>el.id===id),createElement:tag=>new Element(tag),querySelectorAll:()=>all().filter(el=>el.tagName==="input"&&el.dataset.step)};
 try{
  await import("../public/lab/operaciones/app.mjs");
  assert.equal(ids.get("journeys").children.length,3);assert.equal(ids.get("modules").children.length,9);
  assert.equal(ids.get("journey-nav").children.length,3);
  const cards=walk(ids.get("journeys"));
  assert.equal(cards.filter(el=>el.tagName==="input"&&el.type==="checkbox").length,11);
  const checkbox=cards.find(el=>el.dataset.step==="recepcion:0");
  checkbox.checked=true;checkbox.events.change();
  assert.equal(all().find(el=>el.id==="meter-recepcion").value,1);
  assert.match(ids.get("progress-status").textContent,/1 de 5/);
  ids.get("reset").events.click();
  assert.equal(checkbox.checked,false);assert.equal(all().find(el=>el.id==="meter-recepcion").value,0);
  assert.match(ids.get("progress-status").textContent,/restablecieron/);
  const openedApp=cards.find(el=>el.tagName==="a"&&el.href==="/lab/campo/index.html");
  assert.equal(openedApp.target,"_blank");assert.equal(openedApp.rel,"noopener noreferrer");
 }finally{globalThis.document=original;}
});
