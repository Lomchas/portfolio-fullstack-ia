const MAX_BYTES = 32 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ensure = (condition, msg) => { if (!condition) throw Error(msg); };
const text = (v, limit, required = false) => typeof v === "string" && v.length <= limit && (!required || !!v.trim());
const date = (v) => typeof v === "string" && Number.isFinite(Date.parse(v)) && /^\d{4}-\d{2}-\d{2}T/.test(v);
const integer = (v, min = 0, max = 999999) => Number.isSafeInteger(v) && v >= min && v <= max;
const isImage = (v) => typeof v === "string" && (v === "" || (v.length <= 2000000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)));
const SKU = (r) => Array.isArray(r) && r.length === 3 && text(r[0],40,true) && text(r[1],60,true) && integer(r[2]);
const check = (row) => {
  ensure(row && typeof row === "object" && uuid.test(row.id), "ID de registro inválido.");
};

export function validateCampo(records) {
  for (const r of records) {
    check(r);
    ensure(date(r.created) && text(r.site,60,true) && text(r.lot,42,true) && text(r.owner,50,true), "Datos de recepción inválidos.");
    ensure(Array.isArray(r.values) && r.values.length === 5 && r.values.every(v => ["Conforme","Hallazgo","No aplica"].includes(v)) && r.values.some(v => v !== "No aplica"), "Evaluación inválida.");
    ensure(typeof r.failed === "boolean" && r.failed === r.values.includes("Hallazgo"), "Estado de hallazgo inconsistente.");
    ensure(text(r.notes,500,r.failed) && text(r.action,160,r.failed) && text(r.assignee,45,r.failed) && ["alta","media","baja"].includes(r.priority) && isImage(r.image), "Hallazgo o evidencia inválidos.");
    if (r.closed != null)
      ensure(r.failed && date(r.closed.date) && Date.parse(r.closed.date) >= Date.parse(r.created) && text(r.closed.reviewer,45,true) && text(r.closed.proof,300,true) && r.closed.proof.trim().length >= 5, "Verificación inválida.");
  }
}

const seed = [["77001","Café de origen",16],["77002","Granola",12],["77003","Café frío",24]];
export function validateConteo(records) {
  let catalog = new Map(seed.map(r => [r[0], r])), counts = new Map();
  let activeSite = "Inventario de ejemplo", previousTime = 0;
  for (const r of [...records].sort((a,b) => a.time-b.time)) {
    check(r);
    ensure(integer(r.time,1,8640000000000000), "Fecha de evento inválida.");
    ensure(r.time > previousTime, "Colisión de fechas de eventos: conserva el archivo original y revisa el historial antes de restaurar.");
    previousTime = r.time;
    if (r.kind === "catalog") {
      ensure(counts.size === 0 && text(r.site,48,true) && Array.isArray(r.items) && r.items.length > 0 && r.items.length <= 500 && r.items.every(SKU) && new Set(r.items.map(x => x[0])).size === r.items.length, "Catálogo inválido.");
      catalog = new Map(r.items.map(x => [x[0],x]));
      activeSite = r.site;
    } else if (r.kind === "sku") {
      ensure(SKU([r.code,r.name,r.qty]) && !catalog.has(r.code) && catalog.size < 500, "Referencia inválida o duplicada.");
      catalog.set(r.code,[r.code,r.name,r.qty]);
    } else if (r.kind === "add") {
      const prior = counts.get(r.code) ?? 0;
      ensure(catalog.has(r.code) && (r.type === "recount" ? counts.has(r.code) && integer(r.qty,-999999,999999) : r.type == null && integer(r.qty,0,99999)) && integer(prior+r.qty), "Movimiento de conteo inválido.");
      counts.set(r.code,prior+r.qty);
    } else if (r.kind === "close") {
      ensure(r.site === activeSite, "Sede del cierre no coincide con el catálogo activo.");
      ensure(text(r.site,48,true) && text(r.owner,100,true) && text(r.note,2000,true) && Array.isArray(r.rows) && r.rows.length === catalog.size && counts.size === catalog.size && new Set(r.rows.map(x => x?.[0])).size === catalog.size, "Corte incompleto o inválido.");
      for (const row of r.rows) {
        const item = catalog.get(row?.[0]);
        ensure(Array.isArray(row) && row.length===5 && item && item[1]===row[1] && item[2]===row[2] && counts.get(row[0])===row[3] && row[4]===row[3]-row[2], "Totales del corte inconsistentes.");
      }
      counts = new Map();
    } else throw Error("Tipo de movimiento desconocido.");
  }
}

export function decodeBackup(raw, app) {
  ensure(typeof raw === "string" && raw.length <= MAX_BYTES, "El respaldo supera 32 MB.");
  const value = JSON.parse(raw);
  ensure(value && value.version === 1 && value.app === app && Array.isArray(value.records) && value.records.length <= 10000 && value.records.every(r => r && typeof r === "object") && new Set(value.records.map(r=>r.id)).size === value.records.length, "Formato de respaldo incorrecto o IDs repetidos.");
  ensure(app === "campo" || app === "conteo", "Aplicación inválida.");
  (app === "campo" ? validateCampo : validateConteo)(value.records);
  return value.records;
}
export function encodeBackup(app, records) {
  const raw = JSON.stringify({version:1, app, exportedAt:new Date().toISOString(), records});
  decodeBackup(raw, app);
  return raw;
}

// All reads and restores are local. Restore replaces the whole collection atomically.
export function backupControls(app, db, refresh, run, message, download, lock = fn => fn) {
  const section = document.createElement("section");
  section.className = "panel hide-print";
  section.innerHTML = '<details><summary>Respaldo completo (JSON)</summary><p>Incluye el historial local y, en Campo, las fotos. Guarda una copia privada fuera de este dispositivo. El archivo no está cifrado.</p><div class="bar"><button type="button" data-backup>Descargar respaldo</button><label>Restaurar respaldo<input type="file" accept=".json,application/json" data-restore></label></div><button type="button" class="secondary" data-import>Validar y restaurar</button><p>Restaurar sustituye todos los registros locales de esta aplicación. Primero descarga un respaldo actual.</p></details>';
  document.querySelector("#app").prepend(section);
  section.querySelector("[data-backup]").onclick = run(lock(async () => {
    download(app+"-respaldo-"+new Date().toISOString().slice(0,10)+".json", encodeBackup(app,await db.all()));
    message("Respaldo completo generado. Guárdalo en un lugar seguro.");
  }));
  section.querySelector("[data-import]").onclick = run(lock(async () => {
    const input = section.querySelector("[data-restore]"), file = input.files[0];
    ensure(file && file.size <= MAX_BYTES,"Selecciona un archivo JSON de hasta 32 MB.");
    const rows = decodeBackup(await file.text(), app);
    const expected=await db.all();
    if (!confirm("Respaldo válido: "+rows.length+" registros. ¿Sustituir los "+expected.length+" registros locales?")) return;
    await db.replaceAll(rows,expected);
    input.value = "";
    await refresh();
    message("Respaldo restaurado. Registros: "+rows.length);
  }));
}
