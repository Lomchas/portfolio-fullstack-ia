import { mount } from "../pipeline.mjs";
import * as engine from "./engine.mjs";
import { quote } from "./budget.mjs";
import { $, card, esc, num, csv } from "../shared.mjs";
let prices = new Map(),
  qty = new Map();
const example = [12400, 7500, 8100, 3400, 18500];
mount(
  engine,
  (r, same) => {
    if (!same) {
      prices = new Map(Object.entries(r.prices));
      if ($("textarea").value === engine.sample)
        r.rows.forEach((a, i) => prices.set(a[1], example[i]));
    }
    qty = new Map();
    $("#output").innerHTML =
      `<div class="bar"><h2>Plan de compra</h2><span class="badge">${r.duplicates} duplicados omitidos</span></div>
 <div class="bar"><label>Presupuesto disponible · COP<input id="budget" type="number" min="0" value="1200000"></label><button id="fit">Priorizar por cobertura</button></div>
 <p>Se sugieren empaques completos. Priorizar asigna el presupuesto primero al producto con menos días de inventario, hasta su objetivo. Puedes ajustar cada cantidad. Procesar de nuevo restablece los paquetes.</p>
 <div class="scroll"><table class="buy"><thead><tr>${["Proveedor / SKU", "Venta diaria", "Saldo + tránsito", "Objetivo", "Sugerido", "COP / unidad", "Paquetes", "Subtotal"].map((t) => "<th>" + t + "</th>").join("")}</tr></thead><tbody>
 ${r.rows.map(([v, k, daily, target, stock, rec], i) => `<tr><td><b>${esc(k)}</b><br>${esc(v)}</td><td>${daily}</td><td>${stock}</td><td>${target}</td><td>${rec} ud.</td><td><input aria-label="Precio de ${esc(k)}" type="number" min="1" placeholder="Precio" value="${prices.get(k) ?? ""}" data-price="${i}"></td><td><input aria-label="Paquetes de ${esc(k)}" type="number" min="0" value="${rec / r.packs[k]}" data-pack="${i}"> × ${r.packs[k]}</td><td id="cost${i}"></td></tr>`).join("")}
 </tbody></table></div><p id="warning" role="status"></p><div id="orders"></div><p>${esc(r.note)} Revisa los precios unitarios en COP. El presupuesto cubre solo mercancía.</p>`;
    const indices = new Map(r.rows.map((a, i) => [a[1], i]));
    function update(optimize = false) {
      $("#orders").innerHTML = "";
      $(".metrics").innerHTML = "";
      $("#warning").textContent = "";
      document
        .querySelectorAll("[id^=cost]")
        .forEach((el) => (el.textContent = "—"));
      try {
        const { total, lines, balance } = quote(
          r,
          prices,
          qty,
          $("#budget").valueAsNumber,
          optimize,
        );
        const groups = new Map();
        for (const l of lines) {
          const i = indices.get(l.sku);
          if (optimize) {
            qty.set(l.sku, l.qty);
            $('[data-pack="' + i + '"]').value = l.qty;
          }
          $("#cost" + i).textContent = "$" + num(l.subtotal);
          if (!l.units) continue;
          if (!groups.has(l.vendor)) groups.set(l.vendor, []);
          groups.get(l.vendor).push(l);
        }
        $(".metrics").innerHTML =
          card("Compra en COP", "$" + num(total)) +
          card("Saldo", "$" + num(balance)) +
          card(
            "Bajo objetivo",
            lines.filter((l) => l.stock + l.units < l.target).length,
          );
        if (balance < 0)
          throw Error(
            "Faltan $" +
              num(-balance) +
              ". Reduce paquetes o prioriza por cobertura para habilitar la descarga.",
          );
        if (!groups.size)
          throw Error("Sin unidades para pedir con estas cantidades.");
        for (const [v, items] of groups) {
          const button = document.createElement("button");
          button.textContent =
            v +
            " · $" +
            num(items.reduce((s, l) => s + l.subtotal, 0)) +
            " · CSV ↓";
          button.onclick = () =>
            csv("propuesta-" + v, [
              [
                "Proveedor",
                "SKU",
                "Paquetes",
                "Unidades por paquete",
                "Cantidad",
                "COP unitario",
                "Total COP",
              ],
              ...items.map((l) => [
                v,
                l.sku,
                l.qty,
                l.pack,
                l.units,
                l.price,
                l.subtotal,
              ]),
            ]);
          $("#orders").append(button);
        }
      } catch (e) {
        $("#warning").textContent = e.message;
      }
    }
    $("#output").oninput = (e) => {
      const { price, pack } = e.target.dataset;
      if (price !== undefined)
        prices.set(r.rows[price][1], e.target.valueAsNumber);
      if (pack !== undefined) qty.set(r.rows[pack][1], e.target.valueAsNumber);
      update();
    };
    $("#fit").onclick = () => update(true);
    update();
  },
  "",
  "Ventas de siete días separadas por comas, de la más antigua a la reciente. Añade al final la columna opcional precio en pesos enteros por unidad o ingrésalos en la tabla.",
);
