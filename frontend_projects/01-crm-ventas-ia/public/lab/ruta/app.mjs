import { explorer } from "../api.mjs";
const stops = [
  ["Base", 6.245, -75.59],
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
explorer({
  id: "ruta",
  desc: "Calcula el orden óptimo para visitar hasta 12 paradas. Distancias geodésicas, sin tráfico ni red vial.",
  sample: { stops, roundTrip: true },
  render: (body, r) => ({
    metrics: [
      ["Orden inicial", r.initialKm + " km"],
      ["Ruta óptima", r.optimalKm + " km"],
      ["Diferencia", r.savedKm + " km"],
    ],
    columns: ["Desde", "Hacia", "km"],
    rows: r.legs.map((l) => [l.from, l.to, l.km]),
    extra:
      map(body.stops, r.path) +
      "<p>Esquema sin escala. Verde indica el orden óptimo y gris el original. El punto 0 es la base.</p>",
  }),
});
