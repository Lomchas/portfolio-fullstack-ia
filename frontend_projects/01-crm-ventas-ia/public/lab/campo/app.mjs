import { campoIncidents } from "../mobile-handoff.mjs";
import { backupControls } from "../mobile-backup.mjs";
import { offline, database, thumbnail, LocalConflictError } from "../offline.mjs";
import {
  shell,
  $,
  esc,
  card,
  run,
  message,
  csv,
  download,
} from "../shared.mjs";
shell(
  "Móvil / Inspecciones",
  "Recibe un lote, documenta los daños y asigna su corrección. Guarda la evidencia en el teléfono incluso sin red.",
);
offline();
const db = database("campo");
const checks = [
  "Identificación del lote",
  "Integridad del empaque",
  "Sellado",
  "Etiqueta legible",
  "Cantidad recibida",
];
$("#app").innerHTML =
  '<div class="metrics hide-print"></div><div class="grid"><section class="panel hide-print"><h2>Inspección de recepción</h2><form><label>Sede o muelle<input name="site" required placeholder="Ej. Bodega sur" maxlength="60"></label><label>Lote o referencia<input name="lot" required maxlength="42" placeholder="Ej. LT-403"></label><label>Responsable<input required name="owner" maxlength="50"></label>' +
  checks
    .map(
      (k, i) =>
        "<label>" +
        k +
        '<select required name="c' +
        i +
        '"><option value="">Sin evaluar</option><option>Conforme</option><option>Hallazgo</option><option>No aplica</option></select></label>',
    )
    .join("") +
  '<label>Observaciones<textarea name="notes" rows="3" maxlength="500" placeholder="Detalla cualquier hallazgo"></textarea></label><label>Acción correctiva<input name="action" placeholder="Ej. Separar unidades dañadas" maxlength="160"></label><div class="row"><label>Asignada a<input name="assignee" maxlength="45"></label><label>Prioridad<select name="priority"><option value="media">Media</option><option value="alta">Alta</option><option value="baja">Baja</option></select></label></div><label>Foto opcional<input type="file" accept="image/*" capture="environment"></label><button>Guardar inspección</button></form></section><section class="panel"><div class="bar hide-print"><h2>Historial local</h2><button id="export" class="secondary">Exportar CSV</button></div><label class="hide-print">Buscar por lote o responsable<input type="search"></label><div class="bar hide-print"><label><input type="checkbox" id="pending"> Solo abiertos</label><button id="guard" class="secondary">CSV para Guardia</button><button id="guard-json" class="secondary">JSON v1 para Guardia</button></div><div id="reports"></div></section></div>';
let records = [];
let busy = false;
const exclusive = fn => async (...args) => {
  if (busy) throw Error("Espera a que termine la operación actual.");
  busy = true;
  try { return await fn(...args); } catch(error) { if(error instanceof LocalConflictError) { $("#resolution").close(); await refresh(); } throw error; } finally { busy = false; }
};
backupControls("campo",db,refresh,run,message,download,exclusive);
const pending = (t) => t.failed && !t.closed;
$("#pending").onchange = show;
$("#guard").onclick = () => {
  const open = records.filter(pending);
  const lines = open.map((t) =>
    [
      t.id,
      "calidad",
      t.priority || "media",
      Math.max(0, Math.floor((Date.now() - Date.parse(t.created)) / 60000)),
      "abierto",
    ].join(";"),
  );
  download(
    "campo-guardia.csv",
    "ticket;tipo;prioridad;minutos;estado\r\n" + lines.join("\r\n"),
  );
  message(
    "Carga este archivo en Guardia. Solo incluye el ID, categoría, prioridad, antigüedad y estado de los hallazgos abiertos.",
  );
};
$("#guard-json").onclick = run(exclusive(async () => {
  const envelope=campoIncidents(await db.all());
  download("campo-incidencias-"+envelope.id+".json",JSON.stringify(envelope,null,2));
  message("Propuesta de entrega local: "+envelope.records.length+" hallazgos abiertos, solo ID y clasificación. Importa y revisa en Guardia; no sincroniza ni envía datos.");
}));
$("#app").insertAdjacentHTML(
  "beforeend",
  '<dialog id="resolution"><h2>Verificar corrección</h2><p id="item"></p><form><label>Quién verifica<input required name="reviewer" maxlength="45"></label><label>Resultado de la verificación<textarea required minlength="5" maxlength="300" name="proof"></textarea></label><div class="bar"><button class="secondary" type="button">Cancelar</button><button>Registrar cierre</button></div></form></dialog>',
);
let selected;
$("#resolution button").onclick = () => $("#resolution").close();
$("#resolution form").onsubmit = run(exclusive(async (e) => {
  const f = new FormData(e.target);
  const reviewer = f.get("reviewer").trim(),
    proof = f.get("proof").trim();
  if (!reviewer || proof.length < 5) {
    $("#item").textContent = "Escribe nombre y resultado de la verificación.";
    return;
  }
  // Re-read the selected record before saving the verification.
  const current = records.find(t=>t.id===selected?.id);
  if (!current || current.closed || !current.failed) throw Error("El hallazgo ya no está abierto.");
  await db.put({
    ...current,
    closed: { reviewer, proof, date: new Date().toISOString() },
  }, records);
  $("#resolution").close();
  await refresh();
}));
function action(t) {
  if (!t.failed) return "";
  const c = t.closed;
  return (
    '<div class="finding"><b>' +
    esc(t.priority || "media") +
    " · " +
    esc(t.assignee || "Sin asignar") +
    "</b><p>" +
    esc(t.action || t.notes) +
    "</p><small>" +
    esc(t.id) +
    "</small>" +
    (c
      ? "<p>Cierre · " +
        esc(c.reviewer) +
        " · " +
        esc(c.proof) +
        " · " +
        new Date(c.date).toLocaleString("es-CO") +
        "</p>"
      : '<button class="hide-print" data-finish="' +
        esc(t.id) +
        '">Verificar y cerrar</button>') +
    "</div>"
  );
}

