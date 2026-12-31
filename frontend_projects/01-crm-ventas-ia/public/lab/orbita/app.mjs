import { mountWorkPanel } from "./work-panel.mjs";
import { calendar, validateHolidays } from "./calendar.mjs";
import { schedule } from "./engine.mjs";
import {
  $,
  esc,
  card,
  csv,
  run,
  shell,
  download,
  message,
} from "../shared.mjs";
shell(
  "Planificación",
  "Programa la apertura de una sede. Identifica qué actividad retrasa la entrega y a quién le asignaste dos tareas al mismo tiempo.",
);
const example = [
  "Medir el local",
  "Instalar mobiliario",
  "Adecuar la red",
  "Montar cajas",
  "Pruebas de cobro",
  "Apertura",
].map((name, i) => ({
  name,
  owner: ["Ana", "Mario", "Mario", "Luisa", "Ana", "Ana"][i],
  id: i + 1,
  days: [3, 6, 4, 5, 3, 1][i],
  after: [[], [1], [1], [3], [2, 4], [5]][i],
}));
let tasks=example, undo=[];
$("#app").innerHTML =
  '<section class="panel bar" style="margin-top:16px"><label>Proyecto<input id="project" maxlength="60"></label><label>Fecha inicial<input id="start" type="date" min="2000-01-01" max="2099-12-31"></label><label><input type="checkbox" id="weekdays"> Solo lunes a viernes</label><label>Días no laborables<input id="holidays" maxlength="1200" placeholder="2027-01-01, 2027-01-11"></label><button id="blank" class="secondary">Nuevo plan</button></section><div class="metrics"></div><section class="panel"><div class="bar"><h2>Ruta crítica</h2><div class="bar"><button id="undo" class="secondary">Deshacer</button><button id="add">＋ Tarea</button></div></div><div class="scroll"><div id="chart" style="min-width:560px"></div></div><p>Selecciona una barra para editarla. Naranja indica tareas sin margen de retraso. Las coincidencias de personal se señalan sin cambiar las fechas. Los días no laborables se descuentan cuando los indicas.</p></section><div class="grid"><section class="panel"><h2 id="mode"></h2><form><label>Tarea<input name="task" required maxlength="60"></label><label>Responsable<input name="owner" maxlength="50"></label><label>Duración en días<input type="number" min="1" max="365" name="days" required></label><div id="deps"></div><div class="bar"><button>Guardar cambios</button><button type="button" id="remove" class="danger">Eliminar</button></div></form></section><section class="panel"><h2>Carga de trabajo</h2><label>Plazo en días de trabajo<input type="number" min="1" max="30000" value="15" id="deadline"></label><div id="detail"></div><div class="bar"><button id="download">Plan JSON</button><button id="export" class="secondary">Cronograma CSV</button></div><label>Importar plan JSON<input type="file" accept=".json"></label><p>El plan se guarda en este navegador. La importación sustituye el escenario y admite deshacer.</p></section></div>';
