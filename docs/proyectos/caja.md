# Caja · resumen auditable de revisión comercial

**Guía independiente de un componente embebido · V6.** No es una décima aplicación ni un sistema de caja, nómina o recaudo. [Abrir panel dentro de Reconix](https://portfolio-fullstack-ia.vercel.app/lab/reconix/index.html) · [Motor](../../frontend_projects/01-crm-ventas-ia/public/lab/caja/summary.mjs).

## 1. Qué resuelve

Un gerente necesita entender qué parte de un lote comercial ficticio ya fue revisado y qué cantidad todavía exige investigación, sin abrir extractos y sin divulgar referencias individuales. Caja agrega resultados de Reconix con el contrato exacto de las obligaciones CRM. No muestra efectivo, cuentas bancarias, dinero cobrado, saldo disponible ni utilidad. No sustituye un libro mayor ni un informe tributario. En un piloto, medir el tiempo para preparar el informe y la frecuencia de discrepancias del informe frente al lote, no una cifra inventada de recuperación.

## 2. Uso y arranque

Requiere Node 24 y npm. Desde raíz:

```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run dev -- --hostname 127.0.0.1
```

Abrir http://127.0.0.1:3000/lab/reconix/index.html. 
1. Seguir [CRM](crm.md) para generar obligaciones ficticias y [Reconix](reconix.md) para importar el archivo, conservar banco y confirmar el libro. Sin el origen de obligaciones, el resumen de Caja no es un informe comercial válido.
2. Revisar candidatos en Reconix. La sección **Caja · Resumen de revisión comercial** recalcula al aceptar o deshacer los cruces. Validar total comercial, confirmado y pendiente de revisión por estado.
3. Pulsar **Exportar resumen CSV** cuando los contratos son válidos. El CSV agregado separado por punto y coma no expone IDs/refs/fechas, ni motivo libre o banco. Sus etiquetas dicen explícitamente no es efectivo/no es pago. 
4. Repetir deshacer un cruce: la suma comercial no cambia, sólo se traslada el importe entre categorías. Un lote/revisión incongruente no debería devolver un total ficticio ni permitir exportar.

## 3. Caso reproducible

Fixture automático del recorrido V4:
| Obligación (ficticia) | Importe COP | Resultado |
|---|---:|---|
| A | 119.000 | exacta automática |
| B | 238.000 | ambigua, confirmada manualmente |
| C | 357.000 | misma referencia, importe distinto, revisión parcial |
| D | 476.000 | pendiente |
| Total | 1.190.000 | 4 obligaciones |

Tras resolver B: revisión confirmada = 119.000 + 238.000 = 357.000; sin revisión confirmada = 357.000 + 476.000 = 833.000. Conservación: 1.190.000 = 357.000 + 833.000. Antes de confirmar B, la revisión confirmada era 119.000. Un banco duplicado ocupado por B no vuelve a sumar la obligación. Para replicar las cifras exactas mediante código, desde CRM ejecutar `node --test tests/v4-vertical.test.mjs`. Estas son aserciones sobre datos sintéticos, no KPI financiero.

## 4. Arquitectura y datos

`summarizeCollections(receivablesEnvelope, reviewEnvelope=null)` es una función pura de `public/lab/caja/summary.mjs`, no un almacén. Valida con `public/lab/ops-envelope.mjs` schemaVersion 1 y los tipos/source correctos, ID/ref/amount exactos, razón permitida, suma segura en enteros y moneda COP. Registros sin resultado quedan unreviewed. Estados: confirmed-auto, confirmed-manual, pending, ambiguous, occupied, partial-review, unreviewed. Cada uno tiene count y amount; sólo los dos primeros suman confirmado. Devuelve commercialSnapshotId, reviewSnapshotId, groups con count, commercialAmount, reviewedCount, confirmedReviewAmount, pendingReviewAmount y byStatus. No transforma moneda. `collectionSummaryCSV` emite UTF-8 con BOM, comillas y protección básica de fórmulas en celdas de texto.
 
El componente se alimenta desde `public/lab/reconix/app.mjs` y `public/lab/reconix/receivables.mjs`, no hace llamadas bancarias o persistencia central. Los archivos versionados no llevan firma. No conservar información real ni considerar una revisión local autenticada.
 
## 5. Validar y solucionar problemas

```sh
# Desde frontend_projects/01-crm-ventas-ia
node --test tests/collection-summary.test.mjs tests/receivables.test.mjs tests/v4-vertical.test.mjs
```

La prueba integra evidencia real del motor Reconix, rechaza revisiones sin obligación idéntica, estados inválidos, importes y divisas inconsistentes, comprueba suma/CSV y privacidad. El test CLI requiere permiso normal para crear un directorio temporal. Si el panel no presenta totales, revisar importación CRM y estado de revisión, no inventar un cero; exportar respaldo antes de reemplazar el libro. Si la hoja de cálculo interpreta mal CSV, importar con UTF-8 y separador ; sin cambiar valores. Si faltan datos, reabrir el archivo original y validar IDs en lugar de editar un total manualmente.

## 6. Próximas mejoras empresariales

Integrar a un sistema con roles, registro de auditoría autenticado y snapshots firmados; usar moneda y periodos acordados, controles de conciliación de sumas y definiciones fiscales con contabilidad. Diseñar indicadores de antigüedad y trazabilidad de resolución tras validación. No añadir indicadores de recaudo sin fuente de datos aprobada ni aceptar PII en el CSV agregado. 

**Capacidades demostradas:** diseño de informes conservativos, funciones puras, contratos de snapshots, exportación CSV, validación cruzada, separación del dato individual y agregado.
