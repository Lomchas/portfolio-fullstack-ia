# Backend

Las dos API se ejecutan con Next.js. GET devuelve metadatos del servicio. POST requiere application/json. El tamaño máximo es 192 KiB. Los errores de formato, tamaño, tipo y validación usan 400, 413, 415 y 422. La interfaz procesa los CSV localmente con los mismos motores que las API. El envío de JSON a los endpoints es independiente. Solo usar información ficticia.

- [Reconix /api/v1/reconix](https://portfolio-fullstack-ia.vercel.app/api/v1/reconix)
- [Ruta /api/v1/ruta](https://portfolio-fullstack-ia.vercel.app/api/v1/ruta)

## Reconix

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/reconix/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/reconix/engine.mjs)

Conciliación uno a uno con revisión de ambigüedades. Revisa el movimiento B02, documenta tu decisión y cambia la tolerancia a cero días. El algoritmo no reutiliza un asiento. Una decisión manual reserva su asiento, pero no convierte automáticamente otra ambigüedad en coincidencia única. Si ya no quedan asientos libres, el estado `Asiento ocupado` indica que debes deshacer un cruce previo antes de revisar. Los saldos firmados `totals` (banco, libro, conciliado y pendientes) y los `counts` por estado permiten comprobar que el saldo global es igual a la diferencia de los saldos pendientes. `availableCandidates` cuenta opciones libres para cada fila pendiente; `candidates` conserva las opciones originales. El lote y decisiones viven en memoria del navegador. **Guardar sesión JSON** conserva ambos extractos, tolerancia, decisiones e historial de match/undo (formato versionado 1); **Restaurar sesión** valida el motor, la estructura y coherencia final del historial antes de reemplazar datos. El historial importado es editable fuera de la aplicación y no constituye auditoría autenticada; evita compartir archivos con información privada. Límite 10.000 eventos y 16 MiB por JSON. El registro JSON anterior sigue siendo un informe, no un archivo de restauración. Se admiten hasta 1.000 filas por lado, importes enteros con signo y fechas ISO. No procesa dinero ni escribe en un ERP.

### CRM → Reconix · revisión de obligaciones

Con datos sintéticos, exporta desde CRM un envelope `receivables` (`source:crm`) y cárgalo en **Importar obligaciones CRM**. El archivo limita 2 MiB y 1.000 obligaciones, cada una con id, quoteId, date (ISO calendario), ref interna ASCII, amount entero COP positivo (≤100.000.000.000) y currency COP. Repeticiones idénticas se canonicalizan; referencias normalizadas o cotizaciones duplicadas en IDs distintos se rechazan. Antes de reemplazar el libro, se muestra el listado, importe y número de filas y se requiere confirmación. Conserva el extracto, descarga un respaldo de la sesión anterior, y reinicia decisiones. El formato de sesión puede incluir las obligaciones originales; al restaurar se verifica que el libro coincide exactamente con ellas.

El panel por obligación marca cruce exacto automático o manual según el motor, ambigüedad, candidato ocupado, importe distinto para revisión (posible parcial, no confirmado) o pendiente. No suma pagos parciales ni infiere transferencias, contabilización, cartera cobrada o pagos reales. El mismo movimiento y asiento siguen siendo uno a uno. Los motivos manuales completos quedan en el historial local; el envelope exportado `collection-review` (`source:reconix`) contiene sólo id original, ref, amount (COP implícito), status y reason controlado, no información bancaria ni motivo libre. Estados: confirmed-auto, confirmed-manual, pending, ambiguous, occupied, partial-review. Motivos: unique-exact, manual-documented, no-exact-candidate, ambiguous-exact, candidate-occupied, same-ref-different-amount. El panel **Caja · Resumen de revisión comercial** calcula total comercial, importe de cruces confirmados, importe pendiente de revisión y conteos por estado usando el mismo contrato de Caja; se actualiza al confirmar/deshacer cruces y permite descargar CSV agregado sin referencias ni datos personales. Si el archivo o revisión no es válido, no presenta totales ni permite exportar el resumen. La revisión no modifica CRM ni ERP. Los archivos no están autenticados y deben tratarse como datos sintéticos/locales.

## Ruta

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/ruta/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/ruta/engine.mjs)

Optimización de recorridos con Held–Karp. Cambia roundTrip a false para terminar en la última parada. El origen es el primer punto. Acepta matrixKm dirigida o calcula distancias geodésicas. Sin tráfico. También acepta un horario opcional `schedule: { departure: "08:00", speedKmh: 30, serviceMinutes: 15 }`. Devuelve `itinerary` con `startMinute`, `endMinute`, `elapsedMinutes` y visitas; los minutos son absolutos desde la medianoche del primer día, incluidos días siguientes. La atención se aplica a cada destino, no al regreso a base. Se calcula con distancias sin redondear y se redondea al minuto por tramo. El JSON exportado por la UI reproduce exactamente el despacho por API y puede volver a cargarse en **Restaurar datos de ruta JSON** con matriz, modo y horario. Valida antes de reemplazar; un CSV de matriz inválido conserva el último plan válido. Un JSON de API sin schedule utiliza el horario inicial de la interfaz. Sin `schedule` la respuesta mantiene el contrato previo. Hasta 12 destinos. Tiempo O(n²2ⁿ) y memoria O(n2ⁿ).

