import { explorer } from "../api.mjs";
import { num, esc } from "../shared.mjs";
const row = (id, ref, amount, date = "2026-12-15") => ({
  id,
  ref,
  amount,
  date,
});
explorer({
  id: "reconix",
  desc: "Cruza extracto y libro por importe, referencia y fecha. Las coincidencias ambiguas quedan pendientes de revisión.",
  sample: {
    days: 2,
    bank: [
      row("B01", "AB-08", 820000),
      row("B02", "P-19", 450000),
      row("B03", "R-11", -250000),
      row("B04", "X1", 310000),
      row("B05", "V-07", 96000),
    ],
    ledger: [
      row("L01", "ab08", 820000, "2026-12-16"),
      row("L02", "P19", 450000),
      row("L03", "P19", 450000),
      row("L04", "R11", -250000),
      row("L05", "V07", 96000),
    ],
  },
  render: (_, r) => ({
    metrics: [
      ["Conciliados", r.matched],
      ["Pendientes del banco", r.unmatched],
      ["Diferencia en COP", num(r.difference)],
    ],
    columns: ["Banco", "Libro", "COP", "Estado", "Opciones"],
    rows: r.rows.map((x) => [
      x.bank,
      x.ledger ?? "—",
      x.amount,
      x.status,
      x.candidates,
    ]),
    extra:
      '<div class="track"><i style="width:' +
      (100 * r.matched) / (r.rows.length || 1) +
      '%"></i></div><p>Asientos abiertos: ' +
      esc(r.openLedger.join(", ") || "ninguno") +
      "</p>",
  }),
});
