export const $ = (s) => document.querySelector(s);
export const esc = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
export const num = (n) => n.toLocaleString("es-CO");
export const message = (t) => {
  $("#status").textContent = t;
};
export const card = (a, b) =>
  '<div class="metric">' + esc(a) + "<b>" + esc(b) + "</b></div>";
export function shell(section, desc) {
  const id = document.body.dataset.id;
  const n =
    [
      "orbita",
      "ruta",
      "reconix",
      "campo",
      "conteo",
      "abasto",
      "guardia",
    ].indexOf(id) + 1;
  const art = Array.from(
    { length: 20 },
    (_, i) =>
      '<rect x="' +
      (75 + i * 4) +
      '" y="' +
      (44 + i * 2) +
      '" width="' +
      (245 - 5 * i) +
      '" height="' +
      (185 - 4 * i) +
      '" rx="' +
      (i * 2 + n) +
      '" transform="rotate(' +
      (i * n * 1.2 - 32) +
      ' 205 130)" />',
  ).join("");
  document.body.innerHTML =
    '<header><a href="https://portfolio-daniellosada.vercel.app/web-portfolio"><span class="mark">DL</span>Portafolio</a><nav><a href="https://github.com/Lomchas/portfolio-fullstack-ia">GitHub ↗</a><a href="https://portfolio-daniellosada.vercel.app/cv">CV ↗</a></nav></header><main><div class="hero"><small>' +
    esc(section) +
    "</small><h1>" +
    esc(document.title) +
    "</h1><p>" +
    esc(desc) +
    '</p><svg viewBox="0 0 400 270" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">' +
    art +
    '</svg></div><div id="status" role="status"></div><div id="app"></div><footer>Daniel Losada &nbsp; / &nbsp; Proyecto de portafolio · Datos de ejemplo ficticios</footer></main>';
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
