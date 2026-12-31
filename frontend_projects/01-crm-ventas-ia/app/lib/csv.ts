import type { Lead } from "./types";

/**
 * Spreadsheet formula protection is applied only to exported strings,
 * never to the data held by the application. Numbers remain numbers.
 * Quoting alone is insufficient: spreadsheet apps may evaluate cell text.
 */
export function csvCell(value: string | number): string {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : '""';
  const dangerous = /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[^\S\t\r\n]*[\t\r\n]/u.test(value);
  const text = dangerous ? "'" + value : value;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function leadsToCSV(leads: Lead[]): string {
  const head = "id,company,contact,email,phone,value,status,stageId,ownerId,expectedClose,source,tags";
  const rows = leads.map((l) =>
    [l.id, l.company, l.name, l.email, l.phone, l.value, l.status, l.stageId, l.ownerId, l.expectedClose.slice(0, 10), l.source, l.tags.join("|")].map(csvCell).join(",")
  );
  return [head, ...rows].join("\r\n");
}

export function downloadText(filename: string, text: string, mime = "text/plain") {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** A single-pass CSV parser. Supports quoted commas/CRLF, escaped quotes and
 * a UTF-8 BOM. Malformed quoting throws instead of shifting data columns.
 * Spreadsheet-protection apostrophes are treated as literal text on import;
 * removing them would corrupt genuine leading apostrophes in external files. */
export function parseCSVRows(csv: string): string[][] {
  const input = csv.startsWith("\uFEFF") ? csv.slice(1) : csv;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let mode: "start" | "plain" | "quoted" | "closed" = "start";
  const push = () => { row.push(cell); cell = ""; mode = "start"; };
  const next = () => { push(); rows.push(row); row = []; };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (mode === "quoted") {
      if (ch === '"') {
        if (input[i + 1] === '"') { cell += '"'; i++; }
        else mode = "closed";
      } else cell += ch;
      continue;
    }
    if (ch === ",") { push(); continue; }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      next(); continue;
    }
    if (mode === "closed") throw new Error("CSV inválido: texto después de cerrar comillas.");
    if (ch === '"') {
      if (mode !== "start") throw new Error("CSV inválido: comillas en una celda sin delimitar.");
      mode = "quoted";
    } else { mode = "plain"; cell += ch; }
  }
  if (mode === "quoted") throw new Error("CSV inválido: comillas sin cerrar.");
  if (row.length || mode !== "start" || cell) next();
  return rows;
}

export function parseLeadsCSV(csv: string): Partial<Lead>[] {
  const rows = parseCSVRows(csv);
  if (rows.length < 2) return [];
  const out: Partial<Lead>[] = [];
  for (const cols of rows.slice(1)) {
    if (cols.length < 6 || cols.every(value=>value === "")) continue;
    const value = Number(cols[5]);
    out.push({
      company: cols[1]?.trim() ? cols[1] : "Sin empresa",
      name: cols[2]?.trim() ? cols[2] : "Sin contacto",
      email: cols[3] || "",
      value: Number.isFinite(value) ? value : 0
    });
  }
  return out;
}
