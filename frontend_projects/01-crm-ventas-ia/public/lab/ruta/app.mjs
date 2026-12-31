import {
  $,
  card,
  esc,
  csv,
  table,
  run,
  message,
  shell,
  download,
} from "../shared.mjs";
import { solveRoute } from "./engine.mjs";
import { readBackendJSON, restoreRoute } from "../backend-session.mjs";
import { readFile } from "../csv.mjs";
import { OPS_MAX_BYTES } from "../ops-envelope.mjs";
import { prepareDispatch } from "./dispatch.mjs";
const sample = [
  ["Base", 6.25, -75.622],
  ["Sur", 6.168, -75.603],
  ["Estadio", 6.257, -75.59],
  ["Manila", 6.214, -75.57],
  ["Bello", 6.33, -75.55],
  ["Centro", 6.25, -75.56],
].map(([name, lat, lon]) => ({ name, lat, lon }));
function map(stops, path) {
  function scale(field, max) {
    const vs = stops.map((s) => s[field]),
      min = Math.min(...vs),
      range = Math.max(...vs) - min;
    return vs.map((v) => (range ? ((v - min) / range) * max : max / 2));
  }
  const xs = scale("lon", 420),
    ys = scale("lat", 180);
  const points = stops.map((_, i) => xs[i] + 30 + "," + (210 - ys[i]));
  return (
    '<svg role="img" aria-label="Comparación esquemática de recorridos" viewBox="0 0 480 240" style="background:#eaf4ee;width:100%;border-radius:15px"><polyline points="' +
    [...points, ...(path.at(-1) === 0 ? [points[0]] : [])].join(" ") +
    '" fill="none" stroke="#a4a8ae" stroke-dasharray="5 4" stroke-width="2"/><polyline points="' +
    path.map((i) => points[i]).join(" ") +
    '" fill="none" stroke="#107c61" stroke-width="3"/>' +
    points
      .map(
        (p, i) =>
          '<g transform="translate(' +
          p +
          ')"><circle r="13" fill="' +
          (i ? "#173634" : "#c14b13") +
          '"/><text y="5" font-size="13" fill="white" text-anchor="middle">' +
          path.indexOf(i) +
          "</text></g>",
      )
      .join("") +
    "</svg>"
  );
}
shell(
  "Despacho",
  "Organiza la jornada desde la bodega. Usa coordenadas o una tabla de distancias reales y calcula las horas de visita antes de salir.",
);
$("#app").innerHTML =
  `<div class="metrics"></div><div class="grid route"><section class="panel"><div class="bar"><h2>Manifiesto</h2><button class="secondary" id="sample">Ejemplo</button></div>
<details><summary>Cargar paradas y distancias</summary><p>La primera fila de datos es la base. Usa punto decimal y hasta 12 destinos. La matriz opcional indica los km desde cada fila hacia cada columna en el mismo orden.</p><div class="bar"><button id="template" class="secondary">Paradas CSV</button><button id="square" class="secondary">Matriz CSV</button></div><label>Paradas<input type="file" accept=".csv" id="list"></label><label>Matriz vial<input type="file" accept=".csv" id="matrix"></label><label>Importar despacho de Órbita JSON<input type="file" accept=".json,application/json" id="dispatchFile"></label><label>Restaurar datos de ruta JSON<input type="file" accept=".json,application/json" id="restoreRoute"></label><button id="removeMatrix" class="secondary">Volver a línea recta</button></details>
<form><div class="tall" id="places"></div><button id="add" class="secondary" type="button">＋ Añadir parada</button>
<label><input type="checkbox" checked id="loop"> Regresar a la base</label>
<div class="row"><label>Salida<input type="time" id="time" value="08:00" required></label><label>Velocidad km/h<input type="number" id="speed" min="1" max="150" value="24" required></label><label>Min/visita<input type="number" id="wait" min="0" max="360" value="12" required></label></div>
<div id="constraints" hidden><p id="dispatchDate"></p><label>Capacidad del vehículo (unidades)<input id="capacity" type="number" min="1" max="9000000" step="1" required disabled></label><label>Hora límite de regreso (opcional)<input id="deadline" type="time" disabled></label><p>Un vehículo, un viaje, sin recarga. Para dividir entregas prepara otro archivo en Órbita.</p><button type="button" id="clearConstraints" class="secondary">Salir del modo con restricciones</button></div><button>Planificar recorrido →</button></form><dialog id="dispatchPreview"><h2>Revisar entregas de Órbita</h2><p id="dispatchSummary"></p><div class="scroll" id="previewRows"></div><p>Se conserva la base actual; se reemplazan destinos y se retira la matriz previa. Estimaciones sintéticas, no órdenes de despacho.</p><div class="bar"><button id="dispatchCancel" class="secondary">Cancelar</button><button id="dispatchConfirm">Confirmar manifiesto</button></div></dialog></section>
<section class="panel" id="trip"></section></div>`;
const form = $("form");
let matrixKm, constraintDate=null, constraintStops=[], pendingDispatch=null;
function mode(stops=[],date=null,capacity="",deadline="") {
  constraintDate=date; constraintStops=date?stops.slice(1).map(({id,windowStart,windowEnd,serviceMinutes,units})=>({id,windowStart,windowEnd,serviceMinutes,units})):[];
  $("#constraints").hidden=!date;
  $("#capacity").disabled=!date; $("#capacity").value=capacity;
  $("#deadline").disabled=!date || !$("#loop").checked; $("#deadline").value=deadline;
  $("#wait").disabled=!!date;
  $("#dispatchDate").textContent=date?"Jornada Medellín · "+date:"";
}
function points() {
  return [...$("#places").children].map((el,i) => ({
    ...(constraintDate && i ? constraintStops[i-1]:{}),
    name: el.querySelector("[name=name]").value.trim(),
    lat: el.querySelector("[name=lat]").valueAsNumber,
    lon: el.querySelector("[name=lon]").valueAsNumber,
  }));
}
function inputs(stops) {
  $("#places").innerHTML = stops
    .map(
      (s, i) =>
        '<div class="point"><input required aria-label="Lugar ' +
        i +
        '" maxlength="48" placeholder="Nombre" name="name" ' + (constraintDate && i ? "readonly " : "") + 'value="' +
        esc(s.name) +
        '">' +
        ["lat", "lon"]
          .map(
            (k) =>
              '<input required type="number" name="' +
              k +
              '" step="any" aria-label="' +
              k +
              " " +
              i +
              '" placeholder="' +
              k +
              '" ' + (constraintDate && i ? "readonly " : "") + 'value="' +
              (Number.isFinite(s[k]) ? s[k] : "") +
              '">',
          )
          .join("") +
        (i && constraintDate ? "<span>"+esc(s.windowStart+"–"+s.windowEnd+" · "+s.units+" und · "+s.serviceMinutes+" min")+"</span>" : i
          ? '<button type="button" data-index="' +
            i +
            '" aria-label="Eliminar parada ' +
            i +
            '" class="danger">×</button>'
          : "<b>Base</b>") +
        "</div>",
    )
    .join("");
  $("#add").disabled = !!constraintDate || stops.length >= 13;
}
function invalidate(drop = false) {
  if (drop) {
    matrixKm = undefined;
    $("#matrix").value = "";
  }
  $(".metrics").innerHTML = "";
  $("#trip").textContent =
    "Planifica para actualizar las horas de llegada y el recorrido." +
    (drop ? " Al editar puntos se retira la matriz anterior." : "");
}
form.oninput = (e) => {
  if(e.target.id==="loop") $("#deadline").disabled=!constraintDate || !$("#loop").checked;
  invalidate(!!e.target.closest(".point"));
};
$("#places").onclick = (e) => {
  if (!constraintDate && e.target.dataset.index) {
    const list = points();
    list.splice(+e.target.dataset.index, 1);
    inputs(list);
    invalidate(true);
  }
};
$("#add").onclick = () => {
  if(constraintDate) return;
  inputs([...points(), { name: "" }]);
  invalidate(true);
  $("#places .point:last-child input").focus();
};
$("#template").onclick = () =>
  csv("paradas", [
    ["nombre", "lat", "lon"],
    ...sample.map((s) => [s.name, s.lat, s.lon]),
  ]);
