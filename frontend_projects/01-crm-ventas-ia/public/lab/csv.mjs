// UTF-8, commas/semicolons/tabs, LF/CRLF and quoted fields (including line breaks).
export function parseCSV(text, limit = 2000) {
  if (text.length > 1000000) throw Error("El archivo supera 1 MB.");
  const s = text.replace(/^\uFEFF/, "").trim();
  const first = s.split(/\r?\n/, 1)[0];
  const sep = first.includes(";") ? ";" : first.includes("\t") ? "\t" : ",";
  let cell = "",
    row = [],
    quote = false,
    closed = false;
  const rows = [];
  for (let i = 0; i <= s.length; i++) {
    const c = s[i] ?? "\n";
    if (quote) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quote = false;
        closed = true;
      }
    } else if (c === sep || c === "\n" || c === "\r") {
      row.push(cell.trim());
      cell = "";
      closed = false;
      if (row.length > 64) throw Error("Demasiadas columnas.");
      if (c !== sep) {
        if (row.some(Boolean)) rows.push(row);
        if (rows.length > limit + 1)
          throw Error("Máximo " + limit + " filas de datos.");
        row = [];
      }
    } else if (c === '"' && !cell && !closed) quote = true;
    else if (closed || c === '"')
      throw Error("Revisa las comillas de la fila " + (rows.length + 1));
    else cell += c;
  }
  if (quote || rows.length < 2)
    throw Error("Se requiere cabecera y datos completos.");
  const headers = rows.shift();
  if (headers.some((x) => !x) || new Set(headers).size !== headers.length)
    throw Error("Encabezados vacíos o repetidos.");
  rows.forEach((r, i) => {
    if (r.length !== headers.length)
      throw Error("Revisa el número de columnas en la fila " + (i + 2));
  });
  return { headers, rows };
}
export async function readFile(file, limit) {
  if (!file || file.size > 1000000) throw Error("Elige un CSV de hasta 1 MB.");
  return parseCSV(
    new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()),
    limit,
  );
}
