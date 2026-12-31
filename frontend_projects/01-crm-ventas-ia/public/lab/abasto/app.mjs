import { mount } from "../pipeline.mjs";
import * as engine from "./engine.mjs";
import { quote, coverageReport } from "./budget.mjs";
import { $, card, esc, num, csv, table, run } from "../shared.mjs";
import { readEntries } from "../session.mjs";
import { previewNorte, validateStoredNeeds, reviewNeeds, needColumns, validateBatches, acceptBatch, scenarioNorte, scenarioColumns } from "./receive.mjs";
let needs=[],batches=[],prices = new Map(),
  qty = new Map(), budget = 1200000;
const example = [12400, 7500, 8100, 3400, 18500];
mount(
  engine,
  (r, same, restored) => {
    if (!same) {
      prices = new Map(Object.entries(r.prices));
      if ($("textarea").value === engine.sample)
        r.rows.forEach((a, i) => prices.set(a[1], example[i]));
    }
    if (!same) {
      qty = new Map(restored?.qty ?? []);
      needs=restored?.needs ?? [];
      batches=restored?.batches ?? [];
      budget = restored?.budget ?? 1200000;
    }
    if (restored) prices = new Map(restored.prices);
    $("#output").innerHTML =
      `<div class="bar"><h2>Plan de compra</h2><span class="badge">${r.duplicates} duplicados omitidos</span></div>
 <div class="bar"><label>Presupuesto disponible · COP<input id="budget" type="number" min="0" value="${budget ?? ""}"></label><button id="fit">Priorizar por cobertura</button></div>
 <p>Se sugieren empaques completos. Priorizar asigna el presupuesto primero al producto con menos días de inventario, hasta su objetivo. Puedes ajustar cada cantidad. Procesar el mismo lote conserva cambios manuales; guarda la sesión JSON para retomar otro día.</p>
 <div class="scroll"><table class="buy"><thead><tr>${["Proveedor / SKU", "Venta diaria", "Saldo + tránsito", "Objetivo", "Sugerido", "COP / unidad", "Paquetes", "Subtotal"].map((t) => "<th>" + t + "</th>").join("")}</tr></thead><tbody>
 ${r.rows.map(([v, k, daily, target, stock, rec], i) => `<tr><td><b>${esc(k)}</b><br>${esc(v)}</td><td>${daily}</td><td>${stock}</td><td>${target}</td><td>${rec} ud.</td><td><input aria-label="Precio de ${esc(k)}" type="number" min="1" placeholder="Precio" value="${prices.get(k) ?? ""}" data-price="${i}"></td><td><input aria-label="Paquetes de ${esc(k)}" type="number" min="0" value="${qty.get(k) ?? rec / r.packs[k]}" data-pack="${i}"> × ${r.packs[k]}</td><td id="cost${i}"></td></tr>`).join("")}
 </tbody></table></div><p id="warning" role="status"></p><div id="orders"></div><div id="coverage"></div><h3>Necesidades residuales de Norte</h3><p>Revisión informativa por sede. No suma propuestas entre revisiones; no modifica el stock, tránsito, empaque, precios ni cantidades de Abasto. Ajusta manualmente si la necesidad sigue vigente.</p><div class="bar"><label>Paquete Norte JSON<input id="norte-package" type="file" accept=".json,application/json"></label><button id="accept-norte" disabled>Guardar revisión</button><button id="clear-norte">Limpiar revisión</button></div><div id="norte-preview" role="status"></div><div id="norte-review"></div><div class="bar"><label>Paquete individual para escenario<select id="scenario-batch"></select></label><button id="scenario-run">Calcular escenario separado</button><button id="scenario-export" disabled>Exportar escenario CSV</button></div><div id="scenario-result" role="status"></div><p>${esc(r.note)} Revisa los precios unitarios en COP. El presupuesto cubre solo mercancía.</p>`;
    const indices = new Map(r.rows.map((a, i) => [a[1], i]));
    function update(optimize = false) {
      $("#orders").innerHTML = "";
      $("#coverage").innerHTML = "";
      clearScenario();
      $(".metrics").innerHTML = "";
      $("#warning").textContent = "";
      document
        .querySelectorAll("[id^=cost]")
        .forEach((el) => (el.textContent = "—"));
      try {
        const result = quote(
          r,
          prices,
          qty,
          $("#budget").valueAsNumber,
          optimize,
        );
        const { total, lines, balance } = result;
        const report = coverageReport(result);
        $("#coverage").innerHTML = `<h3>Cobertura proyectada por SKU</h3><p>Brecha positiva: unidades aún faltantes tras la propuesta; no es una garantía de disponibilidad.</p>${table(report.columns, report.rows)}`;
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
        const exportReport = document.createElement("button");
        exportReport.textContent = "Descargar revisión consolidada CSV";
        exportReport.onclick = () => csv("revision-abasto", [report.columns, ...report.rows]);
        $("#orders").append(exportReport);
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
      if (e.target.id === "budget") budget = e.target.valueAsNumber;
      if (price !== undefined)
        prices.set(r.rows[price][1], e.target.valueAsNumber);
      if (pack !== undefined) qty.set(r.rows[pack][1], e.target.valueAsNumber);
      update();
    };
    const input=$("#norte-package"), accept=$("#accept-norte");
    let preview,seq=0,scenario;
    function clearScenario(){scenario=undefined;$("#scenario-export").disabled=true;$("#scenario-result").textContent="";}
    function drawNeeds(){ $("#norte-review").innerHTML=table(needColumns,reviewNeeds(needs,r));
      $("#scenario-batch").innerHTML='<option value="">Selecciona un paquete</option>'+batches.map((b,i)=>`<option value="${i}">${esc(b.id)} · ${esc(b.createdAt)}</option>`).join("");clearScenario();}
    $("#scenario-batch").onchange=clearScenario;
    $("#scenario-run").onclick=run(()=>{clearScenario();const value=$("#scenario-batch").value;if(value==="")throw Error("Selecciona un paquete individual.");
      scenario=scenarioNorte(batches[Number(value)],r,prices,$("#budget").valueAsNumber);
      $("#scenario-result").innerHTML=`<p>Revisión ${scenario.revision} · costo $${num(scenario.total)} · saldo $${num(scenario.balance)}. Prioriza mayor residual, sin sumar el plan normal. No ajustar inventario ni compras.</p>`+table(scenarioColumns,scenario.rows);$("#scenario-export").disabled=false;
    });
    $("#scenario-export").onclick=run(()=>{if(!scenario)throw Error("Calcula nuevamente el escenario.");csv("escenario-norte",[["Paquete", "Revisión", ...scenarioColumns],...scenario.rows.map(row=>[batches[Number($("#scenario-batch").value)].id,scenario.revision,...row])]);});
    input.onchange=run(async()=>{
      const revision=++seq,file=input.files[0];preview=undefined;accept.disabled=true;$("#norte-preview").textContent="";
      if(!file)return;if(file.size>500000)throw Error("Paquete demasiado grande.");
      const text=await file.text();if(!input.isConnected||revision!==seq)return;
      preview=previewNorte(needs,text);
      preview.batch=acceptBatch(batches,preview.envelope);
      $("#norte-preview").innerHTML=`<p>${preview.added} nuevos; ${preview.duplicates} repetidos. Confirmar solo guarda la revisión.</p>`+table(needColumns,reviewNeeds(preview.records,r));
      accept.disabled=!preview.added&&!preview.batch.added;
    });
    accept.onclick=run(()=>{if(!preview)return;needs=preview.records;batches=preview.batch.batches;preview=undefined;accept.disabled=true;input.value="";$("#norte-preview").textContent="Revisión guardada; cantidades de compra sin cambios.";drawNeeds();});
    $("#clear-norte").onclick=()=>{if(!window.confirm("¿Quitar las necesidades revisadas de esta sesión?"))return;seq++;needs=[];batches=[];preview=undefined;accept.disabled=true;input.value="";$("#norte-preview").textContent="";drawNeeds();};
    drawNeeds();
    $("#fit").onclick = () => update(true);
    update();
  },
  "",
  "Ventas de siete días separadas por comas, de la más antigua a la reciente. Añade al final la columna opcional precio en pesos enteros por unidad o ingrésalos en la tabla.",
  {
    capture: () => {
      if (!Number.isSafeInteger(budget) || budget < 0) throw Error("Confirma el presupuesto antes de guardar.");
      if ([...prices.values()].some(v => !Number.isSafeInteger(v) || v <= 0) ||
          [...qty.values()].some(v => !Number.isSafeInteger(v) || v < 0))
        throw Error("Corrige los precios y paquetes antes de guardar.");
      return { prices: [...prices], qty: [...qty], budget, needs, batches };
    },
    validate: (s, r) => {
      const ids = new Set(r.rows.map(row => row[1]));
      if (!Number.isSafeInteger(s?.budget) || s.budget < 0) throw Error("Presupuesto de sesión inválido.");
      return {
        prices: readEntries(s.prices, ids, v => Number.isSafeInteger(v) && v > 0),
        qty: readEntries(s.qty, ids, v => Number.isSafeInteger(v) && v >= 0),
        budget: s.budget,
        needs: validateStoredNeeds(s.needs ?? []),
        batches: validateBatches(s.batches ?? []),
      };
    },
  },
);
