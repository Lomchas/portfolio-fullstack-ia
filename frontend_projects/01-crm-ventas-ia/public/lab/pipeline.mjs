import {
  shell,
  esc,
  $,
  card,
  table,
  download,
  run,
  message,
} from "./shared.mjs";
import { encode } from "./batch.mjs";
export function mount({ config, sample, processBatch }) {
  const id = document.body.dataset.id;
  shell("Automatización / Procesamiento por lotes", config.desc);
  $("#app").innerHTML =
    '<div class="metrics"></div><div class="grid"><section class="panel"><div class="bar"><h2>Datos de entrada</h2><button class="secondary" id="sample">Plantilla CSV</button></div><form><label>CSV simple · separador punto y coma<textarea rows="10" spellcheck="false"></textarea></label><label>Cargar archivo local<input type="file" accept=".csv"></label><label>' +
    config.label +
    '<input type="number" required min="' +
    config.min +
    '" max="' +
    config.max +
    '" value="' +
    config.value +
    '"></label><button>Procesar lote →</button></form><p>Los datos se procesan en este dispositivo. Hasta 2.000 filas sin comillas ni campos con punto y coma.</p></section><section class="panel" id="output" aria-live="polite"></section></div>';
  const field = $("textarea");
  field.value = sample;
  $("#sample").onclick = () => download(id + "-ejemplo.csv", "\uFEFF" + sample);
  function clear() {
    $("#output").textContent =
      "Ejecuta el proceso para actualizar los resultados.";
    $(".metrics").innerHTML = "";
  }
  $("form").oninput = clear;
  $("input[type=file]").onchange = run(async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 500000) throw Error("Archivo demasiado grande");
    field.value = await file.text();
    $("form").requestSubmit();
  });
  $("form").onsubmit = run(() => {
    clear();
    const r = processBatch(field.value, $("input[type=number]").valueAsNumber);
    $(".metrics").innerHTML = r.metrics.map((m) => card(...m)).join("");
    const max = Math.max(1, ...r.groups.map((g) => g[1]));
    $("#output").innerHTML =
      '<div class="bar"><h2>' +
      (id === "abasto" ? "Unidades por proveedor" : "Alertas por equipo") +
      '</h2><span class="badge">' +
      r.duplicates +
      " duplicados omitidos</span></div>" +
      r.groups
        .map(
          ([k, v]) =>
            '<div><div class="bar"><small>' +
            esc(k) +
            "</small><b>" +
            v +
            '</b></div><div class="track"><i style="width:' +
            (100 * v) / max +
            '%"></i></div></div>',
        )
        .join("") +
      table(r.columns, r.rows) +
      '<div class="bar"><button id="out">Exportar acciones (' +
      r.output.length +
      ')</button><button class="secondary" id="report">Informe JSON</button></div><p>' +
      esc(r.note) +
      "</p>";
    $("#out").onclick = () =>
      download(id + ".csv", encode([r.columns, ...r.output]));
    $("#report").onclick = () =>
      download(id + ".json", JSON.stringify(r, null, 2));
  });
  $("form").requestSubmit();
}
