import { read, int } from "../batch.mjs";
export const sample = `sku;proveedor;stock;transito;plazo;empaque;ventas7d
C-01;Andina;14;10;4;6;7,8,10,11,12,18,17
G-02;Páramo;50;0;3;10;8,6,6,4,9,2,2
A-54;Andina;23;6;6;8;4,7,10,8,9,9,12
M-05;Bosque;10;0;4;6;3,4,5,5,6,8,7
F-09;Páramo;6;10;2;12;2,5,4,3,1,4,2`;
export const config = {
  label: "Días de reserva",
  min: 0,
  max: 14,
  value: 2,
  desc: "Convierte siete días de ventas en una propuesta de compra por proveedor. Descuenta el inventario en camino y respeta los empaques.",
};
export function processBatch(raw, reserve = 2) {
  if (!Number.isInteger(reserve) || reserve < 0 || reserve > 14)
    throw Error("Reserva fuera de rango");
  const columns = sample.split("\n")[0].split(";");
  if (raw.replace(/^\uFEFF/, "").trim().split(/\r?\n/, 1)[0].trim().endsWith(";precio"))
    columns.push("precio");
  const prices = new Map();
  const dailyRates = new Map();
  const { records, duplicates } = read(raw, columns);
  const packs = new Map();
  const orders = new Map();
  const detail = records
    .map((t) => {
      const [available, incoming, days, pack] = [
        "stock",
        "transito",
        "plazo",
        "empaque",
      ].map((k) => int(t[k], t.sku));
      packs.set(t.sku, pack);
      if (t.precio !== undefined) {
        const price = int(t.precio, t.sku);
        if (!price) throw Error("Precio unitario inválido para " + t.sku);
        prices.set(t.sku, price);
      }
      const sales = t.ventas7d.split(",").map((v) => int(v, t.sku));
      if (!pack || days > 365 || sales.length !== 7)
        throw Error(
          t.sku +
            ": se requieren 7 ventas, empaque positivo y plazo de hasta 365 días.",
        );
      const numerator = sales.reduce((s, n, i) => s + (i + 1) * n, 0);
      const weighted = numerator / 28;
      dailyRates.set(t.sku, weighted);
      const target = Math.ceil((numerator * (days + reserve)) / 28);
      const order =
        Math.ceil(Math.max(0, target - available - incoming) / pack) * pack;
      if (order)
        orders.set(t.proveedor, order + (orders.get(t.proveedor) || 0));
      return [
        t.proveedor,
        t.sku,
        +weighted.toFixed(2),
        target,
        available + incoming,
        order,
      ];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));
  return {
    columns: [
      "Proveedor",
      "SKU",
      "Venta diaria",
      "Objetivo",
      "Disponible + tránsito",
      "Pedir",
    ],
    packs: Object.fromEntries(packs),
    prices: Object.fromEntries(prices),
    dailyRates: Object.fromEntries(dailyRates),
    rows: detail,
    duplicates,
    metrics: [
      ["Referencias", detail.length],
      ["Proveedores a pedir", orders.size],
      ["Unidades", detail.reduce((s, r) => s + r[5], 0)],
    ],
    groups: [...orders],
    note: "Promedio ponderado con pesos del 1 al 7, del día más antiguo al reciente. Se asume que el tránsito llega a tiempo. No se envían pedidos.",
    output: detail.filter((r) => r[5] > 0),
  };
}
