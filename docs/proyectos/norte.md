# Norte · Redistribución de inventario entre sedes

**Tipo:** Frontend Vue/TypeScript · **Versión documentada:** suite V6 · **Estado:** simulador de decisión y ajustes locales.

[Demo Norte](https://portfolio-fullstack-ia.vercel.app/lab/norte/index.html) · [Paquete fuente](../../frontend_projects/02-norte/) · [Guion integrado](../CASOS.md)

## 1. Problema y solución
Una pyme con tres tiendas puede comprar de más en una, mientras otra tiene faltantes. Norte sugiere trasladar excedentes hacia demanda no cubierta si el margen unitario menos el transporte justifica el traslado y hay capacidad. El usuario revisa y confirma a nivel local. Además recibe diferencias de un conteo físico y genera necesidades de reposición actuales para Abasto. El margen recuperable es una hipótesis aritmética del escenario, no venta ni utilidad observada.

**Usuario:** planificador de inventario. **Entradas:** tres sedes distintas, matriz de costos unitarios, referencias, margen, stock, demanda por sede, capacidad y factores de demanda. **Salidas:** faltantes, plan propuesto, margen recuperable, historial y CSV; propuesta auditada de ajuste y necesidades residuales JSON.

## 2. Ejecutar
La demo publicada usa el artefacto generado del paquete Vue dentro del CRM. Para desarrollo independiente (Node.js 24/npm):
```sh
cd frontend_projects/02-norte
npm ci
npm test
npm run build
npm run dev -- --hostname 127.0.0.1
```
Abre la URL indicada por Vite. Para regenerar la demo a desplegar, copia `dist/index.html` a `../01-crm-ventas-ia/public/lab/norte/index.html` y ejecuta los gates de la suite antes de publicar. No hacen falta credenciales o APIs.

## 3. Uso: redistribución y control de revisiones
1. Abre la plantilla original. Al restablecer parámetros, muestra 123 faltantes, capacidad 65 y margen recuperable COP 303.900 en el fixture original. Reduce **Capacidad de traslado** y cambia **Demanda prevista** o Ajustar por sede. Comprueba cobertura residual, sugerencias y margen.
2. Pulsa **Revisar plan**, verifica las unidades/origen/destino del diálogo y **Confirmar** solo si es lo deseado. Se actualiza el inventario local y se incrementa revisión; el mismo plan repetido no debe duplicar movimientos.
3. En Historial descarga CSV; conserva **Copia JSON completa** antes de sustituir datos. Para cargar otro inventario usa **Cargar inventario**, tres nombres distintos de sede y costo por unidad para los pares 1↔2, 1↔3 y 2↔3. Descarga CSV de plantilla o pega datos en «Datos de inventario»; **Aplicar inventario** sustituye historiales previa confirmación.

Contrato de inventario (separador punto y coma, 1–500 referencias, nombre único y siete enteros no negativos):
```csv
producto;margen;stock1;stock2;stock3;demanda1;demanda2;demanda3
Café de origen;1000;30;0;0;30;0;0
```
Para este caso escribe exactamente Bodega norte, Bodega sur, Bodega central, costos 100 COP por unidad y usa demanda 100 %, factores 0. La plantilla usa el nombre de producto, no una columna SKU independiente.

## 4. Uso: Conteo → Norte → Abasto
1. Con el catálogo anterior (30 en norte, 0 en las restantes) crea el corte de [Conteo](conteo.md) 30→27. Conserva el JSON de propuesta.
2. En Norte, **Importar ajustes de Conteo**. Debe indicar Listo si sede y nombre coinciden exactamente, saldo actual 30 y no hay mapeos SKU contradictorios. Elige fila; **Confirmar ajustes seleccionados** y confirma explícitamente. Historial de ajustes registra 30→27, origen/cierre, fecha y nueva revisión. Reimportar el mismo ajuste: Ya aplicado; otro ID con saldo obsoleto: Conflicto. Una fila inválida seleccionada bloquea toda la selección.
3. Revisa plan de redistribución sin inventario donante: no hay traslados positivos; faltan tres unidades. **Exportar faltantes actuales a Abasto** descarga JSON `norte-necesidades-abasto.json`, cálculo del saldo actual (no del plan sugerido sin confirmar). En [Abasto](abasto.md) selecciona Paquete Norte JSON, revisa, guarda y simula presupuesto por separado. No se reserva, compra ni modifica stock al exportar.
4. En escenario inicial 30 → 27, necesidad residual 3, SKU 77001 después del ajuste. Antes de un mapeo de Conteo, Norte usa nombre de producto como identificador SKU en residual: verifica coincidencia exacta con Abasto; no fuerza una asociación.

## 5. Arquitectura y algoritmo
```text
CSV/seed → estado local (stock + revisión + historia)
  → balance de cada sede → candidatos positivos → plan por capacidad
  → revisión → validación/recomputación → confirmación
  ← inventory-adjustments v1 de Conteo (selección explícita)
  → replenishment-needs v1 para Abasto (saldo actual)
```
- [plan.ts](../../frontend_projects/02-norte/src/plan.ts): demanda objetivo = techo(demanda base×(porcentaje general + factor sede)/100); balance = stock − objetivo. Elige pares origen excedente/destino déficit con beneficio unitario margen − costo positivo; ordena de mayor a menor. Unidades = mínimo(excedente, déficit, capacidad restante); ganancia potencial = suma(unidades×beneficio). El modelo de tres sedes garantiza un donante o receptor común por SKU; no extrapolar a N almacenes, costos fijos, restricciones de vehículos o tiempos. El plan confirmado se recalcula y compara ID, revisión, cantidades y beneficio.
- [inventory.ts](../../frontend_projects/02-norte/src/inventory.ts) valida CSV, nombres únicos (sin caracteres especiales peligrosos), tres sedes, matriz y cantidades. [backup.ts](../../frontend_projects/02-norte/src/backup.ts) valida copia de estado; [App.vue](../../frontend_projects/02-norte/src/App.vue) maneja UI, localStorage, control de concurrencia y restauración.
- [ops.ts](../../frontend_projects/02-norte/src/ops.ts): recibe `inventory-adjustments` v1 hasta 2 MiB, 2.000 registros; valida IDs, fecha, delta, mapeo, duplicados y revisión. `replenishment-needs` v1 incluye `id,siteId,sku,product,units,demand,stock,revision`; IDs del registro derivados de SHA-256 del contenido. No transmite precio, proveedor ni datos personales. Abasto acepta revisión de un lote individual.
- [Network.vue](../../frontend_projects/02-norte/src/Network.vue) visualiza movimientos (no geolocalización); Vue y Vite generan artefacto autocontenido.

## 6. QA, riesgos y recuperación
```sh
# Desde la raíz
node --test frontend_projects/02-norte/plan.test.mjs
node --test frontend_projects/01-crm-ventas-ia/tests/v3-vertical.test.mjs
```
El gate V6 dejó 10 pruebas de Norte, incluyendo 527 escenarios para comprobar el plan; las pruebas verticales verifican ajuste explícito, IDs, atomicidad y residual sin compras. Guarda resultados vinculados al SHA, no declares rentabilidad real. Ver [QA](../QA_RELEASE.md).
- En browser, revisa dos pestañas y alarma de inventario modificado; nuevo plan debe revisarse contra revisión vigente. La protección de escrituras usa lock cuando está disponible y comparación contra el estado local guardado; no es transacción distribuida ni auth.
- La copia JSON completa contiene inventarios e historial no cifrados, no la compartas sin autorización. Si aparece estado protegido, descarga original, valida una copia y restaura (máximo 5 MB) o aplica inventario explícitamente después de revisar. No borres localStorage como arreglo.
- Si sede/producto no encontrado, alinea catálogo de Conteo y Norte sin reescribir el ajuste; ante conflicto de saldo, investiga el saldo antes de aceptar. La confirmación local no significa traslado físico.

## 7. Competencias y próximos pasos
Modelado de optimización bajo restricciones, Vue reactividad, TypeScript, contratos de interoperabilidad, validación y pruebas de propiedades, estado versionado y prevención de reintentos. Para uso empresarial: catálogo SKU independiente de nombres y por tenant, optimizador para más sedes con modelo de transporte/costos fijos, autorizaciones y movimientos físicos confirmados en servidor, integración ERP autorizada. Medir faltantes cubiertos y costo de traslados reales frente a línea base con piloto; no prometer ganancias.
