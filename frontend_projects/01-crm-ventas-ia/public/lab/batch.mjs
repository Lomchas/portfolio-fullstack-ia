export function read(raw, columns) {
  const lines = raw
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  if (raw.length > 500000 || lines.length > 2001)
    throw Error("Límite de 2.000 filas y 500.000 caracteres");
  if (lines.length < 2 || lines.shift().trim() !== columns.join(";"))
    throw Error("Usa la cabecera del ejemplo y al menos una fila.");
  const seen = new Map(),
    records = [];
  let duplicates = 0;
  for (const [i, line] of lines.entries()) {
    const fields = line.split(";").map((v) => v.trim());
    if (
      fields.length !== columns.length ||
      !fields.every((v) => v && v.length <= 100 && !/["\r\n]/.test(v)) ||
      !/^[-\w.]{1,40}$/.test(fields[0])
    )
      throw Error(
        "Fila " +
          (i + 2) +
          ": revisa el ID y las columnas. Formato simple sin comillas.",
      );
    const key = fields[0];
    if (seen.has(key)) {
      if (seen.get(key) !== JSON.stringify(fields))
        throw Error("Valores incompatibles para " + key);
      duplicates++;
      continue;
    }
    seen.set(key, JSON.stringify(fields));
    records.push(Object.fromEntries(columns.map((k, i) => [k, fields[i]])));
  }
  return { records, duplicates };
}
export function int(s, label) {
  if (!/^\d{1,7}$/.test(s))
    throw Error("Revisa el entero no negativo en " + label);
  return +s;
}
export function encode(rows) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((x) =>
            typeof x === "string" && /^\s*[-+@=]/.test(x) ? "'" + x : x,
          )
          .join(";"),
      )
      .join("\r\n")
  );
}
