import { conteoAdjustments } from "../mobile-handoff.mjs";
import { backupControls } from "../mobile-backup.mjs";
import { readFile } from "../csv.mjs";
import { offline, database, LocalConflictError } from "../offline.mjs";
import { $, shell, run, esc, csv, card, message, table, download } from "../shared.mjs";
offlineSetup();
function offlineSetup() {
  shell(
    "Móvil / Inventario",
    "Cuenta productos por código, revisa las diferencias y cierra un corte de inventario sin conexión.",
  );
  offline();
}
const db = database("conteo");
const seed = [
  ["77001", "Café de origen", 16],
  ["77002", "Granola", 12],
  ["77003", "Café frío", 24],
];
let records = [],
  catalog,
  events;
let busy = false;
const exclusive = fn => async (...args) => {
  if (busy) throw Error("Espera a que termine la operación actual.");
  busy = true;
  try { return await fn(...args); } catch(error) { if(error instanceof LocalConflictError) await render(); throw error; } finally { busy = false; }
};
$("#app").innerHTML =
  '<div class="metrics"></div><div class="grid"><div><section class="panel"><h2>Entrada de conteo</h2><form id="count"><label>Código<input name="code" required maxlength="40" list="codes" autocomplete="off" placeholder="Ej. 77001"></label><datalist id="codes"></datalist><label>Unidades encontradas<input type="number" inputmode="numeric" name="qty" required value="1" min="0" max="99999"></label><button>Sumar al conteo</button></form><div class="bar"><button class="secondary" id="camera">Leer con cámara</button><button class="secondary" id="undo">Deshacer último</button></div><video muted playsinline hidden style="width:100%"></video><p>Un conteo de cero confirma una ausencia. Toca un código en la tabla para seleccionarlo.</p></section><details style="margin-top:12px"><summary>Agregar referencia</summary><form id="new"><label>Código<input name="code" maxlength="40" required></label><label>Nombre<input required maxlength="54" name="product"></label><label>Existencia esperada<input name="qty" type="number" min="0" max="999999" required></label><button>Agregar al catálogo</button></form></details></div><section class="panel"><div class="bar"><h2>Inventario físico</h2><button id="out" class="secondary">CSV</button></div><div class="track"><i></i></div><div id="items"></div><button id="close">Revisar y cerrar</button><p>Desmarca el conteo ciego para revisar diferencias, corregir cantidades o exportar. El cierre inicia otro conteo con los mismos saldos esperados.</p><div id="history"></div></section></div>';
$(".grid").insertAdjacentHTML(
  "beforebegin",
  `<section class="panel"><div class="bar"><h2 id="warehouse"></h2><label><input id="blind" type="checkbox" checked> Conteo ciego</label><button id="template" class="secondary">Plantilla CSV</button></div><details><summary>Configurar sede e importar catálogo</summary><form id="setup"><label>Sede<input required name="site" maxlength="48"></label><label>Catálogo CSV · codigo, producto, esperado<input type="file" required accept=".csv"></label><p>Importa antes de contar. El catálogo nuevo sustituye las referencias de ejemplo y conserva los cierres anteriores.</p><button>Usar catálogo</button></form></details></section>`,
);
backupControls("conteo",db,render,run,message,download,exclusive);
$("#template").onclick = () =>
  csv("catalogo", [["codigo", "producto", "esperado"], ...seed]);
$("#blind").onchange = run(exclusive(render));
$("#setup").onsubmit = run(exclusive(async (e) => {
  const f = new FormData(e.target),
    site = f.get("site").trim();
  const { headers, rows } = await readFile(
    $("#setup input[type=file]").files[0],
    500,
  );
  if (
    !site ||
    headers.join(",") !== "codigo,producto,esperado" ||
    new Set(rows.map((r) => r[0])).size !== rows.length ||
    rows.some(
      ([c, n, x]) =>
        !c || c.length > 40 || !n || n.length > 60 || !/^\d{1,6}$/.test(x),
    )
  )
    throw Error("Revisa sede, columnas, códigos únicos y existencias enteras.");
  if (events.length)
    throw Error("Hay un conteo en curso. Ciérralo antes de importar.");
  if (
    !confirm("¿Sustituir el catálogo actual por " + rows.length + " productos?")
  )
    return;
  await save("catalog", { site, items: rows.map(([c, n, q]) => [c, n, +q]) });
  e.target.reset();
  message("Catálogo importado");
}));
let site;
const field = $("#count input");
const titles = ["Código", "Producto", "Esperado", "Real", "Diferencia"];
const data = () =>
  catalog.map(([code, name, n]) => {
    const found = events.filter((e) => e.code === code);
    const sum = found.reduce((s, e) => s + e.qty, 0);
    return [
      code,
      name,
      n,
      found.length ? sum : "Pendiente",
      found.length ? sum - n : "",
    ];
  });
