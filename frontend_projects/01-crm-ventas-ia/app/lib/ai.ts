import type { Activity, Lead } from "./types";

const DAY = 86400000;

function calendarDaysUntil(iso: string, now: Date): number | null {
  // Cierre esperado es una fecha comercial, no una hora límite; vale todo ese día.
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(iso);
  if (!match) return null;
  const [, year, month, day] = match;
  const date = Date.UTC(+year, +month - 1, +day);
  if (new Date(date).toISOString().slice(0, 10) !== `${year}-${month}-${day}`) return null;
  return (date - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY;
}

function activityDeadline(activity: Activity): number {
  const reminder = new Date(activity.reminder ?? "").getTime();
  return Number.isFinite(reminder) ? reminder : new Date(activity.date).getTime();
}

export interface FollowUp {
  kind: "overdue" | "due-today" | "scheduled" | "needs-action" | "closed";
  text: string;
}

/** Motor heurístico local; no hace llamadas, envíos ni predice probabilidades de venta. */
export function getFollowUp(lead: Lead, activities: Activity[], now = new Date()): FollowUp {
  if (lead.status !== "open") return { kind: "closed", text: "Lead cerrado; sin seguimiento comercial activo" };
  const pending = activities
    .filter((a) => a.leadId === lead.id && !a.done)
    .sort((a, b) => {
      const first = activityDeadline(a), second = activityDeadline(b);
      return (Number.isFinite(first) ? first : Infinity) - (Number.isFinite(second) ? second : Infinity) || a.id.localeCompare(b.id);
    });
  const closeDays = calendarDaysUntil(lead.expectedClose, now);
  const next = pending[0];
  if (next) {
    const deadline = activityDeadline(next);
    const label = `${next.title} (${next.type})`;
    if (Number.isFinite(deadline)) {
      if (deadline < now.getTime()) return { kind: "overdue", text: `Seguimiento vencido: ${label}` };
      if (closeDays !== null && closeDays < 0) return { kind: "overdue", text: "Cierre vencido: confirmar contacto y nueva fecha" };
      const due = new Date(deadline);
      if (due.toDateString() === now.toDateString()) return { kind: "due-today", text: `Para hoy: ${label}` };
      return { kind: "scheduled", text: `Programado ${due.toLocaleDateString("es-CO")}: ${label}` };
    }
    if (closeDays !== null && closeDays < 0) return { kind: "overdue", text: "Cierre vencido: confirmar contacto y nueva fecha" };
    return { kind: "needs-action", text: `Definir fecha: ${label}` };
  }
  if (closeDays !== null && closeDays < 0) return { kind: "overdue", text: "Cierre vencido: reactivar con llamada y nueva fecha" };
  if (closeDays === null) return { kind: "needs-action", text: "Definir fecha de cierre y próximo contacto" };
  return {
    kind: "needs-action",
    text: lead.currency === "USD" && lead.value >= 15000
      ? "Agendar demo con decisor + propuesta formal"
      : "Programar seguimiento por WhatsApp o correo"
  };
}

export function scoreLead(lead: Lead, activities: Activity[], now = new Date()): { score: number; reasons: string[] } {
  if (lead.status !== "open") {
    return { score: lead.status === "won" ? 98 : 5, reasons: [lead.status === "won" ? "Ganado" : lead.status === "lost" ? "Perdido" : "Archivado"] };
  }
  let score = 50;
  const reasons: string[] = [];
  // Los umbrales originales son USD. No mezclar importes nominales sin tasa de conversión.
  if (lead.currency === "USD") {
    if (lead.value >= 20000) { score += 12; reasons.push("Ticket alto (+12)"); }
    else if (lead.value >= 8000) { score += 7; reasons.push("Ticket medio-alto (+7)"); }
    else if (lead.value < 4000) { score -= 5; reasons.push("Ticket bajo (-5)"); }
  } else {
    reasons.push("Ticket sin puntuar: moneda distinta de USD");
  }

  const recent = activities.filter((a) => {
    const age = now.getTime() - new Date(a.date).getTime();
    return a.leadId === lead.id && a.done && age >= 0 && age <= 7 * DAY &&
      ["llamada", "email", "whatsapp", "reunion"].includes(a.type);
  });
  if (recent.length >= 2) { score += 10; reasons.push("Contactos recientes completados (+10)"); }
  else if (recent.length === 0) { score -= 10; reasons.push("Sin contactos completados en 7 días (-10)"); }

  const closeDays = calendarDaysUntil(lead.expectedClose, now);
  if (closeDays === null) reasons.push("Fecha de cierre inválida; revisar");
  else if (closeDays < 0) { score -= 12; reasons.push("Cierre vencido (-12)"); }
  else if (closeDays <= 7) { score += 6; reasons.push("Cierre esta semana (+6)"); }

  if (lead.tags.some((tag) => ["prioridad", "urgente"].includes(tag.trim().toLowerCase()))) { score += 5; reasons.push("Tag prioritario (+5)"); }

  return { score: Math.max(5, Math.min(98, score)), reasons };
}

export function suggestNextAction(lead: Lead, activities: Activity[], now = new Date()): string {
  return getFollowUp(lead, activities, now).text;
}

export function generateEmail(lead: Lead, tone: "formal" | "cercano" = "cercano"): string {
  const hi = tone === "formal" ? `Estimado/a ${lead.name}:` : `Hola ${lead.name},`;
  return `${hi}\n\nTe escribo por la propuesta para ${lead.company} por $${lead.value.toLocaleString()} ${lead.currency}.\n\nResumen: podemos ayudarte a ordenar tu pipeline, automatizar seguimientos y generar cotizaciones en minutos con IA.\n\n¿Te sirve una llamada de 20 min esta semana para mostrarte cómo quedaría para tu equipo?\n\nSaludos,\nEquipo Comercial`;
}

export function generateWhatsApp(lead: Lead): string {
  return `Hola ${lead.name} 👋 Soy del equipo comercial. Te preparé una propuesta para ${lead.company} ($${lead.value.toLocaleString()}). ¿Te la comparto por aquí + una demo de 15 min?`;
}

export function summarizeLead(lead: Lead, activities: Activity[]): string {
  const done = activities.filter((a) => a.leadId === lead.id && a.done).length;
  const pending = activities.filter((a) => a.leadId === lead.id && !a.done).length;
  return `${lead.company}: ${lead.name}, ticket $${lead.value.toLocaleString()}, etapa ${lead.stageId}, ${done} actividades hechas, ${pending} pendientes. Fuente: ${lead.source}. Cierre esperado ${lead.expectedClose.slice(0, 10)}.`;
}