function show() {
  const query = $("[type=search]").value.trim().toLowerCase();
  const list = records.filter(
    (t) =>
      (!$("#pending").checked || pending(t)) &&
      [t.lot, t.owner, t.site, t.id, t.assignee]
        .join(" ")
        .toLowerCase()
        .includes(query),
  );
  const failed = records.filter((x) => x.failed).length;
  $(".metrics").innerHTML =
    card("Revisiones", records.length) +
    card("Conformes", records.length - failed) +
    card("Por resolver", records.filter(pending).length);
  $("#guard").disabled = !records.some(pending);
  $("#reports").innerHTML =
    list
      .map(
        (t) =>
          '<article style="padding:16px 0;border-top:1px solid var(--line);overflow-wrap:anywhere"><div class="bar"><h2>' +
          esc(t.lot) +
          '</h2><span class="badge ' +
          (t.failed ? "warn" : "") +
          '">' +
          (t.closed ? "Corregido" : t.failed ? "Revisar" : "Conforme") +
          "</span></div><p>" +
          esc([t.site, t.owner].filter(Boolean).join(" · ")) +
          " · " +
          new Date(t.created).toLocaleString("es-CO") +
          "</p>" +
          checks
            .map(
              (c, i) =>
                '<div class="bar" style="margin:8px 0">' +
                c +
                "<b>" +
                esc(t.values[i]) +
                "</b></div>",
            )
            .join("") +
          "<p>" +
          esc(t.notes) +
          "</p>" +
          action(t) +
          (t.image
            ? '<img style="max-width:100%;max-height:260px" src="' +
              esc(t.image) +
              '" alt="Evidencia">'
            : "") +
          '<div class="bar hide-print" style="margin-top:16px"><button data-print>Imprimir / PDF</button><button class="danger" data-delete="' +
          esc(t.id) +
          '">Eliminar</button></div></article>',
      )
      .join("") ||
    "<p>No hay inspecciones que mostrar. Los informes se guardan únicamente en este dispositivo.</p>";
  $("#export").disabled = !list.length;
  $("#export").onclick = () =>
    csv("inspecciones", [
      [
        "ID",
        "Sede",
        "Fecha",
        "Lote",
        "Responsable",
        ...checks,
        "Notas",
        "Acción",
        "Asignación",
        "Prioridad",
        "Verificación",
        "Resultado",
        "Cierre",
      ],
      ...list.map((t) => [
        t.id,
        t.site,
        t.created,
        t.lot,
        t.owner,
        ...t.values,
        t.notes,
        t.action,
        t.assignee,
        t.priority,
        t.closed?.reviewer,
        t.closed?.proof,
        t.closed?.date,
      ]),
    ]);
}
async function refresh() {
  records = (await db.all()).sort((a, b) => b.created.localeCompare(a.created));
  show();
}
$("[type=search]").oninput = show;
$("#reports").onclick = run(exclusive(async (e) => {
  if (e.target.dataset.finish) {
    selected = records.find((t) => t.id === e.target.dataset.finish);
    $("#resolution form").reset();
    $("#item").textContent =
      selected.lot + " · " + (selected.action || selected.notes);
    $("#resolution").showModal();
  }
  if (e.target.hasAttribute("data-print")) {
    const article = e.target.closest("article");
    const others = [...document.querySelectorAll("article")].filter(
      (a) => a !== article,
    );
    others.forEach((a) => (a.hidden = true));
    window.print();
    others.forEach((a) => (a.hidden = false));
  }
  if (
    e.target.dataset.delete &&
    confirm("¿Eliminar esta inspección del dispositivo?")
  ) {
    await db.remove(e.target.dataset.delete,records);
    await refresh();
  }
}));
$("form").onsubmit = run(exclusive(async (e) => {
  const f = new FormData(e.target),
    values = checks.map((_, i) => f.get("c" + i));
  const lot = f.get("lot").trim(),
    owner = f.get("owner").trim(),
    notes = f.get("notes").trim();
  const failed = values.includes("Hallazgo");
  const [site, action, assignee, priority] = [
    "site",
    "action",
    "assignee",
    "priority",
  ].map((k) => f.get(k).trim());
  if (!site) throw Error("Especifica una sede.");
  if (!values.every(x => ["Conforme","Hallazgo","No aplica"].includes(x))) throw Error("Evalúa todos los puntos.");
  if (failed && (!action || !assignee))
    throw Error("Indica la corrección necesaria y quién la realizará.");
  if (!lot || !owner || values.every((x) => x === "No aplica"))
    throw Error("Completa lote, responsable y al menos una evaluación.");
  if (failed && !notes) throw Error("Describe el hallazgo antes de guardar.");
  const btn = $("form button");
  btn.disabled = true;
  try {
    const image = await thumbnail($("[type=file]").files[0]);
    await db.add({
      id: crypto.randomUUID(),
      created: new Date().toISOString(),
      values,
      site,
      action,
      assignee,
      priority,
      lot,
      owner,
      notes,
      failed,
      image,
    }, records);
    e.target.reset();
    $("#pending").checked = false;
    $("[type=search]").value = "";
    await refresh();
    message("Inspección guardada en este dispositivo.");
    $("#reports").scrollIntoView();
  } finally {
    btn.disabled = false;
  }
}));
run(exclusive(refresh))();
