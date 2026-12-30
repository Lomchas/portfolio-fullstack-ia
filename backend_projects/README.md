# Backend

Las dos API se ejecutan con Next.js. GET devuelve metadatos del servicio. POST requiere application/json. El tamaño máximo es 192 KiB. Los errores de formato, tamaño, tipo y validación usan 400, 413, 415 y 422. La interfaz procesa los CSV localmente con los mismos motores que las API. El envío de JSON a los endpoints es independiente. Solo usar información ficticia.

- [Reconix /api/v1/reconix](https://portfolio-fullstack-ia.vercel.app/api/v1/reconix)
- [Ruta /api/v1/ruta](https://portfolio-fullstack-ia.vercel.app/api/v1/ruta)

## Reconix

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/reconix/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/reconix/engine.mjs)

Conciliación uno a uno con revisión de ambigüedades. Revisa el movimiento B02, documenta tu decisión y cambia la tolerancia a cero días. El algoritmo no reutiliza un asiento. Una decisión manual reserva su asiento, pero no convierte automáticamente otra ambigüedad en coincidencia única. Si ya no quedan asientos libres, el estado `Asiento ocupado` indica que debes deshacer un cruce previo antes de revisar. Los saldos firmados `totals` (banco, libro, conciliado y pendientes) y los `counts` por estado permiten comprobar que el saldo global es igual a la diferencia de los saldos pendientes. `availableCandidates` cuenta opciones libres para cada fila pendiente; `candidates` conserva las opciones originales. El nombre de archivo y decisiones viven en la sesión del navegador; exporta antes de recargar. Se admiten hasta 1.000 filas por lado, importes enteros con signo y fechas ISO. No procesa dinero ni escribe en un ERP.

## Ruta

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/ruta/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/ruta/engine.mjs)

Optimización de recorridos con Held–Karp. Cambia roundTrip a false para terminar en la última parada. El origen es el primer punto. Acepta matrixKm dirigida o calcula distancias geodésicas. Sin tráfico. También acepta un horario opcional `schedule: { departure: "08:00", speedKmh: 30, serviceMinutes: 15 }`. Devuelve `itinerary` con `startMinute`, `endMinute`, `elapsedMinutes` y visitas; los minutos son absolutos desde la medianoche del primer día, incluidos días siguientes. La atención se aplica a cada destino, no al regreso a base. Se calcula con distancias sin redondear y se redondea al minuto por tramo. El JSON exportado por la UI reproduce exactamente el despacho por API. Sin `schedule` la respuesta mantiene el contrato previo. Hasta 12 destinos. Tiempo O(n²2ⁿ) y memoria O(n2ⁿ).
 
## Pruebas de regresión

Desde `frontend_projects/01-crm-ventas-ia` ejecuta `node --test tests/backend-contract.test.mjs`. Se prueban asignaciones duplicadas, asientos ocupados, fecha inválida, matriz dirigida, cruce de medianoche, precisión de tiempos y códigos HTTP 200/400/415/422 del adaptador. Para verificar el servidor Next.js, levanta `npm run dev` y ejecuta `node --test tests/smoke.mjs` desde otra terminal. Estos son pilotos con datos sintéticos, sin persistencia central, conexión a sistemas contables ni tráfico real.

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
