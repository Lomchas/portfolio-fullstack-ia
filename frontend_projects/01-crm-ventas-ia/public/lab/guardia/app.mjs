import { mount } from "../pipeline.mjs";
import * as engine from "./engine.mjs";
import { $, card, esc, csv, run } from "../shared.mjs";
let owners = new Map();
mount(
  engine,
  (r, same) => {
    if (!same) owners = new Map();
    $(".metrics").innerHTML = r.metrics.map((m) => card(...m)).join("");
    const teams = [...new Set(r.rows.map((row) => row[1]))];
    $("#output").innerHTML =
      `<div class="bar"><h2>Entrega de turno</h2><span class="badge">${r.duplicates} duplicados omitidos</span></div>
 <div class="bar"><label>Equipo<select id="team"><option value="">Todos</option>${teams.map((t) => "<option>" + esc(t) + "</option>").join("")}</select></label>
 <label>Cola<select id="view"><option value="">Todos los abiertos</option><option>Vencido</option><option>Avisar</option><option>En plazo</option><option>Sin asignar</option></select></label>
 <button id="out">Descargar turno</button></div><div id="tickets"></div>
 <p>${esc(r.note)} Las asignaciones se conservan durante esta sesión mientras uses el mismo lote. Descarga el turno antes de cambiar de archivo.</p>`;
    function draw() {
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
        const id = rows[e.target.dataset.index][0],
          owner = e.target.value.trim();
        if (owner) owners.set(id, owner);
        else owners.delete(id);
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
);
