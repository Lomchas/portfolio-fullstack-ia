import { mount } from "../pipeline.mjs";
import * as engine from "./engine.mjs";
import { $, card, esc, csv, run, table } from "../shared.mjs";
import { parseSession } from "../session.mjs";
import { validateOwners, carryAssignments, queueSummary } from "./handoff.mjs";
import { previewCampo } from "./receive.mjs";
let owners = new Map(), pendingOwners;
mount(
  engine,
  (r, same, restored) => {
    if (!same) owners = new Map(restored?.owners ?? (pendingOwners?.raw === $("textarea").value ? pendingOwners.owners : []));
    pendingOwners = undefined;
    $(".metrics").innerHTML = r.metrics.map((m) => card(...m)).join("");
    const teams = [...new Set(r.rows.map((row) => row[1]))];
    $("#output").innerHTML =
      `<div class="bar"><h2>Entrega de turno</h2><span class="badge">${r.duplicates} duplicados omitidos</span></div>
 <div class="bar"><label>Equipo<select id="team"><option value="">Todos</option>${teams.map((t) => "<option>" + esc(t) + "</option>").join("")}</select></label>
 <label>Cola<select id="view"><option value="">Todos los abiertos</option><option>Vencido</option><option>Avisar</option><option>En plazo</option><option>Sin asignar</option></select></label>
 <button id="out">Descargar turno</button></div><div class="bar"><label>Recuperar responsables de turno anterior<input id="carry" type="file" accept=".json,application/json"></label><button id="summary-out">Resumen por equipo CSV</button></div><p id="carry-status" role="status"></p><div class="bar"><label>Paquete Campo JSON<input id="campo-package" type="file" accept=".json,application/json"></label><button id="apply-campo" disabled>Agregar casos revisados</button></div><div id="campo-preview" role="status"></div><div id="queue-summary"></div><div id="tickets"></div>
 <p>${esc(r.note)} Guarda la sesión JSON para retomar las asignaciones más adelante o antes de cambiar de archivo.</p>`;
    function summary() {
      const report = queueSummary(r.rows, owners);
      $("#queue-summary").innerHTML = table(report.columns, report.rows);
      $("#summary-out").onclick = run(() => csv("resumen-turno", [report.columns, ...report.rows]));
    }
    function draw() {
      summary();
      const team = $("#team").value,
        v = $("#view").value;
      const rows = r.rows.filter(
        ([id, t, , , s]) =>
          (!team || team === t) &&
          (!v || v === s || (v === "Sin asignar" && !owners.has(id))),
      );
      $("#tickets").innerHTML =
        rows
          .map(
            ([id, t, p, m, s], i) =>
              `<article class="ticket"><div><strong>${esc(id)}</strong><br>${t} · ${p}</div><div data-tone="${s}"><strong>${s}</strong><br>${Math.abs(m)} min ${m <= 0 ? "de retraso" : "restantes"}</div><label>Responsable<input data-index="${i}" maxlength="60" value="${esc(owners.get(id))}" placeholder="Sin asignar"></label></article>`,
          )
          .join("") || "<p>Sin casos para este filtro.</p>";
      $("#tickets").oninput = (e) => {
        if (e.target.dataset.index === undefined) return;
        const id = rows[e.target.dataset.index][0],
          owner = e.target.value.trim();
        if (owner) owners.set(id, owner);
        else owners.delete(id);
        summary();
      };
      $("#tickets").onchange = () => {
        if (v === "Sin asignar") draw();
      };
      $("#out").disabled = !rows.length;
      $("#out").onclick = run(() =>
        csv("turno-" + (team || "general"), [
          [...r.columns, "Responsable"],
          ...rows
            .filter((a) => v !== "Sin asignar" || !owners.has(a[0]))
            .map((a) => [...a, owners.get(a[0]) || "Sin asignar"]),
        ]),
      );
    }
    const carryInput = $("#carry");
    let carryRevision = 0;
    carryInput.onchange = run(async () => {
      const revision = ++carryRevision;
      const file = carryInput.files[0];
      if (!file) return;
      try {
        if (file.size > 1600000) throw Error("Sesión demasiado grande.");
        const prior = parseSession(await file.text(), "guardia", engine.processBatch, validateOwners);
        if (!carryInput.isConnected || revision !== carryRevision) return;
        const merged = carryAssignments(r, owners, prior);
        owners = merged.owners;
        $("#carry-status").textContent = `${merged.carried} recuperados; ${merged.already} conservados; ${merged.changed} cambiaron equipo; ${merged.absent} ya no están abiertos.`;
        draw();
      } finally { if (revision === carryRevision) carryInput.value = ""; }
    });
    const input = $("#campo-package"), apply = $("#apply-campo");
    let preview, seq=0;
    input.onchange = run(async () => {
      const revision=++seq, file=input.files[0]; preview=undefined;apply.disabled=true;
      $("#campo-preview").textContent="";
      if(!file)return;
      if(file.size>500000)throw Error("Paquete demasiado grande.");
      const text=await file.text();if(!input.isConnected||seq!==revision)return;
      const raw=$("textarea").value,param=$("#param").valueAsNumber;
      const policy=Object.fromEntries(["alta","media","baja"].map(k=>[k,$(`[name="${k}"]`).value]));
      const result=previewCampo(raw,text,param,policy);preview={raw,result};
      $("#campo-preview").innerHTML=`<p>${result.added} nuevos; ${result.updated} antigüedades actualizadas; ${result.duplicates} repetidos; ${result.stale} desactualizados ignorados. Los nuevos quedarán abiertos y sin asignar.</p>`+table(["ID","Prioridad","Minutos"],result.incoming.map(n=>[n.id,n.prioridad,n.minutos]));
      apply.disabled=!result.added&&!result.updated;
    });
    apply.onclick=run(()=>{
      if(!preview||preview.raw!==$("textarea").value)throw Error("El lote cambió; revisa nuevamente.");
      const field=$("textarea");pendingOwners={raw:preview.result.raw,owners:[...owners]};
      field.value=preview.result.raw;field.dispatchEvent(new Event("input"));$("#batch").requestSubmit();
    });
    $("#team").onchange = $("#view").onchange = draw;
    draw();
  },
  ["alta", "media", "baja"]
    .map(
      (k, i) =>
        `<label>${k.toUpperCase()} · min<input required name="${k}" type="number" min="1" max="9999999" value="${[60, 240, 960][i]}"></label>`,
    )
    .join(""),
  "Admite el archivo de pendientes de Campo. En prioridad usa alta, media o baja. En estado usa abierto o cerrado. Minutos indica el tiempo transcurrido.",
  {
    capture: () => ({ owners: [...owners] }),
    validate: validateOwners,
  },
);