const form = $("form");
let editing;
const defaults = {
  project: "Apertura · tienda norte",
  start: new Date().toLocaleDateString("sv-SE"),
  weekdays: true,
  limit: 15,
};
const storageKey="orbita-state-v3";
let last=null, recovery=false, settings={holidays:[],...defaults};
try {
 last=localStorage.getItem(storageKey);
 const saved=last!==null?JSON.parse(last):{tasks:JSON.parse(localStorage.getItem("orbita-v1")??"null")??example,settings:JSON.parse(localStorage.getItem("orbita-config-v2")??"null")??defaults};
 if(!Array.isArray(saved.tasks))throw Error("Plan inválido");
 const valid=checkedConfig(saved.settings,saved.tasks);tasks=saved.tasks;settings=valid;
} catch { recovery=true;message("No se pudo leer el plan original. No se sustituirá sin confirmación. Descarga el original o importa una copia."); }
const recoveryPanel=document.createElement("section");recoveryPanel.className="panel";recoveryPanel.hidden=!recovery;
recoveryPanel.textContent="Recuperación local · se muestra el ejemplo. ";
const rawButton=document.createElement("button");rawButton.textContent="Descargar original";rawButton.disabled=last===null;rawButton.onclick=()=>download("orbita-original.json",last);recoveryPanel.append(rawButton);$("#app").prepend(recoveryPanel);
function displayConfig(config) {
  $("#holidays").value = config.holidays.join(", ");
  $("#start").value = config.start;
  $("#project").value = config.project;
  $("#weekdays").checked = config.weekdays;
  $("#deadline").value = config.limit;
}
function checkedConfig(config, next = tasks) {
  const normalized = {...config, holidays: validateHolidays(config.holidays ?? [])};
  if (typeof normalized.project !== "string" || normalized.project.length > 60 ||
      typeof normalized.weekdays !== "boolean" || !Number.isInteger(normalized.limit) ||
      normalized.limit < 1 || normalized.limit > 30000 ||
      typeof normalized.start !== "string" || normalized.start < "2000-01-01" ||
      normalized.start > "2099-12-31") throw Error("Configuración inválida.");
  calendar(schedule(next), normalized.start, normalized.weekdays, normalized.holidays);
  return normalized;
}
function saveState(next, config, replace=false) {
  if(!Array.isArray(next))throw Error("Tareas inválidas.");
  if(recovery&&!replace)throw Error("Antes de editar, recupera un plan JSON o crea explícitamente un nuevo plan.");
  if(localStorage.getItem(storageKey)!==last)throw Error("El plan cambió en otra pestaña. Recarga para revisarlo.");
  const validated = checkedConfig(config, next);
  const data=JSON.stringify({tasks:next,settings:validated});localStorage.setItem(storageKey,data);last=data;recovery=false;recoveryPanel.hidden=true;
  tasks = next;
  settings = validated;
}
displayConfig(settings);
function prefs() {
  return {
    project: $("#project").value,
    start: $("#start").value,
    weekdays: $("#weekdays").checked,
    limit: $("#deadline").valueAsNumber || 0,
    holidays: $("#holidays").value.split(",").map(x => x.trim()).filter(Boolean),
  };
}
$("#blank").onclick = run(() => {
  if (confirm("¿Iniciar otro plan? Exporta primero el actual.")) {
    commit([], {...settings, project:""}, true);
  }
});
for (const id of ["#start", "#weekdays", "#project", "#deadline", "#holidays"])
  $(id).onchange = run(() => {
    try {
      saveState(tasks, prefs());
      displayConfig(settings);
      draw();
    } catch (e) { displayConfig(settings); throw e; }
  });

