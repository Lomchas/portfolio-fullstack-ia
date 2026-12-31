import {journeys,modules,moduleById,progress} from "./manifest.mjs";
const $=id=>document.getElementById(id);
const done=new Set();
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function link(label,href,cls){const e=node("a",label,cls);e.href=href;return e;}
function update(journey,announce=false){
 const result=progress(journey,done);
 $("progress-"+journey.id).textContent=result.label;
 const bar=$("meter-"+journey.id);bar.value=result.done;bar.max=result.total;
 if(announce)$("progress-status").textContent=journey.title+": "+result.label;
}
function card(journey){
 const article=node("article",undefined,"journey "+journey.theme);article.id=journey.id;article.setAttribute("aria-labelledby","title-"+journey.id);
 const top=node("div",undefined,"journey-head"),intro=node("div");
 const title=node("h3",journey.title);title.id="title-"+journey.id;
 intro.append(node("p",journey.number+" · "+journey.label,"eyebrow"),title,node("p",journey.description,"description"));
 const meter=node("progress");meter.id="meter-"+journey.id;meter.max=journey.steps.length;meter.value=0;
 meter.setAttribute("aria-label","Progreso manual de "+journey.title);
 const status=node("p",progress(journey,done).label,"small");status.id="progress-"+journey.id;
 const meterBox=node("div",undefined,"meter-box");meterBox.append(meter,status);
 top.append(intro,meterBox);
 const dl=node("dl",undefined,"metrics");
 for(const m of journey.metrics){const item=node("div");item.append(node("dt",m.label),node("dd",m.value));dl.append(item);}
 const fixture=node("details",undefined,"fixture");fixture.append(node("summary","Datos de prueba para reproducir"),node("p",journey.setup));
 const steps=node("ol",undefined,"steps");
 for(const [i,step] of journey.steps.entries()){
   const m=moduleById(step.module),li=node("li",undefined,"step"),copy=node("div",undefined,"step-copy"),title=node("h4",step.title),eyebrow=node("span",m.name,"step-module");
   copy.append(eyebrow,title,node("p",step.instruction),node("p","Resultado esperado: "+step.expected,"expected"));
   const action=node("div",undefined,"step-action");
   action.append(link("Abrir "+m.name+" ↗",m.href,"secondary"));
   // Opening a tool in another tab keeps the guide's in-memory checklist usable.
   const appLink=action.firstChild;appLink.target="_blank";appLink.rel="noopener noreferrer";appLink.setAttribute("aria-label","Abrir "+m.name+" en otra pestaña");
   const label=node("label",undefined,"check"),checkbox=node("input");checkbox.type="checkbox";checkbox.dataset.step=journey.id+":"+i;checkbox.id="done-"+journey.id+"-"+i;
   checkbox.setAttribute("aria-label","Marcar paso "+(i+1)+": "+step.title);label.append(checkbox,node("span","Marcar realizado"));
   checkbox.addEventListener("change",()=>{if(checkbox.checked)done.add(checkbox.dataset.step);else done.delete(checkbox.dataset.step);update(journey,true);});
   action.append(label);li.append(copy,action);steps.append(li);
 }
 const evidence=node("div",undefined,"case-foot");
 evidence.append(node("p",journey.limit,"small"),link("Prueba reproducible ↗",journey.evidence.url,"evidence-link"));
 article.append(top,dl,fixture,steps,evidence);
 return article;
}
for(const j of journeys){
 const a=link(j.number+" · "+j.title,"#"+j.id,"journey-nav-link");$("journey-nav").append(a);
 $("journeys").append(card(j));
 const li=node("li"),code=node("code",j.evidence.command);li.append(link(j.title+" · prueba de integración",j.evidence.url),code);$("evidence-links").append(li);
}
for(const m of modules){const li=node("li"),a=link(m.name,m.href,"module-link");a.append(node("small",m.role));li.append(a);$("modules").append(li);}
$("reset").addEventListener("click",()=>{
 done.clear();
 document.querySelectorAll("input[data-step]").forEach(e=>{e.checked=false;});
 for(const j of journeys)update(j);
 $("progress-status").textContent="Se restablecieron las marcas manuales.";
});
