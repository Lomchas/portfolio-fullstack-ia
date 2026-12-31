# Ruta · planificación exacta de recorrido y entregas

**Guía independiente · V6 · laboratorio de rutas sintéticas.** [Abrir Ruta](https://portfolio-fullstack-ia.vercel.app/lab/ruta/index.html) · [Contrato HTTP](../../backend_projects/README.md).

## 1. Problema

Para una empresa de reparto, elegir paradas en un orden factible exige considerar distancias, tiempos, capacidad y ventanas de atención. Ruta permite comparar recorridos sobre una matriz aportada, detectar pedidos incompatibles y preparar hoja de ruta. No navega, no geolocaliza conductores, no calcula tráfico ni envía vehículos. Su objetivo es la distancia de la matriz de entrada, no tiempo real o costo total de la flota. Indicadores para un piloto: distancia definida versus alternativa, restricciones incumplidas y tiempo de planificación humana con datos autorizados.

## 2. Arquitectura y algoritmos

`public/lab/ruta/engine.mjs`: Held–Karp exacto para hasta 12 destinos en modo libre, matriz dirigida o distancias geodésicas; origen es primera fila, circuito o final libre. Complejidad O(n²2ⁿ) tiempo/O(n2ⁿ) memoria. Con horario opcional, genera itinerario de minutos absolutos desde medianoche del primer día, usando distancias no redondeadas antes del redondeo de cada tramo; servicio en destinos, no al regreso a base. 

`constrained.mjs`: DFS exacto acotado a nueve destinos con ventanas y capacidad de un solo vehículo/viaje. Poda por costo no negativo y ventanas; `ceil` de minutos de viaje, espera si llega temprano y servicio debe terminar dentro de ventana inclusiva. Minimiza distancia entre recorridos factibles, desempata por hora final y luego IDs. No hay división automática, múltiples vehículos ni recargas. `dispatch.mjs` prepara manifiesto desde Órbita. Interfaz en `app.mjs`, adaptador HTTP en `lib/services/ruta.mjs`; el cálculo local usa los mismos motores que POST. Las entradas viven en memoria y se pueden exportar/restaurar con JSON; no hay base central.

## 3. Arranque y uso general

Desde raíz:

```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run dev -- --hostname 127.0.0.1
```

Abrir http://127.0.0.1:3000/lab/ruta/index.html.
1. **Ejemplo** o importar **Paradas CSV** con nombre, latitud y longitud; primera fila base. Usar ubicaciones ficticias. **Matriz CSV** permite distancias dirigidas con diagonal 0 y mismo orden que paradas. Ejemplo base→A 8 km, A→base 10 km: recorrido retorno 18 km, sin retorno 8 km.
2. Establecer **Salida**, **Velocidad km/h**, **Min/visita** y retorno/final libre; pulsar **Planificar recorrido →**. Revisar orden, recorrido, tiempos, servicio sólo en destinos y cambio de día si corresponde. 
3. **Volver a línea recta** descarta matriz personalizada; la aproximación geodésica no es itinerario urbano. **Hoja CSV**, **Datos API** e **Imprimir** exportan; **Restaurar datos de ruta JSON** valida antes de sustituir y reproduce cálculo. No usa mapa de tráfico.

## 4. Viaje con restricciones desde Órbita

1. En [Órbita](orbita.md), exportar órdenes listas (datos sintéticos), en Ruta **Importar despacho de Órbita JSON**, revisar/conservar base y **Confirmar manifiesto**. El reemplazo invalida matriz previa: vuelve a cargar la matriz de cada paquete en el orden correcto. 
2. Manifiesto v1 dispatch-ready/orbita, 1–9 entregas mismas fecha 2000–2099; id, workOrderId, stopId, etiqueta Demo parada CODE, lat/lon, date, ventanas Medellín HH:mm, servicio 0–720 minutos dentro de ventana, units 1–1.000.000. Etiquetas únicas ignorando mayúsculas, IDs válidos. 
3. Configurar **Capacidad del vehículo (unidades)** (entero 1–9.000.000), hora de salida, velocidad y regreso opcional con hora límite. Probar las tres entregas de fixture V5 A=2 B=3 C=2, capacidad 5: siete supera capacidad y se rechaza sin itinerario parcial. 
4. Elegir dos paquetes manualmente en Órbita: A+B (5) y C (2), misma fecha 2027-01-08. Para A+B, usar matriz en orden base/A/B; para C, base/C:
 
```text
A+B: [[0,10,12],[15,0,8],[12,20,0]]
C: [[0,7],[9,0]]
```

Con velocidad 60 km/h, salidas 08:50 y 11:40 respectivamente, retorno a base, ventanas A 09:00–10:00 servicio 10 min, B 09:30–11:00 servicio 15, C 12:00–13:00 servicio 20, fixture espera A+B a 30 km (09:57 retorno), C a 16 km (12:29 retorno). Verificar entrega de 7 unidades exactamente una vez y que atención termina dentro de ventana; espera B 12 min, C 13 min. Estas distancias y tiempos son sintéticos, no tráfico ni KPI.

5. Sólo un plan factible permite **Hoja CSV** y **Datos API**. Si la ventana o capacidad falla, ajustar selección/datos con revisión humana; no quitar restricciones para simular éxito.

## 5. API y datos

GET `/api/v1/ruta` metadatos, POST JSON hasta 192 KiB. Ejemplo local de modo restringido:

```sh
curl -s http://127.0.0.1:3000/api/v1/ruta -H 'Content-Type: application/json' -d '{"stops":[{"name":"Demo base","lat":6.25,"lon":-75.6},{"id":"stop:q1","name":"Demo entrega","lat":6.2,"lon":-75.5,"windowStart":"08:00","windowEnd":"10:00","serviceMinutes":20,"units":3}],"matrixKm":[[0,8],[10,0]],"roundTrip":true,"schedule":{"departure":"08:00","speedKmh":30,"serviceMinutes":0},"constraints":{"date":"2026-12-31","vehicleCapacity":5,"returnDeadline":"11:00"}}'
```

Esperar feasible:true y optimalKm 18; respuesta con path, legs, itinerary, requiredUnits y vehicleCapacity. Cuando constraints válidas pero inviables, HTTP 200 feasible:false con reason capacity/windows, sin path parcial. Formato inválido 400, 413 tamaño, 415 MIME y 422 esquema; sin constraints se conserva contrato Held–Karp. Sin `schedule` no se incorpora itinerario al modo libre. Las distancias no negativas deben corresponder a cada ID en matriz; los registros son entradas de simulación, no ubicaciones de clientes reales.

Fuentes: [Held–Karp](../../frontend_projects/01-crm-ventas-ia/public/lab/ruta/engine.mjs), [DFS restringido](../../frontend_projects/01-crm-ventas-ia/public/lab/ruta/constrained.mjs), [manifiesto](../../frontend_projects/01-crm-ventas-ia/public/lab/ruta/dispatch.mjs), [HTTP](../../frontend_projects/01-crm-ventas-ia/lib/services/ruta.mjs).

## 6. Pruebas, solución de fallos, siguiente nivel

```sh
# Desde frontend_projects/01-crm-ventas-ia
node --test tests/backend-contract.test.mjs tests/backend-session.test.mjs tests/ruta-constrained.test.mjs tests/v5-vertical.test.mjs
```

Cubre matrices asimétricas, tiempos y medianoche, capacidad, ventana inclusiva, desempate, retorno, límites 9/12, JSON inválido y comparación con oráculo independiente por permutaciones. Al correr servidor, ejecutar smoke HTTP `DEMO_ORIGIN=http://127.0.0.1:3000 node --test tests/smoke.mjs`. Repetir el flujo manual y comprobar restauración en otro perfil. Si matriz inválida, conservar último escenario, volver a descargar plantilla después de importar nuevas paradas. Si manifiesto no es factible, revisar hora, servicio y capacidad, y dividir manualmente si autorizado. Una ruta no confirma despacho ni entrega. 

Próximos pasos: motor VRP multi-vehículo, matriz validada con proveedor autorizado y costos reales, políticas de privacidad de geodatos, disponibilidad/turnos, control de autorización, monitorización y validación con despachos reales. No extrapolar complejidad exponencial de la demo a flota grande.

**Capacidades demostradas:** programación dinámica, búsqueda exacta/pruning, validación con oráculo, contratos HTTP/versionados, modelado de restricciones y UX de escenarios inviables.