### Órbita → Ruta · ventanas horarias y capacidad

Carga un JSON `dispatch-ready` de Órbita (source orbita, versión 1), con 1–9 entregas sintéticas de una fecha y registros exactos id=dispatch:quoteId, workOrderId=work:quoteId, stopId=stop:quoteId, stopName (etiqueta sintética Demo parada CODE, 1–20 letras ASCII/dígitos/guiones; mayúsculas indiferentes y etiquetas únicas sin distinguir mayúsculas), lat, lon, date, windowStart, windowEnd, serviceMinutes, units. Fecha entre 2000 y 2099. Ventanas HH:mm de la jornada local Medellín, inicio anterior al fin, servicio 0–720 minutos que cabe en ventana y 1–1.000.000 unidades por entrega. Previsualiza y confirma; conserva la base elegida, reemplaza destinos y elimina matriz anterior por seguridad. Carga nuevamente una matriz dirigida si corresponde. Configura capacidad real entera 1–9.000.000 unidades, hora de salida y velocidad; retorno y límite de regreso son opcionales, regreso en el mismo día. Sin transporte real, mapas pagos ni envío de órdenes. Para dividir el manifiesto, crea otro archivo en Órbita: no divide automáticamente, no recoge ni recarga mercancía.

Contrato de API adicional (los campos históricos se conservan sin constraints):

```json
{"stops":[{"name":"Demo base","lat":6.25,"lon":-75.6},{"id":"stop:q1","name":"Demo entrega","lat":6.2,"lon":-75.5,"windowStart":"08:00","windowEnd":"10:00","serviceMinutes":20,"units":3}],"roundTrip":true,"schedule":{"departure":"08:00","speedKmh":30,"serviceMinutes":0},"constraints":{"date":"2026-12-31","vehicleCapacity":5,"returnDeadline":"11:00"}}
```

DFS exacto acotado a 9 destinos (9! órdenes máximo) con poda por costo no negativo y ventanas. Viaje por tramo en minutos con ceil antes de redondear distancia, espera si llega temprano, servicio debe **terminar** antes o en el límite de ventana. Optimiza distancia total entre soluciones completas factibles; empate por hora final y luego orden de IDs estable. La respuesta `feasible:true` incluye path, legs, optimalKm, requiredUnits, vehicleCapacity, itinerary con llegada, inicio/fin servicio, espera y unidades. Si se excede la capacidad o ninguna secuencia cumple ventanas/regreso devuelve HTTP 200 `feasible:false` con reason capacity/windows y sin ruta parcial. Entrada inválida devuelve 422. El modo libre hasta 12 destinos mantiene Held–Karp y contrato previo. El esquema visual es línea recta sin escala o matriz aportada; no garantiza tránsito ni tiempos reales. Exporta CSV/JSON sólo si existe plan completo factible; JSON restaura exactamente las restricciones y cálculo. Sin datos sensibles ni despacho efectivo.

## Pruebas de regresión

Desde `frontend_projects/01-crm-ventas-ia` ejecuta `node --test tests/backend-contract.test.mjs tests/backend-session.test.mjs tests/receivables.test.mjs tests/ruta-constrained.test.mjs`. Se prueban asignaciones duplicadas, asientos ocupados, fecha inválida, matriz dirigida, cruce de medianoche, precisión de tiempos y códigos HTTP 200/400/415/422 del adaptador, restauración local, rechazo de historial inconsistente y límites JSON. Para verificar el servidor Next.js, levanta `npm run dev` y ejecuta `node --test tests/smoke.mjs` desde otra terminal. Estos son pilotos con datos sintéticos y sesiones portables explícitas, sin persistencia central, autenticación, integración contable, geocodificación ni tráfico real. Para operación empresarial faltan gestión de usuarios, almacenamiento/transacciones/auditoría segura, contratos de importación específicos por sistema y validación con usuarios autorizados. Ruta no resuelve múltiples vehículos, ventanas horarias ni capacidad de carga; no prometer navegación real.

<details><summary>Plan original y convenciones anteriores</summary>

# Backend Projects (desplegables en Render / Railway)

Cada subcarpeta aquí es **1 API independiente** con su propio `package.json` o `requirements.txt`.

## Reglas:
1. Nombre `kebab-case`: `01-api-ventas-ia`, `02-api-cotizador`, etc.
2. Debe exponer `GET /health` para healthchecks del hosting.
3. Usa variables de entorno (`process.env` / `os.getenv`), nunca hardcodees keys.

## Próximos proyectos a crear:
- [ ] `01-api-ventas-ia` — leads, scoring, emails con IA
- [ ] `02-api-cotizador-pdf` — genera PDF + envía WhatsApp/email

</details>
