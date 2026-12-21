import type { Network } from "./plan";
const header =
  "producto;margen;stock1;stock2;stock3;demanda1;demanda2;demanda3";
export function template(net: Network) {
  return [
    header,
    ...net.items.map((p) =>
      [p.name, p.margin, ...p.stock, ...p.demand].join(";"),
    ),
  ].join("\r\n");
}
export function parseInventory(
  raw: string,
  stores: string[],
  cost: number[][],
): Network {
  const lines = raw
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const safe = (s: string) =>
    s && s.length <= 48 && !/^[=+@-]|[;"\r\n\t]/.test(s);
  stores = stores.map((s) => s.trim());
  if (
    stores.length !== 3 ||
    !stores.every(safe) ||
    new Set(stores.map((x) => x.toLowerCase())).size !== 3
  )
    throw Error(
      "Escribe tres nombres de sede distintos, sin caracteres especiales.",
    );
  if (
    cost.length !== 3 ||
    cost.some(
      (row) =>
        row.length !== 3 ||
        row.some((c) => !Number.isInteger(c) || c < 0 || c > 1e7),
    )
  )
    throw Error("Revisa los costos unitarios en COP.");
  if (lines.shift() !== header || lines.length === 0 || lines.length > 500)
    throw Error("Usa la cabecera de la plantilla y entre 1 y 500 productos.");
  const seen = new Set<string>();
  const items = lines.map((line, i) => {
    const [name, ...fields] = line.split(";").map((s) => s.trim());
    if (
      !safe(name) ||
      seen.has(name.toLowerCase()) ||
      fields.length !== 7 ||
      !fields.every((s) => /^\d{1,8}$/.test(s))
    )
      throw Error(
        "Fila " +
          (i + 2) +
          ": nombre único y siete cantidades enteras no negativas.",
      );
    seen.add(name.toLowerCase());
    const [margin, ...qty] = fields.map(Number);
    return { name, margin, stock: qty.slice(0, 3), demand: qty.slice(3) };
  });
  return { items, stores, cost: cost.map((row) => [...row]) };
}
