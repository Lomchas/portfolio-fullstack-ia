"use client";
import { createContext, useContext, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { addWorkOrder, type WorkOrder, type WorkPreview } from "./work-orders";
import { addReceivable, type Receivable } from "./receivables";
import type { Activity, AppSettings, Lead, Pipeline, Quote, User } from "./types";
import { seedPipelines, seedSettings, seedUsers } from "./seed";
import { seedLeads } from "./seed-leads";
import { seedLeads2 } from "./seed-leads2";
import { seedActivities, seedQuotes } from "./seed-misc";
import { readCrmStorage, writeCrmStorage, serializeCrm, storedShape, shouldPersist, completeBackup, restoreCrmStorage } from "./persistence";

export interface CrmState {
  users: User[];
  pipelines: Pipeline[];
  leads: Lead[];
  activities: Activity[];
  quotes: Quote[];
  receivables: Receivable[];
  workOrders: WorkOrder[];
  settings: AppSettings;
  hydrated: boolean;
}

type Action =
  | { type: "HYDRATE"; state: CrmState }
  | { type: "ADD_LEAD"; lead: Lead }
  | { type: "UPDATE_LEAD"; lead: Lead }
  | { type: "DELETE_LEAD"; id: string }
  | { type: "MOVE_LEAD"; id: string; stageId: string }
  | { type: "ADD_ACTIVITY"; activity: Activity }
  | { type: "TOGGLE_ACTIVITY"; id: string }
  | { type: "DELETE_ACTIVITY"; id: string }
  | { type: "ADD_QUOTE"; quote: Quote }
  | { type: "UPDATE_QUOTE"; quote: Quote }
  | { type: "DELETE_QUOTE"; id: string }
  | { type: "SET_PIPELINES"; pipelines: Pipeline[] }
  | { type: "SET_SETTINGS"; settings: AppSettings }
  | { type: "RESET_DEMO" };

function initialState(): CrmState {
  return {
    users: seedUsers,
    pipelines: seedPipelines,
    leads: [...seedLeads, ...seedLeads2],
    activities: seedActivities,
    quotes: seedQuotes,
    receivables: [],
    workOrders: [],
    settings: seedSettings,
    hydrated: false
  };
}

function sanitize(raw: unknown): CrmState | null {
  if (!storedShape(raw)) return null;
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<CrmState>;
  if (!Array.isArray(r.leads) || !Array.isArray(r.pipelines) || !Array.isArray(r.users)) return null;
  const base = initialState();
  const users = r.users.length ? r.users : base.users;
  const pipelines = r.pipelines.length ? r.pipelines : base.pipelines;
  const settings: AppSettings = { ...base.settings, ...(r.settings ?? {}) };
  if (!pipelines.some((p) => p.id === settings.activePipelineId)) settings.activePipelineId = pipelines[0].id;
  if (!users.some((u) => u.id === settings.activeUserId)) {
    settings.activeUserId = users[0].id;
    settings.activeRole = users[0].role;
  }
  return {
    users,
    pipelines,
    leads: r.leads,
    activities: Array.isArray(r.activities) ? r.activities : [],
    quotes: Array.isArray(r.quotes) ? r.quotes : [],
    receivables: Array.isArray(r.receivables) ? r.receivables : [],
    workOrders: Array.isArray(r.workOrders) ? r.workOrders : [],
    settings,
    hydrated: true
  };
}

function reducer(state: CrmState, action: Action): CrmState {
  switch (action.type) {
    case "HYDRATE":
      return { ...action.state, hydrated: true };
    case "ADD_LEAD":
      return { ...state, leads: [action.lead, ...state.leads] };
    case "UPDATE_LEAD":
      return { ...state, leads: state.leads.map((l) => (l.id === action.lead.id ? action.lead : l)) };
    case "DELETE_LEAD":
      if(state.receivables.some(r=>r.leadId===action.id)||state.workOrders.some(r=>r.leadId===action.id))return state;
      return { ...state, leads: state.leads.filter((l) => l.id !== action.id), activities: state.activities.filter((a) => a.leadId !== action.id), quotes: state.quotes.filter((q) => q.leadId !== action.id) };
    case "MOVE_LEAD": {
      const lead = state.leads.find((l) => l.id === action.id);
      if (!lead) return state;
      const allStages = state.pipelines.flatMap((p) => p.stages);
      const from = allStages.find((s) => s.id === lead.stageId);
      const to = allStages.find((s) => s.id === action.stageId);
      const updated: Lead = { ...lead, stageId: action.stageId, updatedAt: new Date().toISOString() };
      const autoActivity: Activity = {
        id: uid("a"),
        leadId: lead.id,
        type: "nota",
        title: "Cambio de etapa",
        detail: `${from?.name ?? "Sin etapa"} → ${to?.name ?? action.stageId}`,
        date: new Date().toISOString(),
        done: true,
        createdBy: state.settings.activeUserId
      };
      return { ...state, leads: state.leads.map((l) => (l.id === updated.id ? updated : l)), activities: [autoActivity, ...state.activities] };
    }
    case "ADD_ACTIVITY":
      return { ...state, activities: [action.activity, ...state.activities] };
    case "TOGGLE_ACTIVITY":
      return { ...state, activities: state.activities.map((a) => (a.id === action.id ? { ...a, done: !a.done } : a)) };
    case "DELETE_ACTIVITY":
      return { ...state, activities: state.activities.filter((a) => a.id !== action.id) };
    case "ADD_QUOTE":
      return { ...state, quotes: [action.quote, ...state.quotes] };
    case "UPDATE_QUOTE":
      if(state.receivables.some(r=>r.quoteId===action.quote.id)||state.workOrders.some(r=>r.quoteId===action.quote.id))return state;
      return { ...state, quotes: state.quotes.map((q) => (q.id === action.quote.id ? action.quote : q)) };
    case "DELETE_QUOTE":
      if(state.receivables.some(r=>r.quoteId===action.id)||state.workOrders.some(r=>r.quoteId===action.id))return state;
      return { ...state, quotes: state.quotes.filter((q) => q.id !== action.id) };
    case "SET_PIPELINES":
      return { ...state, pipelines: action.pipelines };
    case "SET_SETTINGS":
      return { ...state, settings: action.settings };
    case "RESET_DEMO":
      return { ...initialState(), hydrated: true };
    default:
      return state;
  }
}

const CrmContext = createContext<{ state: CrmState; dispatch: React.Dispatch<Action>; registerReceivable: (preview:Receivable)=>void; registerWorkOrder:(preview:WorkPreview)=>void } | null>(null);

type StorageStatus = "loading" | "ready" | "invalid" | "unavailable" | "write-error" | "conflict";
function downloadLocal(data: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const [state, rawDispatch] = useReducer(reducer, undefined as unknown as CrmState, initialState);
  const [status, setStatus] = useState<StorageStatus>("loading");
  const [hasOriginal, setHasOriginal] = useState(false);
  const [backupNotice,setBackupNotice]=useState("");
  const mode = useRef<StorageStatus>("loading");
  const expected = useRef<string | null>(null);
  const original = useRef<string | null>(null);
  const baseline = useRef("");
  const forceReset = useRef(false);
  const changes = useRef(0);
  const setMode = useCallback((value: StorageStatus) => {
    mode.current = value; setStatus(value);
  }, []);

  useEffect(() => {
    let active = true;
    // Read after mount, never during server rendering. Cancel the first StrictMode pass.
    queueMicrotask(() => {
      if (!active) return;
      const fallback = {...initialState(), hydrated:true};
      const result = readCrmStorage(() => localStorage, fallback, sanitize);
      if (result.kind === "unavailable") setMode("unavailable");
      else {
        expected.current = result.raw; original.current = result.raw; setHasOriginal(result.raw !== null);
        setMode(result.kind === "invalid" ? "invalid" : "ready");
      }
      baseline.current = serializeCrm(result.state);
      rawDispatch({type:"HYDRATE",state:result.state});
    });
    return () => { active = false; };
  }, [setMode]);

  const persist = useCallback((next: CrmState, retry = false) => {
    if (!next.hydrated) return;
    const reset = forceReset.current;
    const serialized = serializeCrm(next);
    if (!shouldPersist(mode.current, reset, retry, serialized, baseline.current)) return;
    forceReset.current = false;
    const result = writeCrmStorage(() => localStorage, expected.current, serialized);
    if (result.kind === "saved") {
      expected.current = result.raw; original.current = result.raw; setHasOriginal(true);
      baseline.current = serialized; setMode("ready");
    } else if (result.kind === "conflict") {
      // Preserve the newer on-disk value. The in-memory edits are still exportable.
      original.current = result.raw; setHasOriginal(result.raw !== null); setMode("conflict");
    } else setMode("write-error");
  }, [setMode]);

  useEffect(() => { persist(state); }, [state,persist]);
  const dispatch = useCallback<React.Dispatch<Action>>(action => {
    if((action.type==="DELETE_LEAD"&&state.workOrders.some(r=>r.leadId===action.id))||(action.type==="DELETE_QUOTE"&&state.workOrders.some(r=>r.quoteId===action.id))||(action.type==="UPDATE_QUOTE"&&state.workOrders.some(r=>r.quoteId===action.quote.id))){window.alert("Registro protegido por una orden operativa.");return;}
    if((action.type==="DELETE_LEAD"&&state.receivables.some(r=>r.leadId===action.id))||(action.type==="DELETE_QUOTE"&&state.receivables.some(r=>r.quoteId===action.id))||(action.type==="UPDATE_QUOTE"&&state.receivables.some(r=>r.quoteId===action.quote.id))){window.alert("El registro tiene una obligación de cobro vinculada y no se puede eliminar o modificar.");return;}
    if (action.type === "RESET_DEMO") {
      if (mode.current !== "ready") return; // Recovery must use explicit banner action.
      forceReset.current = true;
    } else if (action.type === "HYDRATE") return;
    changes.current++;
    rawDispatch(action);
  }, [state.receivables,state.workOrders]);
  const resetRecovery = () => {
    if (!window.confirm("¿Reemplazar el almacenamiento local con datos de demostración? Descarga primero los datos originales si quieres conservarlos. Esta acción también descarta los cambios en memoria.")) return;
    // Authorize replacing only the exact value we just read.
    const result = readCrmStorage(() => localStorage, {...initialState(),hydrated:true}, sanitize);
    if (result.kind === "unavailable") { setMode("unavailable"); return; }
    expected.current = result.raw; original.current = result.raw; setHasOriginal(result.raw !== null);
    changes.current++;forceReset.current = true; rawDispatch({type:"RESET_DEMO"});
  };
  const importBackup=async (event:React.ChangeEvent<HTMLInputElement>)=>{
    const input=event.currentTarget;
    try {
      const file=input.files?.[0];if(!file)return;
      if(file.size>5_000_000)throw Error("Máximo 5 MB.");
      if(mode.current==="unavailable"||mode.current==="conflict"||mode.current==="loading")throw Error("Vuelve a leer el almacenamiento antes de restaurar.");
      const revision=changes.current, expectedRaw=expected.current;
      const raw:unknown=JSON.parse(await file.text());
      if(changes.current!==revision||expected.current!==expectedRaw)throw Error("El estado cambió durante la lectura; vuelve a seleccionar el archivo.");
      if(!completeBackup(raw))throw Error("Copia incompleta o con relaciones inválidas.");
      const restored=sanitize(raw);
      if(!restored)throw Error("Copia inválida o no compatible.");
      if(!window.confirm("¿Reemplazar todos los registros locales con esta copia? Descarga primero el estado actual si lo necesitas."))return;
      const serialized=serializeCrm(restored);
      const result=restoreCrmStorage(()=>localStorage,expectedRaw,JSON.parse(serialized));
      if(result.kind!=="saved")throw Error("No se restauró: almacenamiento bloqueado o cambiado. El estado anterior sigue intacto.");
      expected.current=result.raw;original.current=result.raw;setHasOriginal(true);
      changes.current++;baseline.current=serialized;setMode("ready");rawDispatch({type:"HYDRATE",state:restored});
      setBackupNotice("Copia restaurada.");
    } catch(error){setBackupNotice(error instanceof Error?error.message:"No se restauró la copia.");}
    finally{input.value="";}
  };
  const registerReceivable=useCallback((preview:Receivable)=>{
    if(mode.current!=="ready"||!state.hydrated||baseline.current!==serializeCrm(state))throw Error("Espera a que los cambios locales estén guardados.");
    const next={...state,receivables:addReceivable(state,preview)};
    const serialized=serializeCrm(next),result=writeCrmStorage(()=>localStorage,expected.current,serialized);
    if(result.kind!=="saved")throw Error("No se registró la obligación: almacenamiento bloqueado o cambió en otra pestaña.");
    expected.current=result.raw;original.current=result.raw;baseline.current=serialized;setHasOriginal(true);
    changes.current++;rawDispatch({type:"HYDRATE",state:next});
  },[state]);
  const registerWorkOrder=useCallback((preview:WorkPreview)=>{
    if(mode.current!=="ready"||!state.hydrated||baseline.current!==serializeCrm(state))throw Error("Espera a que los cambios locales estén guardados.");
    const next={...state,workOrders:addWorkOrder(state,preview)};
    const serialized=serializeCrm(next),result=writeCrmStorage(()=>localStorage,expected.current,serialized);
    if(result.kind!=="saved")throw Error("No se registró la orden: almacenamiento bloqueado o cambió en otra pestaña.");
    expected.current=result.raw;original.current=result.raw;baseline.current=serialized;setHasOriginal(true);
    changes.current++;rawDispatch({type:"HYDRATE",state:next});
  },[state]);
  const value = useMemo(() => ({ state, dispatch, registerReceivable, registerWorkOrder }), [state,dispatch,registerReceivable,registerWorkOrder]);
  const message = status === "invalid"
    ? "Los datos locales originales no se pudieron leer. No se han sustituido; esta vista usa datos de demostración y sus cambios no se guardan."
    : status === "unavailable"
      ? "No se pudo acceder al almacenamiento local. Los cambios sólo existen en esta sesión."
      : status === "conflict"
        ? "El almacenamiento cambió desde otra pestaña o aplicación. No se sobrescribieron los datos actuales; los cambios de esta sesión no están guardados."
        : "No se pudo guardar (almacenamiento lleno o bloqueado). Tus cambios permanecen en esta sesión; descarga una copia o reintenta.";
  return <CrmContext.Provider value={value}>
    {status !== "ready" && status !== "loading" && <section role="alert" className="border-b border-amber-700 bg-amber-950 p-4 text-amber-100">
      <p className="font-semibold">Almacenamiento local: cambios no guardados</p>
      <p className="mt-1 text-sm">{message}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {hasOriginal && <button type="button" className="rounded border border-amber-400 px-3 py-2" onClick={()=>downloadLocal(original.current!, "crm-datos-locales-originales.txt")}>Descargar original sin modificar</button>}
        <button type="button" className="rounded border border-amber-400 px-3 py-2" onClick={()=>downloadLocal(serializeCrm(state), "crm-sesion-actual.json")}>Descargar sesión actual</button>
        {status === "write-error" && <button type="button" className="rounded border border-amber-400 px-3 py-2" onClick={()=>persist(state,true)}>Reintentar guardado</button>}
        <button type="button" className="rounded border border-amber-400 px-3 py-2" onClick={()=>{if(window.confirm("¿Volver a leer? Se perderán los cambios de esta sesión. Descárgalos primero si los necesitas."))window.location.reload();}}>Volver a leer</button>
        <button type="button" className="rounded border border-amber-400 px-3 py-2" onClick={resetRecovery}>Reiniciar demo (reemplazar originales)</button>
      </div>
      <p className="mt-2 text-xs">Las descargas permanecen en tu dispositivo. Pueden contener información privada; no las compartas sin revisar.</p>
    </section>}
    {status !== "loading" && <details className="border-b border-slate-800 px-4 py-2 text-sm">
      <summary className="cursor-pointer font-medium">Copias de seguridad locales</summary>
      <p className="mt-2 text-slate-300">Exporta todos los registros o restaura una copia de este CRM; no se envían archivos fuera del dispositivo.</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" className="rounded border border-slate-500 px-3 py-2" onClick={()=>downloadLocal(serializeCrm(state),"crm-respaldo.json")}>Descargar copia JSON</button>
        <label>Restaurar copia JSON <input type="file" accept=".json" onChange={importBackup}/></label>
      </div><p role="status" className="mt-2">{backupNotice}</p>
    </details>}
    {children}
  </CrmContext.Provider>;
}

export function useCrm() {
  const ctx = useContext(CrmContext);
  if (!ctx) throw new Error("useCrm debe usarse dentro de CrmProvider");
  return ctx;
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
