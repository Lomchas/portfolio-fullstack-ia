import { offline, database } from "../offline.mjs";
import { $, shell, run, esc, csv, card, message, table } from "../shared.mjs";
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
$("#app").innerHTML =
  '<div class="metrics"></div><div class="grid"><div><section class="panel"><h2>Entrada de conteo</h2><form id="count"><label>Código<input name="code" required maxlength="40" list="codes" autocomplete="off" placeholder="Ej. 77001"></label><datalist id="codes"></datalist><label>Unidades encontradas<input type="number" inputmode="numeric" name="qty" required value="1" min="0" max="99999"></label><button>Sumar al conteo</button></form><div class="bar"><button class="secondary" id="camera">Leer con cámara</button><button class="secondary" id="undo">Deshacer último</button></div><video muted playsinline hidden style="width:100%"></video><p>Un conteo de cero confirma una ausencia. Toca un código en la tabla para seleccionarlo.</p></section><details style="margin-top:12px"><summary>Agregar referencia</summary><form id="new"><label>Código<input name="code" maxlength="40" required></label><label>Nombre<input required maxlength="54" name="product"></label><label>Existencia esperada<input name="qty" type="number" min="0" max="999999" required></label><button>Agregar al catálogo</button></form></details></div><section class="panel"><div class="bar"><h2>Inventario físico</h2><button id="out" class="secondary">CSV</button></div><div class="track"><i></i></div><div id="items"></div><button id="close">Cerrar corte</button><p>El cierre guarda una copia local e inicia un conteo en blanco con los mismos saldos esperados.</p><div id="history"></div></section></div>';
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
  catalog = [
    ...seed,
    ...records
      .filter((x) => x.kind === "sku")
      .map((x) => [x.code, x.name, x.qty]),
  ];
  const last = records.findLastIndex((x) => x.kind === "close");
  events = records.slice(last + 1).filter((x) => x.kind === "add");
  const rows = data(),
    done = rows.filter((r) => r[4] !== "");
  $(".metrics").innerHTML =
    card("Referencias", catalog.length) +
    card("Contadas", done.length) +
    card("Diferencias", done.filter((r) => r[4]).length);
  $(".track i").style.width = (done.length * 100) / catalog.length + "%";
  $("#items").innerHTML = table(titles, rows);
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
        new Date(c.time).toLocaleString("es-CO") +
        "</button></p>",
    )
    .join("");
  $("#history").onclick = (e) => {
    if (e.target.dataset.index != null)
      csv("corte", [titles, ...history[e.target.dataset.index].rows]);
  };
}
async function save(kind, item) {
  await db.add({
    id: kind === "sku" ? "sku-" + item.code : crypto.randomUUID(),
    kind,
    time: Date.now(),
    ...item,
  });
  await render();
}
$("#count").onsubmit = run(async (e) => {
  const code = field.value.trim();
  if (!catalog.some((c) => c[0] === code))
    throw Error("Código desconocido. Agrega la referencia primero.");
  const qty = +new FormData(e.target).get("qty");
  await save("add", { qty, code });
  e.target.reset();
  field.focus();
  message(code + " · " + qty + " unidades registradas");
});
$("#new").onsubmit = run(async (e) => {
  const f = new FormData(e.target),
    code = f.get("code").trim(),
    name = f.get("product").trim();
  if (!name || !code || catalog.some((c) => c[0] === code))
    throw Error("Revisa el nombre y el código único.");
  await save("sku", { name, code, qty: +f.get("qty") });
  e.target.reset();
  field.value = code;
  field.focus();
});
$("#undo").onclick = run(async () => {
  await db.remove(events.at(-1).id);
  await render();
});
$("#out").onclick = () => csv("conteo", [titles, ...data()]);
$("#close").onclick = run(async () => {
  if (confirm("¿Cerrar y guardar el corte actual?"))
    await save("close", { rows: data() });
});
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
run(render)();
