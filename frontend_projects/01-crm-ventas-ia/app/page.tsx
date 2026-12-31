"use client";
import { useMemo, useRef, useState } from "react";
import { DndContext, DragEndEvent, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { Plus, Search } from "lucide-react";
import { useCrm } from "./lib/store";
import { getFollowUp, scoreLead } from "./lib/ai";
import { formatMoney, formatDate } from "./lib/format";
import { Badge, Btn, Card, ScoreBadge } from "./components/ui";
import LeadModal from "./components/LeadModal";
import type { Lead } from "./lib/types";

function DraggableCard({ lead, onOpen }: { lead: Lead; onOpen: (l: Lead) => void }) {
  const { state } = useCrm();
  const { attributes, listeners, setNodeRef, transform } = useDraggable({ id: lead.id });
  const acts = state.activities.filter((a) => a.leadId === lead.id);
  const { score } = scoreLead(lead, acts);
  const followUp = getFollowUp(lead, acts);
  const owner = state.users.find((u) => u.id === lead.ownerId);
  return (
    <article
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => onOpen(lead)}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className="cursor-grab rounded-xl border border-white/10 bg-slate-900/70 p-3 active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{lead.company}</p>
          <p className="truncate text-xs text-slate-400">{lead.name} · {owner?.name.split(" ")[0]}</p>
        </div>
        <ScoreBadge score={score} />
      </div>
      <p className="mt-2 text-sm font-bold text-sky-300">{formatMoney(lead.value, lead.currency)}</p>
      <p className={`mt-1 text-xs ${followUp.kind === "overdue" ? "text-red-300" : followUp.kind === "due-today" ? "text-amber-300" : "text-slate-400"}`}>→ {followUp.text}</p>
      <p className="mt-1 text-[11px] text-slate-500">Cierre: {formatDate(lead.expectedClose)}</p>
    </article>
  );
}

function moneyTotals(leads: Lead[]): string {
  const totals = new Map<string, number>();
  for (const lead of leads) totals.set(lead.currency, (totals.get(lead.currency) ?? 0) + lead.value);
  return Array.from(totals.entries()).map(([currency, amount]) => formatMoney(amount, currency)).join(" · ") || "Sin importe";
}

function Column({ stageId, title, badge, children, count, total }: { stageId: string; title: string; badge: string; children: React.ReactNode; count: number; total: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: stageId });
  return (
    <div ref={setNodeRef} className={`rounded-2xl border p-3 transition ${isOver ? "border-sky-400 bg-sky-500/10" : "border-white/10 bg-white/5"}`}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Badge className={badge}>{count}</Badge>
      </div>
      <p className="mt-1 text-xs text-slate-400">{total}</p>
      <div className="mt-3 space-y-2">{children}</div>
    </div>
  );
}


export default function Page() {
  const { state, dispatch } = useCrm();
  const [q, setQ] = useState("");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);
  const lastDragEnd = useRef(0);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const pipeline = state.pipelines.find((p) => p.id === state.settings.activePipelineId);
  const orderedStages = useMemo(() => (pipeline ? [...pipeline.stages].sort((a, b) => a.order - b.order) : []), [pipeline]);

  const matchingLeads = useMemo(() => {
    let list = state.leads.filter((l) => l.pipelineId === state.settings.activePipelineId && l.status === "open");
    if (state.settings.activeRole === "vendedor") list = list.filter((l) => l.ownerId === state.settings.activeUserId);
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      list = list.filter((l) => `${l.company} ${l.name} ${l.tags.join(" ")}`.toLowerCase().includes(s));
    }
    return list;
  }, [state.leads, state.settings, q]);

  const now = new Date();
  const rankedLeads = matchingLeads.map((lead) => ({
    lead,
    followUp: getFollowUp(lead, state.activities, now),
    score: scoreLead(lead, state.activities, now).score
  }));
  const overdueCount = rankedLeads.filter(({ followUp }) => followUp.kind === "overdue").length;
  const priority = { overdue: 0, "due-today": 1, "needs-action": 2, scheduled: 3, closed: 4 };
  const visibleLeads = rankedLeads.filter(({ followUp }) => !onlyOverdue || followUp.kind === "overdue")
    .sort((a, b) => priority[a.followUp.kind] - priority[b.followUp.kind] || b.score - a.score || a.lead.id.localeCompare(b.lead.id))
    .map(({ lead }) => lead);

  function openLead(lead: Lead) {
    if (Date.now() - lastDragEnd.current < 250) return; // evita abrir el modal justo después de arrastrar
    setEditing(lead);
    setModalOpen(true);
  }

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    lastDragEnd.current = Date.now();
    if (!over) return;
    const leadId = String(active.id);
    const stageId = String(over.id);
    const lead = state.leads.find((l) => l.id === leadId);
    if (lead && lead.stageId !== stageId) dispatch({ type: "MOVE_LEAD", id: leadId, stageId });
  }

  if (!state.hydrated) return <p className="p-8 text-slate-400">Cargando CRM…</p>;
  if (!pipeline) return <p className="p-8">Sin pipeline. Ve a Config.</p>;

  return (
    <div>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-sky-400">Pipeline · {pipeline.name}</p>
          <h1 className="mt-1 text-3xl font-bold">Kanban de ventas</h1>
          <p className="mt-1 text-sm text-slate-400">{visibleLeads.length} leads abiertos · {moneyTotals(visibleLeads)} en juego. Arrastra cards entre etapas. Click para editar.</p>
        </div>
        <Btn onClick={() => { setEditing(null); setModalOpen(true); }}><span className="inline-flex items-center gap-2"><Plus size={16} /> Nuevo lead</span></Btn>
      </header>

      <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
        <Search size={16} className="text-slate-500" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar empresa, contacto o tag…" className="w-full bg-transparent text-sm outline-none placeholder:text-slate-500" />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          <input type="checkbox" checked={onlyOverdue} onChange={(e) => setOnlyOverdue(e.target.checked)} />
          Solo vencidos ({overdueCount})
        </label>
        <p className="text-xs text-slate-400" role="status">Mostrando {visibleLeads.length} de {matchingLeads.length} leads · primero los seguimientos vencidos.</p>
      </div>

      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <section className="mt-4 grid gap-3 xl:grid-cols-4 md:grid-cols-2">
          {orderedStages.map((st) => {
            const inStage = visibleLeads.filter((l) => l.stageId === st.id);
            const tot = moneyTotals(inStage);
            return (
              <Column key={st.id} stageId={st.id} title={st.name} badge={st.color} count={inStage.length} total={tot}>
                {inStage.map((lead) => (
                  <DraggableCard key={lead.id} lead={lead} onOpen={openLead} />
                ))}
                {inStage.length === 0 && <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-500">Suelta aquí</p>}
              </Column>
            );
          })}
        </section>
      </DndContext>

      <Card className="mt-4 border-violet-500/20 bg-gradient-to-r from-sky-500/10 to-violet-500/10">
        <p className="text-sm font-semibold">🤖 Asistente local de seguimiento</p>
        <p className="mt-1 text-xs text-slate-400">Prioridad por vencimiento y contactos completados; puntuación heurística explicable, no probabilidad de venta. Plantillas de correo/WhatsApp en detalle del lead (no se envían automáticamente).</p>
      </Card>

      {modalOpen && <LeadModal initial={editing} onClose={() => { setModalOpen(false); setEditing(null); }} />}
    </div>
  );
}
