export function quote(plan, prices, quantities, limit, optimize = false) {
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw Error("Revisa el presupuesto.");
  let total = 0;
  const lines = plan.rows
    .map(([vendor, sku, daily, target, stock, suggested]) => {
      const pack = plan.packs[sku],
        price = prices.get(sku),
        qty = quantities.get(sku) ?? suggested / pack;
      if (
        !Number.isSafeInteger(qty) ||
        qty < 0 ||
        !Number.isSafeInteger(price) ||
        price <= 0
      )
        throw Error("Confirma el precio unitario y los paquetes de " + sku);
      if (
        !Number.isSafeInteger(pack * price) ||
        !Number.isSafeInteger(pack * qty)
      )
        throw Error("Importe demasiado alto.");
      return {
        sku,
        vendor,
        pack,
        price,
        qty,
        daily,
        stock,
        target,
        suggested,
        days: (plan.dailyRates?.[sku] ?? daily) ? stock / (plan.dailyRates?.[sku] ?? daily) : Infinity,
      };
    })
    .sort((a, b) => a.days - b.days || a.sku.localeCompare(b.sku));
  for (const l of lines) {
    if (optimize)
      l.qty = Math.min(
        l.suggested / l.pack,
        Math.floor((limit - total) / (l.price * l.pack)),
      );
    l.units = l.pack * l.qty;
    l.subtotal = l.price * l.units;
    if (!Number.isSafeInteger(l.units) || !Number.isSafeInteger(l.subtotal))
      throw Error("Importe demasiado alto.");
    total += l.subtotal;
    if (!Number.isSafeInteger(total))
      throw Error("El total supera la precisión disponible.");
  }
  return { total, lines, balance: limit - total };
}

// All rows, including unfunded or already covered SKUs, for a reproducible review.
export function coverageReport(result) {
  const columns = ['Proveedor','SKU','Objetivo','Saldo + tránsito','Unidades propuestas','Saldo proyectado','Brecha pendiente','Costo COP'];
  const rows = result.lines.map(l => [l.vendor,l.sku,l.target,l.stock,l.units,l.stock+l.units,Math.max(0,l.target-l.stock-l.units),l.subtotal]);
  return { columns, rows, pending: rows.filter(r=>r[6]>0).length };
}
