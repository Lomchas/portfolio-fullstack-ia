import {
  $,
  csv,
  download,
  run,
  message,
  shell,
  card,
  num,
  esc,
  table,
} from "../shared.mjs";
const row = (id, ref, amount, date = "2026-12-15") => ({
  id,
  ref,
  amount,
  date,
});
const demo = {
  days: 2,
  bank: [
    row("B01", "AB-08", 820000),
    row("B02", "P-19", 450000),
    row("B03", "R-11", -250000),
    row("B04", "X1", 310000),
    row("B05", "V-07", 96000),
  ],
  ledger: [
    row("L01", "ab08", 820000, "2026-12-16"),
    row("L02", "P19", 450000),
    row("L03", "P19", 450000),
    row("L04", "R11", -250000),
    row("L05", "V07", 96000),
  ],
};
import { readFile } from "../csv.mjs";
import { reconcile } from "./engine.mjs";
import { readBackendJSON, restoreReconix, reconixSnapshot } from "../backend-session.mjs";
import { prepareReceivables, reviewReceivables, collectionReviewEnvelope, REVIEW_STATUS } from "./receivables.mjs";
import { OPS_MAX_BYTES } from "../ops-envelope.mjs";
import { summarizeCollections, collectionSummaryCSV, collectionStatuses } from "../caja/summary.mjs";
shell(
  "Caja",
  "Compara banco y contabilidad. Los archivos se procesan en tu navegador. Guarda una sesión JSON antes de recargar para retomar el trabajo.",
);
const sides = ["bank", "ledger"],
  labels = ["Extracto bancario", "Libro contable"];
const keys = ["id", "date", "ref", "amount"];
const fields = ["ID único", "Fecha ISO", "Referencia", "Valor COP"];
const money = (n) => "$ " + num(n);
let batch = demo,
  decisions = [],
  log = [],
  source = "Ejemplo · Cierre de caja",
  result,
  crmEnvelope = null;
$("#app").innerHTML =
  `<div class="bar tools"><h2 id="source"></h2><div class="bar"><button class="secondary" id="demo">Ejemplo</button><button id="load">Importar dos CSV</button><label>Importar obligaciones CRM<input id="importCRM" type="file" accept=".json,application/json"></label><button class="secondary" id="saveSession">Guardar sesión JSON</button><label>Restaurar sesión<input type="file" id="restoreSession" accept=".json,application/json"></label></div></div>
<dialog id="files"><h2>Preparar conciliación</h2><p>CSV con cabeceras, separado por coma, punto y coma o tabulador. Usa fecha AAAA-MM-DD y pesos enteros con signo. Hasta 1.000 filas por lado.</p><form>${sides.map((s, i) => "<label>" + labels[i] + '<input type="file" accept=".csv" required id="' + s + '"></label><div class="mapping" id="map' + s + '"></div>').join("")}<p id="issue" role="alert"></p><div class="bar"><button type="button" class="secondary" id="cancel">Cancelar</button><button>Comparar</button></div></form></dialog>
<div class="metrics"></div><section class="panel"><div class="bar"><h2>Movimientos del banco</h2><div class="bar"><label>Margen de fecha <select id="days" style="width:auto">${Array.from({ length: 8 }, (_, i) => '<option value="' + i + '">± ' + i + " d</option>").join("")}</select></label><label><input type="checkbox" id="filter"> Solo pendientes</label></div></div><div class="track"><i></i></div><div class="scroll" id="rows"></div></section>
<div class="grid"><section class="panel"><h2>Libro sin conciliar</h2><div id="open"></div></section><section class="panel"><h2>Control de revisión</h2><p>El saldo es banco menos libro. Un saldo de cero no descarta duplicados. Solo se permite asignar una vez cada asiento con la misma referencia normalizada e importe dentro del margen de fecha.</p><div id="trail"></div><div class="bar"><button id="out">Informe CSV</button><button id="audit" class="secondary">Registro JSON</button></div></section></div>
<section id="crmReview" class="panel" hidden><div class="bar"><h2>Revisión de obligaciones CRM</h2><button id="exportReview">Exportar revisión JSON</button></div><p>Informe local de cruces, no comprobante de pago ni asiento contable. Los importes distintos no se concilian automáticamente.</p><div class="scroll" id="crmRows"></div><section class="panel"><div class="bar"><h3>Caja · Resumen de revisión comercial</h3><button id="exportCaja" class="secondary" disabled>Exportar resumen CSV</button></div><p>Importes COP de obligaciones sintéticas según revisión. Un cruce confirmado no equivale a efectivo recibido, pago certificado ni movimiento contable.</p><p id="cajaMessage" role="status"></p><div class="metrics" id="cajaMetrics"></div><div class="scroll" id="cajaRows"></div></section></section><dialog id="crmPreview"><h2>Confirmar reemplazo del libro</h2><p id="crmSummary"></p><div class="scroll" id="crmPreviewRows"></div><p>Conservarás el extracto bancario; se descargará una copia de la sesión previa y las decisiones se reiniciarán.</p><div class="bar"><button id="crmCancel" class="secondary">Cancelar</button><button id="crmConfirm">Guardar copia y reemplazar libro</button></div></dialog><details><summary>Plantillas y contrato de API</summary><p>La API POST /api/v1/reconix admite bank, ledger, days y decisions. Para probarla usa únicamente datos ficticios.</p><div class="bar"><button id="bankCSV">Banco CSV</button><button id="ledgerCSV">Libro CSV</button><button id="example">Ejemplo JSON</button></div></details>
<dialog id="review"><h2>Resolver ambigüedad</h2><p id="target"></p><form id="verify"><label>Asiento contable<select id="choice" required></select></label><label>Motivo<input id="reason" minlength="4" maxlength="200" required placeholder="Ej. Soporte de caja 247"></label><p id="warning"></p><div class="bar"><button type="button" class="secondary" id="back">Cancelar</button><button>Confirmar cruce</button></div></form></dialog>`;
const files = {};
function sessionSnapshot() {
  return {...reconixSnapshot(batch, decisions, log), ...(crmEnvelope ? {receivables:crmEnvelope}:{})};
}
$("#saveSession").onclick = run(() =>
  download("reconix-sesion.json", JSON.stringify(sessionSnapshot(), null, 2)));
