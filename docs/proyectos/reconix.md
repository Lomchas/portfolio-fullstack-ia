# Reconix · conciliación asistida y revisión comercial

**Guía independiente · V6 · datos ficticios.** [Abrir Reconix](https://portfolio-fullstack-ia.vercel.app/lab/reconix/index.html) · [Contrato HTTP](../../backend_projects/README.md).

## 1. Problema, usuario y valor

Una persona de contabilidad compara movimientos bancarios contra un libro de registros y debe justificar coincidencias dudosas. Reconix reduce la revisión repetitiva mediante reglas reproducibles, muestra candidatos y conserva motivos de selección. No accede a cuentas, no mueve dinero, no valida comprobantes originales ni registra asientos en Siigo. El indicador a evaluar en un piloto autorizado sería tiempo por lote, diferencias detectadas y falsos cruces, no «dinero recuperado».

## 2. Componentes

Motor JS puro `public/lab/reconix/engine.mjs`; interfaz en `app.mjs`; conversión de obligaciones en `receivables.mjs`; contrato de sesión `public/lab/backend-session.mjs`; adaptador HTTP `lib/services/reconix.mjs`; endpoint Next.js `/api/v1/reconix`. Los dos extractos y decisiones existen en memoria de navegador; las sesiones se guardan/restauran explícitamente (JSON v1). La API es de cálculo sin estado, usa el mismo motor, no conserva los extractos. Cada lado admite hasta 1.000 filas con fecha ISO calendario, ID único, referencia e importe entero firmado. Tolerancia de fechas 0–7 días. El CSV local no es una transmisión automática a API.

## 3. Arranque y prueba rápida

Desde raíz:

```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run dev -- --hostname 127.0.0.1
```

Abrir http://127.0.0.1:3000/lab/reconix/index.html. 
1. Pulsar **Ejemplo** y comparar. La muestra tiene tres cruces automáticos sobre cinco movimientos bancarios. B02 es 450.000 con dos candidatos L02/L03; no debe confirmarse automáticamente.
2. En el movimiento B02, **Revisar (2)**; elegir L02 y motivo “Comprobante de caja 247” (ficticio), **Confirmar cruce**. Esperar cuatro cruces confirmados; L03 queda pendiente en libro y B04 sin asiento. Un asiento reservado no puede usarse otra vez, aunque otro banco tuviera ese candidato; el estado **Asiento ocupado** exige deshacer una decisión previa.
3. Deshacer el cruce manual y comprobar L02 disponible. Cambiar **Margen de fecha** a 0; comparar los nuevos resultados sin asumir que un candidato ahora libre es automático. Verificar banco = conciliado + saldo banco pendiente; libro = conciliado + saldo libro pendiente (importes firmados).
4. **Informe CSV** y **Registro JSON** generan evidencia de informe. Para continuidad, usar **Guardar sesión JSON**; recargar e importar con **Restaurar sesión**. Rechazar esquema incorrecto, historial incoherente o registros contradictorios sin perder el lote anterior.

## 4. Importación desde CRM y revisión en Caja

1. En [CRM](crm.md), crear obligación COP aprobada y exportar JSON. En Reconix preparar primero **Importar dos CSV**: el banco ficticio que se desea conservar y un libro provisional. Usar las columnas del ejemplo descargable (ID, fecha, referencia, pesos enteros con signo); no modificar datos de origen reales. 
2. **Importar obligaciones CRM** acepta envelope v1 kind receivables/source crm (máximo 2 MiB, 1.000 filas), campos id, quoteId, date, ref, amount COP positivo hasta 100.000.000.000, currency COP. La referencia interna exacta se conserva; duplicados idénticos se canonicalizan, contradicciones se rechazan.
3. La previsualización conserva banco y propone nuevo libro; comprobar filas e importe. **Guardar copia y reemplazar libro** descarga respaldo de la sesión anterior y reemplaza sólo al confirmar; reinicia decisiones. Cancelar no muta. 
4. El panel **Revisión de obligaciones CRM** distingue unique-exact, manual-documented, ambiguous-exact, candidate-occupied, same-ref-different-amount y no-exact-candidate. Si referencia coincide pero importe difiere, muestra posible parcial para revisión; no suma pagos parciales ni autoriza un cruce no exacto. Exportar **revisión JSON**: sólo id, ref, amount, status y reason controlado, sin identificador de banco ni razón libre.
5. [Caja](caja.md) muestra total comercial, importe de revisión confirmada, importe pendiente y estados; no prueba pago real.

Fixture V4 reproducible por tests: obligaciones 119.000, 238.000, 357.000 y 476.000 COP; banco ficticio tiene cruce exacto de la primera, dos movimientos equivalentes de la segunda, importe diferente de 100.000 para tercera y movimiento de cuarta fuera de tolerancia (2026-12-15 frente a 2026-12-30). Manualmente justificar un candidato de la segunda. Resultado esperado: 1.190.000 total, 357.000 confirmados por revisión, 833.000 pendientes. Los estados no representan extractos reales.

## 5. API y modelo de errores

GET `/api/v1/reconix` devuelve metadatos; POST `Content-Type: application/json` con `{bank,ledger,days,decisions}`. Ejemplo local:

```sh
curl -s http://127.0.0.1:3000/api/v1/reconix -H 'Content-Type: application/json' -d '{"bank":[{"id":"B1","date":"2026-12-30","ref":"DEMO","amount":119000}],"ledger":[{"id":"L1","date":"2026-12-30","ref":"DEMO","amount":119000}],"days":0,"decisions":[]}'
```

Esperar un cruce y saldo pendiente cero. La respuesta incluye rows, counts, totals; cada fila distingue candidates originales y availableCandidates actuales. Una decisión manual requiere banco, asiento y motivo y sólo se acepta si elegible. El contrato HTTP limita 192 KiB; 400 formato inválido, 413 tamaño, 415 tipo y 422 validación. No hay almacenamiento, autenticación ni conciliación contable oficial en el endpoint público. Usar exclusivamente datos inventados.

Fuentes: [motor](../../frontend_projects/01-crm-ventas-ia/public/lab/reconix/engine.mjs), [contrato de obligaciones](../../frontend_projects/01-crm-ventas-ia/public/lab/reconix/receivables.mjs), [sesión](../../frontend_projects/01-crm-ventas-ia/public/lab/backend-session.mjs), [servicio REST](../../frontend_projects/01-crm-ventas-ia/lib/services/reconix.mjs).

## 6. Pruebas, fallos y evolución

Desde directorio CRM:

```sh
node --test tests/backend-contract.test.mjs tests/backend-session.test.mjs tests/receivables.test.mjs tests/collection-summary.test.mjs tests/v4-vertical.test.mjs
```

Con servidor iniciado, ejecutar `DEMO_ORIGIN=http://127.0.0.1:3000 node --test tests/smoke.mjs`. Las primeras pruebas prueban asignaciones dobles, coincidencia, importación atómica, sesión, importes y privacidad. La suite de humo usa HTTP real. La restauración valida el resultado y coherencia del historial; permite 10.000 eventos y 16 MiB de JSON. Si la página se recarga sin respaldo, el lote en memoria se pierde; no confundir registro de informe con respaldo de sesión. Si un archivo contradice importe/referencia, revisar el original y no forzar. Un motivo libre puede identificar personas y el historial local es editable fuera del app, no auditoría autenticada.

Próximos pasos para empresa: validación con contadores y extractos autorizados anonimizados, conectores acordados y formatos específicos, doble aprobación sobre casos complejos, base central con trazabilidad, controles de acceso y retención, manejo de pagos parciales sólo bajo política validada, reconciliación de errores de importación. No prometer precisión de producción a partir de los tests.

**Capacidades demostradas:** reglas deterministas, modelado one-to-one, validación de contratos HTTP/CSV/JSON, privacidad, aritmética conservativa y QA de escenarios ambiguos.