async function render() {
  records = (await db.all()).sort((a, b) => a.time - b.time);
  const start = records.findLastIndex((r) => r.kind === "catalog");
  const active = records[start];
  site = active?.site || "Inventario de ejemplo";
  $("#warehouse").textContent = site;
  catalog = [
    ...(active?.items || seed),
    ...records
      .slice(start + 1)
      .filter((x) => x.kind === "sku")
      .map((x) => [x.code, x.name, x.qty]),
  ];
  const last = Math.max(
    start,
    records.findLastIndex((x) => x.kind === "close"),
  );
  events = records.slice(last + 1).filter((x) => x.kind === "add");
  const rows = data(),
    done = rows.filter((r) => r[4] !== "");
  $(".metrics").innerHTML =
    card("Referencias", catalog.length) +
    card("Contadas", done.length) +
    card("Por contar", rows.length - done.length);
  $(".track i").style.width = (done.length * 100) / catalog.length + "%";
  const blind = $("#blind").checked;
  $("#items").innerHTML = blind
    ? table(
        ["Código", "Producto", "Conteo"],
        rows.map((r) => [r[0], r[1], r[3]]),
      )
    : table(titles, rows);
  $("#out").disabled = blind;
  if (!blind) {
    document.querySelectorAll("#items tbody tr").forEach((tr, i) => {
      if (rows[i][4]) {
        tr.style.background = "#fff3d9";
        const btn = document.createElement("button");
        btn.className = "secondary";
        btn.textContent = "Recontar";
        btn.onclick = run(exclusive(async () => {
          const x = prompt(
            "Conteo de verificación para " +
              rows[i][1] +
              ". Sustituye el total físico anterior.",
          );
          if (x === null) return;
          if (!/^\d{1,6}$/.test(x)) throw Error("Revisa las unidades");
          await save("add", {
            code: rows[i][0],
            qty: Number(x) - rows[i][3],
            type: "recount",
          });
        }));
        tr.lastChild.append(" ", btn);
      }
    });
  }
  document.querySelectorAll("tbody tr").forEach((tr, i) => {
    const cell = tr.cells[0],
      btn = document.createElement("button");
    btn.textContent = rows[i][0];
    btn.className = "secondary";
    btn.onclick = () => {
      field.value = rows[i][0];
      field.focus();
    };
    cell.replaceChildren(btn);
  });
  $("#codes").innerHTML = catalog
    .map(([c, n]) => '<option value="' + esc(c) + '">' + esc(n) + "</option>")
    .join("");
  $("#undo").disabled = !events.length;
  $("#close").disabled = done.length !== rows.length;
  const history = records.filter((r) => r.kind === "close").reverse();
  $("#history").innerHTML = history
    .map(
      (c, i) =>
        '<p style="margin-top:8px"><button class="secondary" data-index="' +
        i +
        '">CSV · ' +
        esc(c.site || "") +
        " · " +
        esc(c.owner || "") +
        " · " +
        new Date(c.time).toLocaleString("es-CO") +
        "</button>" + (c.rows.some(r=>r[4]!==0) ? ' <button class="secondary" data-adjustments="' + esc(c.id) + '">Propuesta JSON v1 para Norte</button>' : "") + "</p>",
    )
    .join("");
  $("#history").onclick = run(exclusive(async (e) => {
    if (e.target.dataset.adjustments != null) {
      const envelope=conteoAdjustments(await db.all(),e.target.dataset.adjustments);
      download("conteo-ajustes-"+envelope.id+".json",JSON.stringify(envelope,null,2));
      message("Propuesta de "+envelope.records.length+" diferencias exportada. Norte debe revisar sede, producto, esperado y total; no se ha ajustado stock.");
      return;
    }
    if (e.target.dataset.index != null) {
      const c = history[e.target.dataset.index];
      csv("corte", [
        ["Sede", "Responsable", "Cierre", "Nota", ...titles],
        ...c.rows.map((r) => [
          c.site,
          c.owner,
          new Date(c.time).toISOString(),
          c.note,
          ...r,
        ]),
      ]);
    }
  }));
}
async function save(kind, item) {
  await db.add({
    id: crypto.randomUUID(),
    kind,
    time: Math.max(Date.now(), (records.at(-1)?.time ?? 0) + 1),
    ...item,
  }, records);
  await render();
}
$("#count").onsubmit = run(exclusive(async (e) => {
  const code = field.value.trim();
  if (!catalog.some((c) => c[0] === code))
    throw Error("Código desconocido. Agrega la referencia primero.");
  const qty = +new FormData(e.target).get("qty");
  const current = data().find(r=>r[0]===code)?.[3];
  if (!Number.isSafeInteger(qty) || qty<0 || qty>99999 || (typeof current==="number" ? current : 0)+qty>999999)
    throw Error("Ingresa unidades enteras entre 0 y 99.999, sin superar 999.999 de total.");
  await save("add", { qty, code });
  e.target.reset();
  field.focus();
  message(code + " · " + qty + " unidades registradas");
}));
$("#new").onsubmit = run(exclusive(async (e) => {
  const f = new FormData(e.target),
    code = f.get("code").trim(),
    name = f.get("product").trim();
  if (!name || !code || catalog.some((c) => c[0] === code))
    throw Error("Revisa el nombre y el código único.");
  const qty = +f.get("qty");
  if (catalog.length >= 500 || !Number.isSafeInteger(qty) || qty < 0 || qty>999999) throw Error("Máximo 500 referencias; existencia entera de 0 a 999.999.");
  await save("sku", { name, code, qty });
  e.target.reset();
  field.value = code;
  field.focus();
}));
$("#undo").onclick = run(exclusive(async () => {
  if (!events.length) return;
  await db.remove(events.at(-1).id,records);
  await render();
}));
$("#out").onclick = () => csv("conteo", [titles, ...data()]);
$("#close").onclick = run(exclusive(async () => {
  if (!catalog.length || data().some(r => typeof r[3] !== "number")) throw Error("Termina todas las referencias antes de cerrar.");
  if ($("#blind").checked) {
    $("#blind").checked = false;
    await render();
    message("Revisa las diferencias y pulsa de nuevo para cerrar.");
    return;
  }
  const owner = prompt("Responsable del cierre")?.trim();
  if (!owner) return;
  if (owner.length > 100) throw Error("Nombre de responsable: máximo 100 caracteres.");
  const issues = data().filter((r) => r[4] !== 0).length;
  const note = issues
    ? prompt(
        issues + " diferencias. Indica el motivo o la acción pendiente.",
      )?.trim()
    : "Sin diferencias";
  if (note && note.length > 2000) throw Error("Nota: máximo 2.000 caracteres.");
  if (!note) throw Error("Cierre cancelado. Documenta las diferencias.");
  if (confirm("¿Guardar el corte y comenzar uno nuevo?")) {
    await save("close", { site, owner, note, rows: data() });
    $("#blind").checked = true;
    await render();
  }
}));
const video = $("video");
let timer;
function stop() {
  clearTimeout(timer);
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  video.hidden = true;
  $("#camera").textContent = "Leer con cámara";
}
$("#camera").onclick = run(async () => {
  if (video.srcObject) return stop();
  if (!window.BarcodeDetector)
    throw Error(
      "El navegador no ofrece lectura de códigos. Usa el teclado o un lector USB.",
    );
  const detector = new BarcodeDetector();
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
    });
    video.hidden = false;
    await video.play();
    $("#camera").textContent = "Detener cámara";
    const scan = async () => {
      if (!video.srcObject) return;
      try {
        const hits = await detector.detect(video);
        if (hits.length) {
          field.value = hits[0].rawValue;
          stop();
          field.focus();
        } else timer = setTimeout(scan, 350);
      } catch {
        stop();
        message("No se pudo leer. Escribe el código.");
      }
    };
    scan();
  } catch (e) {
    stop();
    throw e;
  }
});
window.addEventListener("pagehide", stop);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
run(exclusive(render))();
