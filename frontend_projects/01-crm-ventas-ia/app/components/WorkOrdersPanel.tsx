"use client";
import {useState} from "react";
import {useCrm} from "../lib/store";
import {previewWorkOrder,workOrdersEnvelope,type WorkDetails,type WorkPreview} from "../lib/work-orders";
import {downloadText} from "../lib/csv";
import {Btn,Card,Input,Select} from "./ui";

const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export function WorkOrdersPanel(){
 const {state,registerWorkOrder}=useCrm();
 const [quoteId,setQuoteId]=useState("");
 const [details,setDetails]=useState<WorkDetails>(()=>({acceptedDate:today(),dueDate:today(),stopName:"Demo parada 1",lat:6.24,lon:-75.57,units:1,windowStart:"09:00",windowEnd:"12:00",serviceMinutes:15}));
 const [preview,setPreview]=useState<WorkPreview>();
 const [synthetic,setSynthetic]=useState(false);
 const [selected,setSelected]=useState<string[]>([]);
 const [notice,setNotice]=useState("");
 const candidates=state.quotes.filter(q=>q.status==="aprobada"&&!state.workOrders.some(w=>w.quoteId===q.id));
 function change<K extends keyof WorkDetails>(key:K,value:WorkDetails[K]){setDetails(old=>({...old,[key]:value}));setPreview(undefined);}
 return <Card className="mt-4">
  <h2 className="text-lg font-semibold">Órdenes operativas de demostración</h2>
  <p className="text-sm text-slate-400">Planifica entregas ficticias a partir de cotizaciones aprobadas. No depende del cobro, no despacha vehículos y no confirma entregas. No introduzcas nombres, teléfonos, direcciones ni coordenadas de clientes reales.</p>
  <form className="mt-3 grid gap-3 md:grid-cols-3" onSubmit={e=>{e.preventDefault();try{if(!synthetic)throw Error("Confirma que los datos son ficticios.");setPreview(previewWorkOrder(state,quoteId,details));setNotice("");}catch(e){setPreview(undefined);setNotice((e as Error).message);}}}>
   <label className="text-sm">Cotización aprobada<Select required value={quoteId} onChange={e=>{setQuoteId(e.target.value);setPreview(undefined);}}><option value="">Seleccionar</option>{candidates.map(q=><option key={q.id} value={q.id}>{q.number}</option>)}</Select></label>
   <label className="text-sm">Fecha aceptación<Input type="date" required value={details.acceptedDate} onChange={e=>change("acceptedDate",e.target.value)}/></label>
   <label className="text-sm">Fecha entrega prevista<Input type="date" required value={details.dueDate} onChange={e=>change("dueDate",e.target.value)}/></label>
   <label className="text-sm">Etiqueta ficticia<Input required value={details.stopName} onChange={e=>change("stopName",e.target.value)} placeholder="Demo parada 1"/></label>
   <label className="text-sm">Latitud ficticia<Input type="number" step="any" min={-90} max={90} required value={Number.isFinite(details.lat)?details.lat:""} onChange={e=>change("lat",e.target.valueAsNumber)}/></label>
   <label className="text-sm">Longitud ficticia<Input type="number" step="any" min={-180} max={180} required value={Number.isFinite(details.lon)?details.lon:""} onChange={e=>change("lon",e.target.valueAsNumber)}/></label>
   <label className="text-sm">Unidades operativas<Input type="number" min={1} max={1000000} step={1} required value={Number.isFinite(details.units)?details.units:""} onChange={e=>change("units",e.target.valueAsNumber)}/></label>
   <label className="text-sm">Ventana desde (Medellín)<Input type="time" required value={details.windowStart} onChange={e=>change("windowStart",e.target.value)}/></label>
   <label className="text-sm">Ventana hasta (Medellín)<Input type="time" required value={details.windowEnd} onChange={e=>change("windowEnd",e.target.value)}/></label>
   <label className="text-sm">Servicio, minutos<Input type="number" min={0} max={720} step={1} required value={Number.isFinite(details.serviceMinutes)?details.serviceMinutes:""} onChange={e=>change("serviceMinutes",e.target.valueAsNumber)}/></label>
   <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" required checked={synthetic} onChange={e=>{setSynthetic(e.target.checked);setPreview(undefined);}}/>Confirmo datos ficticios y unidades operativas revisadas, no información de clientes.</label>
   <div><button type="submit" className="rounded border border-sky-500 px-3 py-2 text-sm">Revisar orden</button></div>
  </form>
  {preview&&<div className="mt-3 rounded border border-amber-600 p-3 text-sm"><p className="font-semibold">{preview.id} · {preview.stopName}</p><p>{preview.units} unidades · entrega {preview.dueDate} · {preview.windowStart}–{preview.windowEnd} · servicio {preview.serviceMinutes} min</p><p>Coordenadas ficticias: {preview.lat}, {preview.lon} · aceptación {preview.acceptedDate}</p><p>La cotización queda protegida; la orden no acredita envío.</p><div className="mt-2 flex gap-2"><Btn onClick={()=>{if(!confirm("¿Registrar la orden ficticia revisada? No se enviará ni despachará nada."))return;try{registerWorkOrder(preview);setPreview(undefined);setQuoteId("");setNotice("Orden registrada localmente.");}catch(e){setNotice((e as Error).message);}}}>Confirmar orden</Btn><Btn variant="ghost" onClick={()=>setPreview(undefined)}>Cancelar</Btn></div></div>}
  <p role="status" className="mt-2 text-sm text-amber-200">{notice}</p>
  {state.workOrders.length>0&&<><div className="mt-3 overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th>Elegir</th><th>Orden</th><th>Parada</th><th>Entrega</th><th>Ventana</th><th>Unidades</th></tr></thead><tbody>{state.workOrders.map(w=><tr key={w.id} className="border-t border-slate-800"><td><input type="checkbox" aria-label={"Seleccionar "+w.id} checked={selected.includes(w.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,w.id]:old.filter(id=>id!==w.id))}/></td><td>{w.id}</td><td>{w.stopName}</td><td>{w.dueDate}</td><td>{w.windowStart}–{w.windowEnd}</td><td>{w.units}</td></tr>)}</tbody></table></div><p className="mt-2 text-sm text-slate-400">Selecciona de 1 a 9 órdenes con la misma fecha de entrega para un paquete de Órbita ({selected.length} seleccionadas).</p><Btn variant="ghost" onClick={()=>{try{downloadText("crm-ordenes-orbita.json",JSON.stringify(workOrdersEnvelope(state.workOrders,selected,crypto.randomUUID(),new Date().toISOString()),null,2),"application/json");setNotice("Paquete de órdenes generado; no se enviaron datos.");}catch(e){setNotice((e as Error).message);}}}>Exportar selección a Órbita</Btn></>}
 </Card>;
}
