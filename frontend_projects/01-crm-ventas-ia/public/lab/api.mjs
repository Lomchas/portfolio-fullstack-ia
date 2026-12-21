import {
  $,
  esc,
  num,
  card,
  table,
  csv,
  run,
  download,
  shell,
  message,
} from "./shared.mjs";
export function explorer({ id, desc, sample, render }) {
  shell("Backend  /  API REST v1", desc);
  const url = "/api/v1/" + id;
  $("#app").innerHTML =
    '<div class="metrics"></div><div class="grid"><section class="panel"><div class="bar"><h2>Petición</h2><span class="badge">POST ' +
    url +
    '</span></div><p>Prueba con datos ficticios. El servidor calcula el resultado sin guardar el lote.</p><form><label>Entrada JSON<textarea rows="15" spellcheck="false"></textarea></label><div class="bar"><button>Ejecutar API →</button><button type="button" class="secondary" id="reset">Ejemplo</button></div></form><label>Importar JSON<input type="file" accept=".json" /></label></section><div class="panel" id="result" aria-live="polite"></div></div>';
  const field = $("textarea");
  const fill = () => (field.value = JSON.stringify(sample, null, 2));
  fill();
  function clear() {
    $(".metrics").innerHTML = "";
    $("#result").textContent = "Envía la petición para ver el resultado.";
  }
  field.oninput = clear;
  $("input").onchange = run(async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 196608) throw Error("Máximo 192 KiB");
    field.value = await file.text();
    clear();
  });
  $("#reset").onclick = () => {
    fill();
    clear();
  };
  $("form").onsubmit = run(async () => {
    clear();
    const raw = field.value;
    const body = JSON.parse(raw);
    const start = performance.now();
    const btn = $("form button");
    btn.disabled = true;
    try {
      const res = await fetch(url, {
        method: "POST",
        body: raw,
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json();
      if (raw !== field.value) return;
      if (!res.ok) throw Error(res.status + " · " + data.error);
      const { metrics, columns, rows, extra } = render(body, data);
      $(".metrics").innerHTML = metrics.map((m) => card(...m)).join("");
      $("#result").innerHTML =
        '<div class="bar"><h2>Resultado</h2><span class="badge">200 OK · ' +
        Math.round(performance.now() - start) +
        " ms</span></div>" +
        extra +
        table(columns, rows) +
        '<div class="bar"><button id="csv">Exportar CSV</button><button id="json" class="secondary">Respuesta JSON</button></div><details><summary>Ver respuesta</summary><pre>' +
        esc(JSON.stringify(data, null, 2)) +
        "</pre></details>";
      $("#csv").onclick = () => csv(id, [columns, ...rows]);
      $("#json").onclick = () =>
        download(id + ".json", JSON.stringify(data, null, 2));
    } finally {
      btn.disabled = false;
    }
  });
  $("form").requestSubmit();
}
