export const $ = (s) => document.querySelector(s);
export const esc = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
export const num = (n) => n.toLocaleString("es-CO");
export const message = (t) => {
  const n = $("#status");
  n.textContent = t;
  if (t && n.getBoundingClientRect().bottom < 0)
    n.scrollIntoView({ block: "center" });
};
export const card = (a, b) =>
  '<div class="metric">' + esc(a) + "<b>" + esc(b) + "</b></div>";
export function shell(section, desc) {
  const id = document.body.dataset.id;
  const guide = {
    reconix: [
      "Conciliación de caja",
      "Importa el banco y el libro en CSV. Compara fecha, referencia e importe. Abre una partida dudosa, elige el asiento correcto y documenta tu decisión antes de exportar.",
    ],
    ruta: [
      "Despacho de entregas",
      "El primer punto es la base. Carga tus paradas, decide si hay regreso y calcula. Para usar distancias por carretera, añade una matriz dirigida en kilómetros. Descarga la hoja de ruta.",
    ],
    orbita: [
      "Control de entregas",
      "Configura una fecha inicial. Asigna responsables y dependencias a las tareas. Resuelve los cruces de agenda antes de exportar el cronograma.",
    ],
    campo: [
      "Recepción de mercancía",
      "Evalúa el lote y documenta cada hallazgo. Registra la corrección cuando se resuelva o pasa los pendientes a Guardia mediante CSV.",
    ],
    conteo: [
      "Auditoría de existencias",
      "Importa el catálogo de tu sede antes de empezar. Cuenta sin ver el saldo esperado, revisa las diferencias y guarda el cierre con su responsable.",
    ],
    guardia: [
      "Mesa de servicio",
      "Carga un lote, define cuándo alertar y clasifica los casos. Asigna responsables y descarga la cola de cada equipo. Los avisos no se envían automáticamente.",
    ],
    abasto: [
      "Compras por proveedor",
      "Carga las ventas y los saldos. Revisa los empaques, precios y presupuesto. Descarga la propuesta de compra por proveedor. No se hacen compras automáticas.",
    ],
  }[id];
  const icon = {
    reconix: "M3 6H19L15 2 M21 18H5L9 22 M5 12H19",
    ruta: "M4 5H17Q23 5 19 10L6 14Q0 19 8 19H21 M17 15L21 19L17 23",
    orbita: "M3 5H12M8 12H20M15 19H22M5 3V21",
    campo: "M6 4H3V22H21V4H18 M8 2H16V6H8Z M7 14L11 17L17 10",
    conteo: "M3 2V22M7 2V22M14 2V22M17 2V22M22 2V22",
    guardia: "M12 2L22 20H2Z M12 9V13M12 16V16.3",
    abasto: "M2 7L12 2L22 7V17L12 22L2 17Z M2 7L12 12L22 7M12 12V22",
  }[id];
  document.body.innerHTML = `<header><a href="https://portfolio-daniellosada.vercel.app/web-portfolio">← Portafolio</a><nav><button class="tips" id="tips">Cómo usar</button><a href="https://github.com/Lomchas/portfolio-fullstack-ia">GitHub ↗</a></nav></header>
  <main><div class="intro"><span class="stamp"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="29" height="29"><path d="${icon}"/></svg></span><div><small>${guide[0]}</small><h1>${esc(document.title)}</h1></div><p>${esc(desc)}</p></div>
  <div id="status" role="status"></div><div id="app"></div><footer>Daniel Losada · <a href="https://portfolio-daniellosada.vercel.app/cv">CV ↗</a> · Los ejemplos usan datos ficticios.</footer></main>
  <dialog id="guide"><h2>${guide[0]}</h2><p>${guide[1]}</p><button>Entendido</button></dialog>`;
  $("#tips").onclick = () => $("#guide").showModal();
  $("#guide button").onclick = () => $("#guide").close();
}
export function table(titles, rows) {
  return (
    '<div class="scroll"><table><thead><tr>' +
    titles.map((t) => "<th>" + esc(t) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (row) =>
          "<tr>" +
          row.map((cell) => "<td>" + esc(cell) + "</td>").join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
export function download(name, content) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(
    new Blob([content], { type: "application/octet-stream" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
export function csv(name, rows) {
  const safe = (x) => {
    const t = String(x ?? "");
    return (
      '"' +
      (typeof x === "string" && /^\s*[=+@-]/.test(t) ? "'" : "") +
      t.replaceAll('"', '""') +
      '"'
    );
  };
  download(
    name + ".csv",
    "\uFEFF" + rows.map((r) => r.map(safe).join(";")).join("\r\n"),
  );
}
export function run(fn) {
  return async (e) => {
    e?.preventDefault();
    message("");
    try {
      await fn(e);
    } catch (err) {
      message(err.message);
    }
  };
}
export function persistence(key, seed) {
  const read = () =>
    JSON.parse(localStorage.getItem(key) ?? "null") ?? structuredClone(seed);
  return {
    read,
    save: (value) => localStorage.setItem(key, JSON.stringify(value)),
  };
}
