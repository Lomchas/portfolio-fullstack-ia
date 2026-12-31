# Abasto · Reposición por cobertura y presupuesto

**Tipo:** Automatización Node.js y web · **Versión documentada:** suite V6 · **Estado:** planificación de compras, no orden de compra.

[Demo Abasto](https://portfolio-fullstack-ia.vercel.app/lab/abasto/index.html) · [Código fuente](../../frontend_projects/01-crm-ventas-ia/public/lab/abasto/) · [Guion de aceptación](../CASOS.md)

## 1. Problema empresarial y solución
Un comprador revisa existencias, tránsito, ventas recientes y varias listas a mano. Sin límite de presupuesto puede pedir más de lo posible o ignorar qué referencias quedan sin cobertura. Abasto calcula una sugerencia por proveedor y empaque, permite validar precios y presupuesto, y reporta cobertura para todas las referencias (incluidas las no financiadas). Recibe necesidades de Norte en escenario independiente; ninguna acción compra ni altera stock.

**Usuario:** responsable de compras/reposición. **Entradas:** SKU, proveedor, stock, unidades en tránsito, plazo en días, tamaño del empaque y ventas de siete días de antigua a reciente, precio unitario COP y presupuesto cuando se desea simulación económica. **Salidas:** sugerencias, costos, CSV por proveedor/revisión consolidada, JSON de sesión y escenario residual aislado.

## 2. Ejecutar
Con Node.js 24/npm desde raíz del repo:
```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```
Abre http://127.0.0.1:3000/lab/abasto/index.html o demo pública. No hacen falta credenciales. Para uso por lotes sin interfaz:
```sh
node scripts/batch.mjs abasto entrada.csv propuesta.csv 2
node scripts/batch.mjs abasto entrada-con-precios.csv propuesta.csv 2 --budget 1200000
```
El número final representa días de reserva 0–14, presupuesto en pesos enteros. Segunda forma exige columna final precio. El recibo en stdout informa métricas, cotización, saldo, líneas, referencias con pendiente y SHA-256 entrada/salida. Una entrada inválida no sustituye la salida anterior. No hay proceso programado activo.

## 3. Recorrido reproducible (SKU faltante: 3)
En «Formato y origen de los datos» → Editar datos de entrada, pega el siguiente CSV UTF-8, punto y coma, sin comillas:
```csv
sku;proveedor;stock;transito;plazo;empaque;ventas7d;precio
77001;Ficticio;27;0;3;2;10,10,10,10,10,10,10;100
```
1. Establece Días de reserva=0, **Procesar lote**. Venta ponderada=10 por día; objetivo=30; saldo más tránsito=27; faltante=3, cuatro unidades sugeridas (dos empaques).
2. Precio unitario COP 100; **Presupuesto disponible · COP** = 200. La sugerencia inicial de cuatro unidades vale 400. Pulsa **Priorizar por cobertura**. Compra propuesta 1 paquete × 2 unidades, total 200, saldo proyectado 29, brecha 1. Verifica cobertura consolidada y descargas. Si seleccionas dos paquetes sin aumentar el presupuesto, debe bloquear la exportación por exceso. Con 400 y dos empaques: 31 proyectadas y brecha 0.
3. Guarda **Guardar sesión JSON**, recarga y **Retomar sesión JSON**. Revisa reserva, precios, paquetes y presupuesto. La información sigue siendo la fotografía de captura, no stock en vivo.
4. En caso [Conteo](conteo.md) → [Norte](norte.md), importa archivo Norte en **Paquete Norte JSON** una vez procesado el lote. Pulsa **Guardar revisión** tras comprobar sede, SKU, revisión, proveedor y tamaño de empaque. Elige **Paquete individual para escenario**; **Calcular escenario separado**. Con necesidad residual 3 y presupuesto 200, da 2 propuestas y brecha 1 (400, 4 unidades, brecha 0). **Exportar escenario CSV** mantiene escenario separado del plan normal: no sumar ambos ni descontar tránsito dos veces.
5. Reenvía un mismo lote: no debe duplicar revisión idéntica; los IDs contradictorios invalidan el paquete. Si hay dos revisiones guardadas, elige una sola; sedes diferentes del mismo SKU se consolidan solo dentro del paquete seleccionado. Si SKU no coincide exactamente, revisa producto manualmente antes de comprar.

## 4. Algoritmo, componentes y contratos
```text
CSV → validar, deduplicar → media ponderada de 7 días
 → objetivo por plazo+reserva → déficit → redondeo a empaque
 → precio y presupuesto → priorizar por cobertura → reporte completo
 ← Norte: escenario residual separado por revisión
```
- [engine.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/abasto/engine.mjs): media diaria d=Σ(i×venta_i)/28, i=1..7 (antigua→reciente), objetivo=ceil(d×(plazo+reserva)), sugerencia=ceil(max(0,objetivo−stock−tránsito)/empaque)×empaque. Plazo ≤365 días, empaque positivo y siete ventas enteras. Asume llegada puntual del tránsito.
- [budget.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/abasto/budget.mjs): precio unitario entero positivo, paquetes enteros no negativos y presupuesto entero seguro. Optimización ordena por menor días de cobertura (stock+tránsito sobre media diaria), luego SKU, toma hasta cantidad sugerida y presupuesto restante. El reporte muestra objetivo, saldo + tránsito, unidades propuestas, saldo proyectado, brecha=max(0,objetivo−saldo proyectado), costo. Es heurística de prioridad, no mochila óptima global ni modelo de demanda estadística.
- [receive.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/abasto/receive.mjs): importa sobre `replenishment-needs` v1 originado en norte; cada necesidad `id,siteId,sku,product,units,demand,stock,revision`. Valida versión/IDs, revisiones, duplicados y SKU. El escenario residual prioriza mayor necesidad, usa precio y empaque, agrupa por SKU dentro de una revisión, muestra faltas sin coincidencia y brechas; no muta el lote de Abasto. Archivo receptor máx. 500 KB.
- [app.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/abasto/app.mjs), [pipeline.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/pipeline.mjs), [session.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/session.mjs) gestionan vista previa, edición, filtros, descarga, sesión versionada validable. CSV compartido [batch.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/batch.mjs) limita 2.000 filas o 500 KB.

## 5. Pruebas, controles y fallos
Desde el CRM:
```sh
node --test tests/batch.test.mjs tests/cli.test.mjs tests/automation-session.test.mjs tests/automation-handoff.test.mjs tests/automation-envelope.test.mjs tests/v3-vertical.test.mjs
```
El caso V3 afirma matemática 30→27, dos unidades por 200 y brecha 1; cuatro por 400 y brecha 0; no modifica entradas, confirma duplicados y bloquea conflictos. Los tests prueban validación, cotización, continuidad y resumen con hashes; CLI requiere directorio escribible. El gate integrado está en [QA](../QA_RELEASE.md).
- Si descarga bloqueada, confirma precio de **todas** las referencias y revisa presupuesto/paquetes, sin modificar costos para forzar una compra. Si faltan siete ventas, corrige fuente. Si no coincide SKU, comprueba catálogo y revisión, no sustituyas nombres manualmente en el paquete.
- Archivos contienen precios/ventas/proveedores; limita a usuarios autorizados. Sesión JSON privada sin cifrar. No hay identidad real, orden, pago, sincronización ni stock en tiempo real. El costo cubre mercancía: no impuestos/fletes, caducidad, disponibilidad, retrasos, estacionalidad o MOQ especiales; revisar precio y stock reales antes de decidir.

## 6. Competencias y camino empresarial
Demuestra cálculo reproducible, automatización de lotes, aritmética de inventario/presupuesto, reglas de negocio, reportes auditables, validación y separación de escenarios. Para piloto: exportaciones autorizadas del sistema fuente, historial más largo y error de pronóstico, restricciones de proveedor/flete, aprobaciones y control de compras integrado con ERP, auditoría por roles. Medir faltantes, inventario excedente, tiempo de compra y cobertura real antes/después; no prometer ahorro o disponibilidad.
