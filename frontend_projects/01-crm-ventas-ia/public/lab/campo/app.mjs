import { offline, database, thumbnail } from "../offline.mjs";
import { shell, $, esc, card, run, message, csv } from "../shared.mjs";
shell(
  "Móvil / Inspecciones",
  "Registra una revisión en campo, adjunta evidencia y genera un informe desde el teléfono.",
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
  '<div class="metrics hide-print"></div><div class="grid"><section class="panel hide-print"><h2>Inspección de recepción</h2><form><label>Lote o referencia<input name="lot" required maxlength="42" placeholder="Ej. LT-403"></label><label>Responsable<input required name="owner" maxlength="50"></label>' +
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
  '<label>Observaciones<textarea name="notes" rows="3" maxlength="500" placeholder="Detalla cualquier hallazgo"></textarea></label><label>Foto opcional<input type="file" accept="image/*" capture="environment"></label><button>Guardar inspección</button></form></section><section class="panel"><div class="bar hide-print"><h2>Historial local</h2><button id="export" class="secondary">Exportar CSV</button></div><label class="hide-print">Buscar por lote o responsable<input type="search"></label><div id="reports"></div></section></div>';
let records = [];
function show() {
  const query = $("[type=search]").value.trim().toLowerCase();
  const list = records.filter((t) =>
    (t.lot + " " + t.owner).toLowerCase().includes(query),
  );
  const failed = records.filter((x) => x.failed).length;
  $(".metrics").innerHTML =
    card("Revisiones", records.length) +
    card("Conformes", records.length - failed) +
    card("Con hallazgos", failed);
  $("#reports").innerHTML =
    list
      .map(
        (t) =>
          '<article style="padding:16px 0;border-top:1px solid var(--line);overflow-wrap:anywhere"><div class="bar"><h2>' +
          esc(t.lot) +
          '</h2><span class="badge ' +
          (t.failed ? "warn" : "") +
          '">' +
          (t.failed ? "Revisar" : "Conforme") +
          "</span></div><p>" +
          esc(t.owner) +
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
          (t.image
            ? '<img style="max-width:100%;max-height:260px" src="' +
              esc(t.image) +
              '" alt="Evidencia">'
            : "") +
          '<div class="bar hide-print" style="margin-top:16px"><button data-print>Imprimir / PDF</button><button class="danger" data-delete="' +
          t.id +
          '">Eliminar</button></div></article>',
      )
      .join("") ||
    "<p>No hay inspecciones que mostrar. Los informes se guardan únicamente en este dispositivo.</p>";
  $("#export").disabled = !list.length;
  $("#export").onclick = () =>
    csv("inspecciones", [
      ["Fecha", "Lote", "Responsable", ...checks, "Notas"],
      ...list.map((t) => [t.created, t.lot, t.owner, ...t.values, t.notes]),
    ]);
}
async function refresh() {
  records = (await db.all()).sort((a, b) => b.created.localeCompare(a.created));
  show();
}
$("[type=search]").oninput = show;
$("#reports").onclick = run(async (e) => {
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
    await db.remove(e.target.dataset.delete);
    await refresh();
  }
});
$("form").onsubmit = run(async (e) => {
  const f = new FormData(e.target),
    values = checks.map((_, i) => f.get("c" + i));
  const lot = f.get("lot").trim(),
    owner = f.get("owner").trim(),
    notes = f.get("notes").trim();
  const failed = values.includes("Hallazgo");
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
      lot,
      owner,
      notes,
      failed,
      image,
    });
    e.target.reset();
    $("[type=search]").value = "";
    await refresh();
    message("Inspección guardada en este dispositivo.");
    $("#reports").scrollIntoView();
  } finally {
    btn.disabled = false;
  }
});
run(refresh)();