$("#square").onclick = run(() => {
  const a = points();
  solveRoute({ stops: a });
  csv("distancias-km", [
    ["origen", ...a.map((p) => p.name)],
    ...a.map((p, i) => [p.name, ...a.map((_, j) => (i === j ? 0 : ""))]),
  ]);
});
$("#list").onchange = run(async (e) => {
  const { headers, rows } = await readFile(e.target.files[0], 13);
  if (headers.join(";") !== "nombre;lat;lon")
    throw Error("Usa la plantilla de paradas.");
  const all = rows.map(([name, lat, lon]) => ({
    name,
    lat: lat ? +lat : NaN,
    lon: lon ? +lon : NaN,
  }));
  solveRoute({ stops: all });
  if(constraintDate && !confirm("¿Quitar las restricciones de Órbita y reemplazar manifiesto?")) return;
  mode();
  inputs(all);
  invalidate(true);
  form.requestSubmit();
});
$("#matrix").onchange = run(async (e) => {
  const original = JSON.stringify(points());
  const { headers, rows } = await readFile(e.target.files[0], 13);
  const a = points();
  if (JSON.stringify(a) !== original) throw Error("El manifiesto cambió durante la lectura; importa de nuevo.");
  if (
    headers[0] !== "origen" ||
    a.some((p, i) => p.name !== headers[i + 1] || p.name !== rows[i]?.[0])
  )
    throw Error("Los nombres y su orden deben coincidir con el manifiesto.");
  const data = rows.map((r) => r.slice(1).map((x) => (x ? Number(x) : NaN)));
  solveRoute({ stops: a, matrixKm: data });
  matrixKm = data;
  form.requestSubmit();
});
$("#dispatchFile").onchange=run(async(e)=>{
  try{
    const file=e.target.files[0];
    if(!file||file.size>OPS_MAX_BYTES) throw Error("Selecciona un JSON de hasta 2 MiB");
    const next=prepareDispatch(await file.text(),points()[0]);
    pendingDispatch=next;
    $("#dispatchSummary").textContent=next.date+" · "+(next.stops.length-1)+" entregas · "+next.requiredUnits+" unidades";
    $("#previewRows").innerHTML=table(["Parada","Ventana","Atención","Unidades"],next.stops.slice(1).map(s=>[s.name,s.windowStart+"–"+s.windowEnd,s.serviceMinutes,s.units]));
    $("#dispatchPreview").showModal();
  } finally {e.target.value="";}
});
$("#dispatchCancel").onclick=()=>$("#dispatchPreview").close();
$("#dispatchPreview").onclose=()=>{pendingDispatch=null;};
$("#dispatchConfirm").onclick=run(()=>{
  if(!pendingDispatch)throw Error("No hay despacho para importar");
  const next=prepareDispatch(pendingDispatch.envelope,points()[0]);
  mode(next.stops,next.date);
  inputs(next.stops); invalidate(true); $("#dispatchPreview").close();
  $("#trip").textContent="Ingresa la capacidad real del vehículo y planifica. No se genera un viaje hasta verificar las restricciones.";
  $("#capacity").focus();
});
$("#clearConstraints").onclick=()=>{
  if(!confirm("¿Quitar ventanas y capacidad del manifiesto?"))return;
  const stops=points().map(({name,lat,lon})=>({name,lat,lon}));
  mode(); inputs(stops); invalidate(true);
};
$("#restoreRoute").onchange = run(async (e) => {
  try {
    const {body} = restoreRoute(await readBackendJSON(e.target.files[0]));
    if (!confirm("¿Reemplazar el manifiesto actual por el archivo JSON?")) return;
    $("#loop").checked = body.roundTrip;
    mode(body.stops,body.constraints?.date??null,body.constraints?.vehicleCapacity??"",body.constraints?.returnDeadline??"");
    inputs(body.stops);
    matrixKm = body.matrixKm;
    $("#matrix").value = "";
    $("#list").value = "";
    $("#loop").checked = body.roundTrip;
    $("#time").value = body.schedule.departure;
    $("#speed").value = body.schedule.speedKmh;
    $("#wait").value = body.schedule.serviceMinutes;
    form.requestSubmit();
  } finally { e.target.value = ""; }
});
$("#removeMatrix").onclick = () => {
  invalidate(true);
  form.requestSubmit();
};
function clock(t) {
  return (
    String(Math.floor(t / 60) % 24).padStart(2, "0") +
    ":" +
    String(t % 60).padStart(2, "0") +
    (t >= 1440 ? " (+" + Math.floor(t / 1440) + " d)" : "")
  );
}
form.onsubmit = run(() => {
  invalidate();
  const body = { stops: points(), roundTrip: $("#loop").checked, matrixKm,
    schedule: { departure: $("#time").value, speedKmh: +$("#speed").value, serviceMinutes: constraintDate?0:+$("#wait").value },
    ...(constraintDate?{constraints:{date:constraintDate,vehicleCapacity:+$("#capacity").value,...($("#loop").checked&&$("#deadline").value?{returnDeadline:$("#deadline").value}:{})}}:{}) };
  const r = solveRoute(body);
  if(r.feasible===false){
    $(".metrics").innerHTML=card("Unidades requeridas",r.requiredUnits)+card("Capacidad del vehículo",r.vehicleCapacity);
    $("#trip").textContent=r.reason==="capacity"?"Sin viaje factible: unidades exceden capacidad. Divide entregas en Órbita o usa un vehículo con capacidad real suficiente.":"Sin viaje factible: ninguna secuencia completa satisface todas las ventanas y el regreso requerido. Revisa ventanas, hora de salida o matriz; no se exporta un plan parcial.";
    return;
  }
  const constrained=r.feasible===true;
  const t = r.itinerary.endMinute;
  const rows = r.legs.map((l, i) => {
    const visit = r.itinerary.visits[i];
    const p = body.stops[visit.stopIndex];
    return constrained ? [i+1,l.to,l.km,clock(visit.arrivalMinute),clock(visit.serviceStartMinute),clock(visit.departureMinute),visit.waitMinutes,visit.units,visit.windowStartMinute===undefined?"—":clock(visit.windowStartMinute)+"–"+clock(visit.windowEndMinute),p.lat,p.lon] : [i + 1, l.to, l.km, clock(visit.arrivalMinute), clock(visit.departureMinute), p.lat, p.lon];
  });
  $(".metrics").innerHTML =
    card("Distancia del plan", r.optimalKm + " km") +
    (constrained?card("Unidades / capacidad",r.requiredUnits+" / "+r.vehicleCapacity):card("Menos que el orden inicial", r.savedKm + " km")) +
    card("Fin estimado", clock(t));
  const cols = constrained ? ["#","Visita","km tramo","Llegada","Inicio servicio","Salida","Espera min","Unidades","Ventana","Latitud","Longitud"] : [
    "#",
    "Visita",
    "km tramo",
    "Llegada",
    "Salida",
    "Latitud",
    "Longitud",
  ];
  $("#trip").innerHTML =
    '<div class="bar"><h2>Hoja de ruta</h2><span class="badge">' +
    (matrixKm ? "Matriz vial propia" : "Línea recta") +
    "</span></div>" +
    map(body.stops, r.path) +
    "<p>Salida de " +
    esc(body.stops[0].name) +
    " a las " +
    esc($("#time").value) +
    (constrained?". Óptimo exacto entre las secuencias factibles. Esquema sin escala. Línea gris: orden inicial (no necesariamente factible), ":". Esquema sin escala. La línea gris es el recorrido inicial de ") +
    r.initialKm +
    " km. " +
    (matrixKm
      ? "Se usa tu matriz."
      : "La línea recta no representa la distancia de conducción.") +
    " Horas orientativas sin tráfico.</p>" +
    table(
      cols.slice(0, constrained?9:5),
      rows.map((row) => row.slice(0, constrained?9:5)),
    ) +
    '<div class="bar"><button id="sheet">Hoja CSV</button><button id="api" class="secondary">Datos API</button><button id="print" class="secondary">Imprimir</button></div><p>Las coordenadas se calculan en este equipo. Puedes reproducir el cálculo con POST /api/v1/ruta y el JSON descargado.</p>';
  $("#sheet").onclick = () =>
    csv("despacho", [
      cols,
      constrained?[0,body.stops[0].name,0,"",$("#time").value,$("#time").value,0,0,"—",body.stops[0].lat,body.stops[0].lon]:[
        0,
        body.stops[0].name,
        0,
        "",
        $("#time").value,
        body.stops[0].lat,
        body.stops[0].lon,
      ],
      ...rows,
    ]);
  $("#api").onclick = () =>
    download("ruta.json", JSON.stringify(body, null, 2));
  $("#print").onclick = () => window.print();
});
$("#sample").onclick = () => {
  if(constraintDate && !confirm("¿Reemplazar despacho con ejemplo sin restricciones?")) return;
  mode(); inputs(sample);
  invalidate(true);
  form.requestSubmit();
};
$("#sample").click();