let pendingCRM=null, cajaSnapshot=null;
$("#importCRM").onchange=run(async(e)=>{
  try {
    const file=e.target.files[0];
    if(!file || file.size>OPS_MAX_BYTES) throw Error("Selecciona obligaciones CRM JSON de hasta 2 MiB");
    const next=prepareReceivables(await file.text(),batch);
    pendingCRM=next;
    $("#crmSummary").textContent=next.batch.ledger.length+" obligaciones · "+money(next.result.totals.ledger)+" · "+next.batch.bank.length+" movimientos del banco conservados";
    $("#crmPreviewRows").innerHTML=table(["ID","Fecha","Referencia","Valor COP"],next.batch.ledger.map(r=>[r.id,r.date,r.ref,money(r.amount)]));
    $("#crmPreview").showModal();
  } finally {e.target.value="";}
});
$("#crmCancel").onclick=()=>$("#crmPreview").close();
$("#crmPreview").onclose=()=>{pendingCRM=null;};
$("#crmConfirm").onclick=run(()=>{
  if(!pendingCRM) throw Error("No hay lote para importar");
  // Revalidate before replacing state and preserve the old snapshot first.
  const next=prepareReceivables(pendingCRM.envelope,batch);
  download("reconix-respaldo-previo.json",JSON.stringify(sessionSnapshot(),null,2));
  batch=next.batch; result=next.result; decisions=[]; log=[]; crmEnvelope=next.envelope;
  source="Obligaciones CRM · Revisión local";
  $("#days").value=batch.days; $("#crmPreview").close(); show();
});
$("#exportCaja").onclick=run(()=>{
  if(!cajaSnapshot) throw Error("No existe una revisión válida para exportar");
  download("caja-resumen-cop.csv",collectionSummaryCSV(cajaSnapshot));
});
$("#exportReview").onclick=run(()=>{
  if(!crmEnvelope) throw Error("Importa primero las obligaciones CRM");
  const envelope=collectionReviewEnvelope(crmEnvelope,batch,decisions,{id:crypto.randomUUID(),createdAt:new Date().toISOString()});
  download("revision-cobros.json",JSON.stringify(envelope,null,2));
});
$("#restoreSession").onchange = run(async (e) => {
  try {
    const snapshot = await readBackendJSON(e.target.files[0]);
    const next = restoreReconix(snapshot);
    const imported = snapshot.receivables === undefined ? null : prepareReceivables(snapshot.receivables,next.batch).envelope;
    if(imported) reviewReceivables(imported,next.batch,next.decisions);
    if (!confirm("¿Restaurar esta sesión y reemplazar el lote actual?")) return;
    ({batch, decisions, log, result} = next);
    crmEnvelope=imported;
    source = "Sesión restaurada · Historial local no autenticado";
    $("#days").value = batch.days;
    show();
  } finally { e.target.value = ""; }
});
function reset(next, label, keepCRM = null) {
  const checked = reconcile(next);
  if (
    log.length &&
    !confirm("Se descartarán las decisiones de esta sesión. ¿Continuar?")
  )
    return false;
  decisions = [];
  log = [];
  batch = next;
  crmEnvelope = keepCRM;
  source = label;
  result = checked;
  $("#days").value = next.days;
  show();
  return true;
}
for (const side of sides) {
  $("#" + side + "CSV").onclick = () =>
    csv(side, [keys, ...demo[side].map((r) => keys.map((k) => r[k]))]);
  $("#" + side).onchange = async (e) => {
    const output = $("#map" + side);
    delete files[side];
    output.innerHTML = "";
    try {
      const f = await readFile(e.target.files[0], 1000);
      files[side] = f;
      output.innerHTML = keys
        .map(
          (k, i) =>
            "<label>" +
            fields[i] +
            '<select required><option value="">Selecciona</option>' +
            f.headers
              .map(
                (h, j) =>
                  '<option value="' +
                  j +
                  '" ' +
                  (k === h.toLowerCase() ? "selected" : "") +
                  ">" +
                  esc(h) +
                  "</option>",
              )
              .join("") +
            "</select></label>",
        )
        .join("");
      $("#issue").textContent = "";
    } catch (err) {
      $("#issue").textContent = err.message;
    }
  };
}
$("#files form").onsubmit = (e) => {
  e.preventDefault();
  try {
    const next = { days: +$("#days").value };
    for (const s of sides) {
      const cols = Array.from(
        $("#map" + s).querySelectorAll("select"),
        (el) => +el.value,
      );
      if (!files[s] || new Set(cols).size !== 4)
        throw Error("Asigna cuatro columnas distintas en cada archivo.");
      next[s] = files[s].rows.map((row) =>
        Object.fromEntries(
          keys.map((k, i) => [
            k,
            k === "amount" && /^[+-]?\d+$/.test(row[cols[i]])
              ? Number(row[cols[i]])
              : row[cols[i]],
          ]),
        ),
      );
    }
    if (reset(next, "Archivos locales · " + next.bank.length + " movimientos"))
      $("#files").close();
  } catch (err) {
    $("#issue").textContent = err.message;
  }
};
$("#example").onclick = () =>
  download("reconix.json", JSON.stringify(demo, null, 2));