function edit(t) {
  editing = t?.id;
  $("#mode").textContent = t ? "Editar tarea" : "Nueva tarea";
  form.elements.task.value = t?.name ?? "";
  form.elements.owner.value = t?.owner || "";
  form.elements.days.value = t?.days ?? 1;
  $("#remove").hidden = !t;
  $("#deps").innerHTML =
    "<h3>Depende de</h3>" +
    tasks
      .filter((x) => x.id !== editing)
      .map(
        (x) =>
          '<label style="padding:6px 0"><input type="checkbox" name="depends" value="' +
          x.id +
          '" ' +
          (t?.after.includes(x.id) ? "checked" : "") +
          ">" +
          esc(x.name) +
          "</label>",
      )
      .join("");
}
function draw() {
  const result = schedule(tasks),
    duration = result.duration,
    ordered = calendar(
      result,
      settings.start,
      settings.weekdays,
      settings.holidays,
    );
  $("#undo").disabled = !undo.length;
  $(".metrics").innerHTML =
    card(
      "Fecha de entrega",
      ordered.find((t) => t.end === duration)?.last || "—",
    ) +
    card(
      "Tareas en conflicto",
      ordered.filter((t) => t.conflicts.length).length,
    ) +
    card("Margen (días)", ($("#deadline").valueAsNumber || 0) - duration);
  $("#chart").innerHTML = ordered
    .map(
      (t) =>
        '<div style="display:grid;grid-template-columns:170px 1fr 90px;gap:10px;margin:8px 0;align-items:center"><button class="secondary" data-id="' +
        t.id +
        '" style="overflow-wrap:anywhere;text-align:left">' +
        esc(t.name) +
        '</button><div style="background:repeating-linear-gradient(90deg,#f6f5f8,#f6f5f8 24.7%,white 24.7%,white 25%);border-radius:6px"><button aria-label="Editar ' +
        esc(t.name) +
        '" data-id="' +
        t.id +
        '" style="display:block;min-width:7px;padding:0;min-height:32px;overflow:hidden;background:' +
        (t.slack ? "#574da8" : "#ae411c") +
        ";margin-left:" +
        (100 * t.start) / duration +
        "%;width:" +
        (100 * t.days) / duration +
        '%">' +
        t.days +
        "</button></div><small>" +
        t.first.slice(5) +
        " / " +
        t.last.slice(5) +
        "</small></div>",
    )
    .join("");
  $("#detail").innerHTML = ordered
    .map(
      (t) =>
        '<div class="bar" style="padding:7px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere">' +
        esc(t.name) +
        " · " +
        esc(t.owner || "Sin asignar") +
        " · " +
        t.first +
        " → " +
        t.last +
        (t.conflicts.length
          ? '<span class="badge warn">Coincide con ' +
            esc(t.conflicts.join(", ")) +
            "</span>"
          : "") +
        '<span class="badge">' +
        (t.slack
          ? t.slack + (t.slack === 1 ? " día de holgura" : " días de holgura")
          : "Crítica") +
        "</span></div>",
    )
    .join("");
  $("#export").onclick = () =>
    csv("cronograma", [
      [
        "Proyecto",
        "Nombre",
        "Responsable",
        "Inicio",
        "Fin",
        "Holgura",
        "Cruces",
      ],
      ...ordered.map((t) => [
        $("#project").value,
        t.name,
        t.owner,
        t.first,
        t.last,
        t.slack,
        t.conflicts.join(", "),
      ]),
    ]);
}
function commit(next, config = settings, replace=false) {
  const prior = { tasks, config: settings };
  saveState(next, config, replace);
  undo = [...undo.slice(-19), prior];
  displayConfig(settings);
  draw();
  edit(tasks[0]);
}
$("#chart").onclick = (e) => {
  if (e.target.dataset.id) {
    edit(tasks.find((t) => t.id === +e.target.dataset.id));
    form.elements.task.focus();
  }
};
$("#add").onclick = () => {
  edit();
  form.elements.task.focus();
};
form.onsubmit = run(() => {
  const f = new FormData(form),
    t = {
      name: f.get("task").trim(),
      owner: f.get("owner").trim(),
      days: +f.get("days"),
      after: f.getAll("depends").map(Number),
      id: editing ?? Math.max(0, ...tasks.map((x) => x.id)) + 1,
    };
  commit(
    editing ? tasks.map((x) => (x.id === editing ? t : x)) : [...tasks, t],
  );
  edit(t);
});
$("#remove").onclick = run(() => commit(tasks.filter((t) => t.id !== editing)));
$("#undo").onclick = run(() => {
  const { tasks: prior, config } = undo.at(-1);
  saveState(prior, config);
  undo.pop();
  displayConfig(settings);
  draw();
  edit(tasks[0]);
});

$("#download").onclick = () =>
  download(
    "orbita.json",
    JSON.stringify({ tasks, settings }, null, 2),
  );
$("input[type=file]").onchange = run(async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  if (f.size > 100000) throw Error("Máximo 100 KB");
  const raw = JSON.parse(await f.text());
  if (Array.isArray(raw)) { if(recovery&&!confirm("¿Reemplazar el plan original con la copia importada?"))return; commit(raw,settings,true); }
  else {
    if (!raw || typeof raw !== "object" || !raw.settings)
      throw Error("Configuración inválida.");
    if(recovery&&!confirm("¿Reemplazar el plan original con la copia importada?"))return;
    commit(raw.tasks, raw.settings,true);
  }
  message("Plan importado.");
});
draw();
edit(tasks[0]);

// Independent work-order workflow; does not alter the generic plan.
mountWorkPanel($("#app"));
