import { shell, $, run, download, message } from "./shared.mjs";
import { serializeSession, parseSession } from "./session.mjs";
export function mount(
  { config, sample, processBatch },
  display,
  extra = "",
  hint = "",
  session = null,
) {
  const id = document.body.dataset.id;
  shell("Automatización", config.desc);
  $("#app").innerHTML =
    `<section class="panel hide-print batch"><div class="bar"><h2 id="filename">Lote de ejemplo</h2><button class="secondary" id="sample">Plantilla CSV</button></div>
 <form id="batch"><label>Importar archivo CSV<input type="file" accept=".csv,.txt"></label>
 <label>${config.label}<input id="param" type="number" required min="${config.min}" max="${config.max}" value="${config.value}"></label>
 ${extra}<button>Procesar lote</button></form>${session ? `<div class="bar"><button type="button" class="secondary" id="save-session" disabled>Guardar sesión JSON</button><label>Retomar sesión JSON<input id="restore-session" type="file" accept=".json,application/json"></label></div><p>La sesión se conserva en el archivo que guardes; incluye datos del lote. Compártelo solo con personas autorizadas.</p>` : ""}<details><summary>Formato y origen de los datos</summary><p>Procesamiento local · CSV separado por punto y coma, sin comillas. Máximo 2.000 filas. ${hint}</p><label>Editar datos de entrada<textarea rows="7" spellcheck="false"></textarea></label></details></section><div class="metrics"></div><section class="panel" id="output"></section>`;
  const field = $("textarea"),
    upload = $("input[type=file]");
  field.value = sample;
  $("#sample").onclick = () => download(id + "-ejemplo.csv", "\uFEFF" + sample);
  let previous,
    revision = 0,
    loaded = true;
  function invalidate() {
    $("#output").textContent = "Procesa el lote para aplicar los cambios.";
    $(".metrics").innerHTML = "";
    message("");
    if (session) $("#save-session").disabled = true;
  }
  $("#batch").oninput = invalidate;
  field.oninput = () => {
    revision++;
    invalidate();
    upload.value = "";
    loaded = true;
    $("#filename").textContent = "Datos editados";
  };
  upload.onchange = run(async () => {
    const file = upload.files[0];
    if (!file) return;
    const job = ++revision;
    loaded = false;
    invalidate();
    field.value = "";
    $("#filename").textContent = file.name;
    if (file.size > 500000) throw Error("Archivo de más de 500 KB");
    const raw = await file.text();
    if (job !== revision) return;
    field.value = raw;
    loaded = true;
    $("#batch").requestSubmit();
  });
  const policy = () => Object.fromEntries(
    Object.entries(Object.fromEntries(new FormData($("#batch"))))
      .filter(([key]) => ["alta", "media", "baja"].includes(key)),
  );
  if (session) {
    $("#save-session").onclick = run(() => download(
      id + "-sesion.json",
      serializeSession(id, field.value, $("#param").valueAsNumber, policy(), session.capture()),
    ));
    $("#restore-session").onchange = run(async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const job = ++revision;
      try {
        if (file.size > 1600000) throw Error("Sesión demasiado grande.");
        const restored = parseSession(await file.text(), id, processBatch, session.validate);
        if (job !== revision) return;
        field.value = restored.raw;
        $("#param").value = restored.param;
        for (const [key, value] of Object.entries(restored.policy))
          $(`[name="${key}"]`).value = value;
        upload.value = "";
        loaded = true;
        $("#filename").textContent = "Sesión restaurada";
        display(restored.result, false, restored.state);
        previous = field.value;
        $("#save-session").disabled = false;
      } finally { e.target.value = ""; }
    });
  }
  $("#batch").onsubmit = run(() => {
    invalidate();
    if (!loaded) throw Error("Comprueba que el archivo se haya cargado.");
    const r = processBatch(
      field.value,
      $("#param").valueAsNumber,
      policy(),
    );
    display(r, previous === field.value);
    previous = field.value;
    if (session) $("#save-session").disabled = false;
  });
  $("#batch").requestSubmit();
}
