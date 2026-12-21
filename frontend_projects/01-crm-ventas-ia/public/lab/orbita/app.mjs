import { schedule } from "./engine.mjs";
import {
  $,
  esc,
  card,
  csv,
  run,
  shell,
  download,
  persistence,
  message,
} from "../shared.mjs";
shell(
  "Frontend / Planificación",
  "Diseña un cronograma y prueba cómo un retraso afecta la entrega. Las barras naranjas marcan tareas sin holgura.",
);
const example = [
  "Descubrimiento",
  "Diseño de interfaz",
  "Modelo de datos",
  "Integración API",
  "Pruebas de usuario",
  "Publicación",
].map((name, i) => ({
  name,
  id: i + 1,
  days: [3, 6, 4, 5, 3, 1][i],
  after: [[], [1], [1], [3], [2, 4], [5]][i],
}));
const store = persistence("orbita-v1", example);
let tasks = store.read(),
  undo = [];
$("#app").innerHTML =
  '<div class="metrics"></div><section class="panel"><div class="bar"><h2>Ruta crítica</h2><div class="bar"><button id="undo" class="secondary">Deshacer</button><button id="add">＋ Tarea</button></div></div><div class="scroll"><div id="chart" style="min-width:560px"></div></div><p>Selecciona una barra para editarla. Días naturales desde el inicio, sin límites de personal.</p></section><div class="grid"><section class="panel"><h2 id="mode"></h2><form><label>Tarea<input name="task" required maxlength="60"></label><label>Duración en días<input type="number" min="1" max="365" name="days" required></label><div id="deps"></div><div class="bar"><button>Guardar cambios</button><button type="button" id="remove" class="danger">Eliminar</button></div></form></section><section class="panel"><h2>Escenario de entrega</h2><label>Plazo objetivo en días<input type="number" min="1" max="30000" value="15" id="deadline"></label><div id="detail"></div><div class="bar"><button id="download">Plan JSON</button><button id="export" class="secondary">Cronograma CSV</button></div><label>Importar plan JSON<input type="file" accept=".json"></label><p>El plan se guarda en este navegador. La importación sustituye el escenario y admite deshacer.</p></section></div>';
const form = $("form");
let editing;
function edit(t) {
  editing = t?.id;
  $("#mode").textContent = t ? "Editar tarea" : "Nueva tarea";
  form.elements.task.value = t?.name ?? "";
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
  const { duration, ordered } = schedule(tasks);
  $("#undo").disabled = !undo.length;
  $(".metrics").innerHTML =
    card("Duración", duration + " días") +
    card("Tareas críticas", ordered.filter((t) => !t.slack).length) +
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
        "</button></div><small>Día " +
        (t.start + 1) +
        " – " +
        t.end +
        "</small></div>",
    )
    .join("");
  $("#detail").innerHTML = ordered
    .map(
      (t) =>
        '<div class="bar" style="padding:7px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere">' +
        esc(t.name) +
        '<span class="badge">' +
        (t.slack
          ? t.slack + (t.slack === 1 ? " día de holgura" : " días de holgura")
          : "Crítica") +
        "</span></div>",
    )
    .join("");
  $("#export").onclick = () =>
    csv("cronograma", [
      ["Nombre", "Día inicial", "Día final", "Holgura"],
      ...ordered.map((t) => [t.name, t.start + 1, t.end, t.slack]),
    ]);
}
function commit(next) {
  schedule(next);
  store.save(next);
  undo = [...undo.slice(-19), tasks];
  tasks = next;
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
  store.save(undo.at(-1));
  tasks = undo.pop();
  draw();
  edit(tasks[0]);
});
$("#deadline").oninput = draw;
$("#download").onclick = () =>
  download("orbita.json", JSON.stringify(tasks, null, 2));
$("input[type=file]").onchange = run(async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  if (f.size > 100000) throw Error("Máximo 100 KB");
  commit(JSON.parse(await f.text()));
  message("Plan importado.");
});
draw();
edit(tasks[0]);
