# Caja: resumen de obligaciones y revisión de conciliación

Módulo puro V4, sin interfaz duplicada ni servicios externos. Utiliza dos paquetes locales versionados v1: `receivables` (origen `crm`) y `collection-review` (origen `reconix`). Es un **resumen de obligaciones comerciales y estados de revisión**, no un extracto bancario, saldo contable, confirmación de cobro ni instrucción de contabilización. Los IDs, referencias y valores del paquete pueden ser sensibles; solo usar datos autorizados y no compartir paquetes reales.

## Contrato de entrada y salida

- Obligación `{id,quoteId,date,ref,amount,currency}`: ID `crm:<quoteId>`, referencia exacta `COBRO:<quoteId>`, fecha real `YYYY-MM-DD`, importe entero positivo en COP. Rechaza monedas distintas porque revisión V4 no incluye campo divisa; no hace conversiones ni suma monedas heterogéneas.
- Revisión `{id,ref,amount,status,reason}`: mismo ID, referencia e importe exactos. Motivo cerrado según estado: `confirmed-auto/unique-exact`, `confirmed-manual/manual-documented`, `pending/no-exact-candidate`, `ambiguous/ambiguous-exact`, `occupied/candidate-occupied`, `partial-review/same-ref-different-amount`. No acepta identificadores bancarios ni texto libre de evidencia.
- Entrada opcional de revisión ausente: todas las obligaciones quedan `unreviewed`. Si un resultado no corresponde inequívocamente a la obligación, rechaza todo el reporte; duplicados idénticos se deduplican por ID mediante contrato común, conflicto se rechaza.
- Resultado `summarizeCollections(receivablesEnvelope, reviewEnvelope?)` en `public/lab/caja/summary.mjs`: `groups` por moneda, con cantidad de obligaciones, importe comercial, cantidad revisada, importe en revisión confirmada, importe sin revisión confirmada y desglose de cantidades/importes por estado. `commercialAmount === confirmedReviewAmount + pendingReviewAmount`; ninguno implica que el dinero haya entrado a caja. No devuelve un gran total multimoneda.
- `collectionSummaryCSV(result)` genera CSV UTF-8 BOM, punto y coma, filas separadas por moneda y estado. No exporta IDs, referencias ni datos bancarios. Las tres filas de total son subtotales de referencia; no sumarlas junto con las filas de estados en Excel.

## Escenario sintético reproducible

Una obligación de $100 COP con coincidencia exacta revisada y otra de $200 COP sin revisión: comercial $300, revisión confirmada $100, sin revisión confirmada $200. Al reimportar idéntico el mismo ID, la cifra no se duplica. Cambiar importe/referencia de una revisión, enviar ID ajeno o mezclar USD con COP bloquea la salida; en ningún caso se modifica CRM o Reconix.

Desde `frontend_projects/01-crm-ventas-ia`:

```sh
node --test tests/collection-summary.test.mjs
node scripts/collection-summary.mjs cobros.json revision.json > resumen-caja.csv
# Sin revisión: solo clasificación de obligaciones como no revisadas
node scripts/collection-summary.mjs cobros.json > resumen-pendientes.csv
```

La CLI recibe máximo 2 MiB por paquete, emite CSV solo si todo valida, y devuelve código 1 con error si no. Usa un archivo de salida nuevo al redirigir; el shell puede truncar un archivo existente antes de ejecutar la CLI. Las pruebas usan archivos sintéticos temporales y verifican salida y código de retorno. El módulo no conserva historial, no marca cobros pagados, no registra pagos parciales, no hace cálculo tributario, no llama a ERP/bancos ni autentica un archivo importado. Para un piloto real se requieren identidad, trazabilidad, controles contables y fuentes autorizadas.