$("#cancel").onclick = () => $("#files").close();
$("#load").onclick = () => $("#files").showModal();
$("#demo").onclick = () => reset(demo, "Ejemplo · Cierre de caja");
$("#days").onchange = () => {
  if (!reset({ ...batch, days: +$("#days").value }, source, crmEnvelope))
    $("#days").value = batch.days;
};
$("#filter").onchange = show;
function showCRMReview() {
  cajaSnapshot=null;
  $("#crmReview").hidden=!crmEnvelope;
  $("#exportCaja").disabled=true;
  $("#exportReview").disabled=true;
  $("#crmRows").innerHTML="";
  $("#cajaMetrics").innerHTML="";
  $("#cajaRows").innerHTML="";
  $("#cajaMessage").textContent="";
  if(!crmEnvelope) return;
  try {
    const review=collectionReviewEnvelope(crmEnvelope,batch,decisions,{id:crypto.randomUUID(),createdAt:new Date().toISOString()});
    $("#crmRows").innerHTML=table(["Obligación","Referencia","Valor COP","Estado"],review.records.map(r=>[r.id,r.ref,money(r.amount),REVIEW_STATUS[r.status]]));
    $("#exportReview").disabled=false;
    const summary=summarizeCollections(crmEnvelope,review);
    const group=summary.groups.find(g=>g.currency==="COP");
    if(!group){$("#cajaMessage").textContent="No hay obligaciones COP para resumir.";return;}
    $("#cajaMetrics").innerHTML=card("Total comercial COP",money(group.commercialAmount))+
      card("Cruces confirmados COP",money(group.confirmedReviewAmount))+
      card("Sin cruce confirmado COP",money(group.pendingReviewAmount))+
      card("Obligaciones revisadas",group.reviewedCount+" / "+group.count);
    $("#cajaRows").innerHTML=table(["Estado de revisión","Obligaciones","Importe comercial COP"],collectionStatuses.map(status=>[
      REVIEW_STATUS[status]??"Sin revisión",group.byStatus[status].count,money(group.byStatus[status].amount)]));
    cajaSnapshot=summary;
    $("#exportCaja").disabled=false;
  } catch(err) {
    $("#cajaMessage").textContent="No se puede generar Caja: "+err.message;
  }
}
function show() {
  showCRMReview();
  $("#source").textContent = source;
  $(".metrics").innerHTML =
    card("Cruces confirmados", result.matched + " / " + result.rows.length) +
    card("Pendientes del banco", result.unmatched) +
    card("Diferencia en COP", money(result.difference)) +
    card("Banco pendiente (neto)", money(result.totals.pendingBank)) +
    card("Libro pendiente (neto)", money(result.totals.pendingLedger)) +
    card("Asientos ocupados", result.counts.occupied);
  $(".track i").style.width =
    (100 * result.matched) / (result.rows.length || 1) + "%";
  $("#rows").innerHTML =
    "<table><thead><tr><th>Banco</th><th>Fecha</th><th>Referencia</th><th>Importe</th><th>Libro</th><th>Estado</th></tr></thead><tbody>" +
    result.rows
      .map((r, i) => {
        if ($("#filter").checked && r.ledger) return "";
        const t = batch.bank[i];
        return (
          "<tr>" +
          [r.bank, t.date, t.ref, money(t.amount), r.ledger ?? "—"]
            .map((x) => "<td>" + esc(x) + "</td>")
            .join("") +
          "<td>" +
          (r.status === "Revisar"
            ? '<button data-match="' + i + '">Revisar (' + r.availableCandidates + ')</button>'
            : r.status === "Asiento ocupado"
              ? '<span class="badge warn" title="Deshaz un cruce anterior para liberar el asiento">Asiento ocupado</span>'
              : r.reason
              ? '<button class="secondary" data-undo="' +
                i +
                '">Deshacer cruce</button>'
              : '<span class="badge ' +
                (r.ledger ? "" : "warn") +
                '">' +
                r.status +
                "</span>") +
          "</td></tr>"
        );
      })
      .join("") +
    "</tbody></table>";
  const open = new Set(result.openLedger);
  $("#open").innerHTML = table(
    ["Asiento", "Referencia", "COP"],
    batch.ledger
      .filter((x) => open.has(x.id))
      .map((x) => [x.id, x.ref, num(x.amount)]),
  );
  $("#trail").innerHTML = decisions
    .map(
      (d) => "<p>" + esc(d.bank + " → " + d.ledger + " · " + d.reason) + "</p>",
    )
    .join("");
}
let selected;
function decide(next, event) {
  if (log.length >= 10000) throw Error("Límite de historial alcanzado; exporta la sesión y empieza otro lote.");
  const updated = reconcile({ ...batch, decisions: next });
  decisions = next;
  result = updated;
  log.push({ at: new Date().toISOString(), ...event });
  show();
}
$("#rows").onclick = run((e) => {
  const { match, undo } = e.target.dataset;
  if (undo != null) {
    const id = batch.bank[undo].id;
    decide(
      decisions.filter((d) => d.bank !== id),
      { action: "undo", bank: id },
    );
    return;
  }
  if (match == null) return;
  selected = batch.bank[match];
  const normalize = (r) => r.ref.toUpperCase().replace(/[\s.-]+/g, "");
  const candidates = batch.ledger.filter(
    (x) =>
      result.openLedger.includes(x.id) &&
      normalize(x) === normalize(selected) &&
      x.amount === selected.amount &&
      Math.abs(Date.parse(x.date) - Date.parse(selected.date)) <=
        batch.days * 86400000,
  );
  $("#target").textContent = [
    selected.id,
    selected.ref,
    selected.date,
    money(selected.amount),
  ].join(" · ");
  $("#choice").innerHTML =
    '<option value="">Elige una coincidencia</option>' +
    candidates
      .map(
        (x) =>
          '<option value="' +
          esc(x.id) +
          '">' +
          esc(x.id + " · " + x.date + " · " + x.ref) +
          "</option>",
      )
      .join("");
  $("#reason").value = "";
  $("#warning").textContent = candidates.length
    ? ""
    : "Los candidatos ya están asignados. Revisa los cruces anteriores.";
  $("#review").showModal();
});
$("#back").onclick = () => $("#review").close();
$("#verify").onsubmit = (e) => {
  e.preventDefault();
  const d = {
    bank: selected.id,
    ledger: $("#choice").value,
    reason: $("#reason").value.trim(),
  };
  try {
    decide([...decisions, d], { ...d, action: "match" });
    $("#review").close();
  } catch (err) {
    $("#warning").textContent = err.message;
  }
};
$("#audit").onclick = () =>
  download(
    "revision.json",
    JSON.stringify({ days: batch.days, result, log }, null, 2),
  );
$("#out").onclick = () =>
  csv("conciliacion", [
    ["Banco", "Fecha", "Referencia", "Valor COP", "Libro", "Estado", "Motivo"],
    ...result.rows.map((r, i) => [
      r.bank,
      batch.bank[i].date,
      batch.bank[i].ref,
      r.amount,
      r.ledger,
      r.status,
      r.reason,
    ]),
    ...batch.ledger
      .filter((l) => result.openLedger.includes(l.id))
      .map((l) => ["", l.date, l.ref, l.amount, l.id, "Sin banco", ""]),
  ]);
reset(demo, source);
