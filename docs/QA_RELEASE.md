# QA y aprobación de lanzamiento — Portfolio de operaciones

**Versión:** plan de aceptación 2026-12-30. **Estado:** candidato de desarrollo; no certificado empresarial.
**Alcance:** nueve entradas reales (ocho laboratorios y CRM raíz), APIs Reconix/Ruta, CLI Guardia/Abasto, PWA Campo/Conteo. Fuentes: [README](../README.md), [casos](CASOS.md), [automatización](../automation_ai_projects/README.md). Los ejemplos son ficticios. Este documento no amplía el alcance a integraciones bancarias, órdenes reales, cuentas multiempresa ni apps nativas.

## Datos y protocolo

- Ejecutar contra el SHA integrado exacto, primero en localhost, perfil de navegador aislado, sin credenciales ni clientes reales. Revisar que el catálogo del portafolio apunta a las rutas reales.
- Para cada caso registrar: ID, SHA, fecha UTC, navegador/OS, comando o pasos, datos (fixture sintético), esperado/observado, duración, PASS/FAIL/BLOCKED/NE y evidencia local (captura, salida o log sanitizado). NE = no ejecutado. Un fallo reproducible lleva severidad, causa, paso y responsable.
- Conservar CSV/JSON y salidas en carpeta de evidencias local ignorada por Git; no subir información personal ni fotos reales. Usar correo sintético bajo example.invalid, nombres ficticios y JPEG sintético.
- Todo «NE» bloquea un gate obligatorio; ninguna captura sustituye un cálculo o una validación.

## Matriz funcional y de regresión

Todos los casos siguientes están **NE para el SHA integrado**. P0 impide release si falla. P1 requiere solución o excepción documentada; P2 cosmético aceptable.

| ID / prioridad | Precondición y datos | Acción y resultado esperado |
|---|---|---|
| NOR-01 P0 | Perfil nuevo, ejemplo inicial | Capacidad 65 de 123 faltantes, margen $303.900 COP en ejemplo base; limitar capacidad y comprobar que no se supera, no hay traslados de margen neto negativo ni más que excedente. Si cambia fixture, actualizar valor esperado y citarlo. |
| NOR-02 P0 | Tres sedes A/B/C, SKU-X, excedente A=15, demanda no cubierta B=12, capacidad=10; costo positivo y margen superior | Confirmar plan una vez: origen −10, destino +10, existencia total conservada; recargar y comprobar historial y CSV. Doble clic no duplica movimiento. |
| NOR-03 P1 | CSV 500 filas válidas; probar 501, SKU repetido, exponente no finito, columnas faltantes y costos asimétricos | Rechazar inválidos sin destruir lote previo; exportar e importar plantilla; confirmar reinicio de historial al sustituir inventario. |
| ORB-01 P0 | Ejemplo de mobiliario/red, Mario doble asignado | Cambiar responsable de red; dos conflictos bajan a cero. Al recargar, el calendario y cronograma deben reflejar el contrato de persistencia documentado. |
| ORB-02 P0 | A=2 días, B=3 depende de A, C=1 depende de A, D=1 depende de B y C | Camino A–B–D = 6 días, margen de C=2 días; ampliar B en 1 recalcula fin +1 día laboral; activar/desactivar fines de semana según fechas; no asumir feriados. |
| ORB-03 P0 | A depende de B y B de A, ID inválido, archivo corrupto, 81 tareas | Rechazar ciclo y referencias inexistentes, conservar plan anterior. Exportar JSON válido, reimportar y comparar dependencias, plazos y responsables. CSV debe poder abrirse sin fórmulas no solicitadas. |
| REC-01 P0 | Ejemplo original 5 bancos; B02=$450.000 con L02/L03 | Tres cruces automáticos, B02 ambiguo; elegir L02 con motivo “Comprobante 247”, quedan cuatro confirmados, L03 y B04 pendientes; deshacer restituye disponibilidad. |
| REC-02 P0 | Banco B1/B2 mismo importe y referencia; libro L1 único elegible; fechas válidas y ±1 día | Nunca confirmar ambos al mismo asiento; tolerancia 0/1/7 respeta fecha; importes con signo opuesto o diferentes no coinciden; IDs duplicados/tolerancia 8 inválidos. Probar decisiones contradictorias y no elegibles. |
| REC-03 P0 | JSON válido con bank, ledger, days, decisions; CSV equivalente | POST /api/v1/reconix devuelve resultado equivalente al motor web y exportación, sin contabilizar; cuerpo malformado, tipo incorrecto o >1.000 filas por lado retorna error controlado, no 500 ni fuga de datos. GET sin método previsto se controla. |
| RUT-01 P0 | Base y A, matriz [[0,8],[10,0]] | Circuito 18 km y ruta [0,1,0]; abierto 8 km. Con 3–6 destinos comparar con enumeración de permutaciones; cada destino exactamente una vez. POST /api/v1/ruta coincide con motor. |
| RUT-02 P0 | Matriz faltante, diagonal no cero, dimensiones erróneas, negativos, NaN, coordenadas fuera de rango, 13 destinos | Rechazar datos inválidos con 4xx; probar caso límite 12 destinos; exportar hoja con distancia, orden y estimación de hora coherentes. Sin matriz, indicar línea recta y sin tráfico. |
| GUA-01 P0 | Muestra cinco abiertos, dos vencidos, uno preventivo | Configurar plazos; comprobar clasificación de casos exactamente en umbral y tras él; filtrar Calidad, asignar responsable, exportar turno. Revisar que cerrados no se incluyen. |
| GUA-02 P0 | CSV ticket T01 idéntico dos veces y luego con prioridad contradictoria | Idéntico se deduplica, conflicto rechaza todo lote, salida previa intacta; CLI con fixture válido devuelve JSON y CSV acordes a reglas por defecto documentadas. Ningún mensaje externo. |
| GUA-03 P1 | 2.000 filas sintéticas, 2.001, >500 KB, CSV BOM/CRLF, contenido con fórmula | Límite y formato acordes al contrato actualizado; clasificación determinista; fallos no desplazan archivo previo. CSV conserva campos como texto no ejecutable. |
| ABA-01 P0 | Muestra $1.347.000 / presupuesto $1.200.000 | Exportar se bloquea por exceso $147.000; priorizar cobertura y comprobar total ≤ presupuesto, paquetes enteros y referencias pendientes visibles. |
| ABA-02 P0 | SKU A, ventas 1..7, stock=3, tránsito=2, plazo=2, reserva=1, empaque=5; precio=$100 | Media=5 unidades/día, objetivo=15, faltan 10, sugerencia dos paquetes de cinco; presupuesto $999 impide dos paquetes; costo y cobertura coherentes. Precio faltante/negativo y SKU duplicado controlados. |
| ABA-03 P1 | Dos proveedores, mismo stock/lotes de casos; CLI válida y luego entrada inválida | Una propuesta por proveedor sin mezcla, CLI cálculo antes del presupuesto según contrato, errores no reemplazan salida. Ninguna orden ni mensaje enviado. |
| CAM-01 P0 | PWA online, lote CAFE-037, muelle A, receptor ficticio, cinco puntos, Sellado=Hallazgo, prioridad alta | Registrar tres bolsas abiertas, responsable y foto sintética opcional; guardar. Intentar cierre sin verificador o resultado: impedido. Registrar verificación correcta: caso corregido sale de pendientes. |
| CAM-02 P0 | Pendiente anterior, Guardía vacía | Descargar CSV para Guardia antes de corregir: solo ID y clasificación/campos operativos previstos; sin fotos, nombre ni descripción. Importarlo, localizar el mismo ID, deduplicar; no atribuir sincronización bidireccional. |
| CAM-03 P0 | Rama móvil integrada; inspecciones con imagen JPEG sintética | Exportar respaldo JSON y restaurar en perfil limpio; casos, foto, estado y fecha coinciden. Alterar schema/version/app/ID/checklist o foto inválida; no perder datos. Cancelar reemplazo, comprobar intacto. |
| CAM-04 P0 | PWA instalada/recursos cacheados, red desactivada | Recargar tanto URL con index.html como carpeta; crear, editar y cerrar hallazgo offline, reiniciar navegador, comprobar persistencia y exportación. Activar conexión y actualizar service worker sin perder IndexedDB; doble clic no repite registro. |
| CNT-01 P0 | Catálogo de muestra, cantidades 77001=15, 77002=12, 77003=24 | Modo ciego no expone esperado; revisar diferencia −1 del primero; recontar 16: diferencia 0; cierre exige responsable y motivo si persisten diferencias. Historial registra ajuste y cierre. |
| CNT-02 P0 | SKU X esperado 10; código desconocido, cantidad negativa, fraccionaria, vacía, fuera de límite; catálogo repetido >500 | Rechazar inválidos sin modificar eventos/stock; catálogo inmutable tras primer evento según flujo; cierre no se duplica ni permite mutaciones posteriores no autorizadas. |
| CNT-03 P0 | Rama móvil integrada, catálogo + adiciones + recuento + cierre | Respaldo JSON restaura eventos y totales; rechazar delta alterado, cierre incoherente, event ID repetido, app incorrecta o orden temporal inválido; no borrar si falla. |
| CNT-04 P0 | PWA disponible sin red, permiso cámara denegado o BarcodeDetector no compatible | Entrada manual/teclado continúa; recargar, persistir conteo y cierre offline; exportación histórica usable; actualizar SW, comprobar IndexedDB. No prometer lectura en equipos que no soporten API. |
| CRM-01 P0 | CRM raíz perfil nuevo, lead ficticio Empresa Alfa/contacto QA, $100.000 COP | Crear, editar y mover lead entre etapas; contador y valor de columna exactos; buscar empresa/tag y recargar. Un arrastre no abre el modal accidentalmente. |
| CRM-02 P0 | Dos usuarios de muestra, lead A de vendedor A, lead B de vendedor B | Cambiar rol vendedor: filtra propios leads; administrador ve conjunto según contrato. Confirmar que esto es filtro local, no autenticación ni aislamiento de seguridad real. |
| CRM-03 P1 | Lead sin actividad y lead con actividad/fecha; actividad de llamada/correo | Calcular score y siguiente acción de forma coherente y reproducible; asistencia es heurística local explícita, sin IA externa ni envío automático. Probar edición, cierre, exportaciones y navegación de pantallas disponibles. |
| PIL-01 P0 | Piloto local v3, empresa/sede sintéticas, operator y supervisor | Reporte open v1; asignación assigned v2; verify prematuro: rechazo; actor asignado declara corrected v3; otro supervisor verifica closed v4. Cuatro eventos con actores/revisiones; declaración no equivale a verificación física. |
| PIL-02 P0 | Asignación a otro actor, corrector supervisor, auditor, otro tenant y otra sede | Sólo actor asignado declara; corrector no verifica su propia corrección; no reasignar corrected; auditor consulta bitácora sin escribir; recursos ajenos no visibles. Comprobar rol en HTTP además de UI. |
| PIL-03 P0 | POST correct con versión y UUID; respuesta simulada perdida; dos solicitudes misma revisión | Retry idéntico conserva respuesta y única declaración; cambio de cuerpo o revisión obsoleta 409; carrera asignar/corregir un ganador; no hay mutación de revisión obsoleta ni tras logout del cliente. |
| PIL-04 P0 | Base v0/v1/v2 sintética, cierres previos y replays originales; backup en archivo nuevo | v3 no arranca base antigua; `migrate --db pilot-v2.sqlite --output pilot-v3.sqlite` con escrituras detenidas conserva fuente e históricos; no inventa corrector, no sobrescribe destino, conserva replays antiguos; v0/v1 sin evento original se rechaza. Verificar integridad/restauración. |
| PIL-05 P0 | UI nueva, estados open/assigned/corrected/closed, dos actores | Contador/filtro corregidos y corrector/fecha visibles; sólo autorizado ve acciones; auditor lee; pérdida de red y refresh fallido bloquean nuevo comando, retry exacto, cierre sesión borra estado; bitácora se vacía al salir. Validación navegador físico sigue pendiente. |
| PIL-06 P0 | Cola sintética >200 casos, crítico antiguo, sedes/tenants separados y filtros | UI página de 50, orden activos/prioridad/estado/receivedAt/ID; un crítico activo antiguo visible antes de leves nuevos. Totales de ámbito autorizado filtrado, no de página; cursor válido atraviesa conjunto estático sin duplicados. Cursor ajeno, alterado, cambiado de filtro o previo a reinicio se rechaza y se recupera primera página. Mutaciones/concurrencia pueden desplazar registros entre consultas; no afirmar snapshot global. Si falla refresh, KPI desconocidos y mutaciones bloqueadas. |
| X-01 P0 | Build servido en :3000 | Todas las ocho rutas /lab/<slug>/index.html y CRM raíz HTTP 200; scripts MIME correcto, manifest/iconos/SW PWA disponibles, APIs POST correctas, enlaces desde portafolio apuntan a sus demos. No 404 consola ni errores de hidratación. |

**Nota sobre Abasto:** el promedio ponderado de 1..7 con pesos 1..7 exacto es 140/28=5. La reserva/plazo de arriba evita ambigüedad de redondeo. Si las ramas cambian ejemplos o formato, actualizar expectativas contra los contratos y fixtures aprobados, nunca contra resultados erróneos observados.

## Validación transversal

| ID | Gate / caso | Resultado y evidencia exigidos |
|---|---|---|
| SEC-01 P0 | XSS DOM y persistente: nombre de producto, lead, ticket, lote, razón con `<img src=x onerror=alert(1)>` | Se muestra literalmente; ningún handler ejecutado. Probar importaciones CSV/JSON, búsqueda, formularios y exportaciones. No enviar payload fuera de localhost. |
| SEC-02 P0 | Inyección CSV: campos que comienzan =, +, -, @, tabulador, retornos de carro | Escapado/neutralización adecuado para texto; conservar números legítimos negativos. Verificar bytes y abrir en entorno aislado con ejecución externa deshabilitada. |
| SEC-03 P0 | APIs cuerpo excesivo, JSON malformado, rango inválido, método equivocado | Respuesta 4xx controlada, nunca stack trace ni información de otros usuarios. Límite antes de trabajo costoso; registrar latencia. |
| PRIV-01 P0 | DevTools Network desde creación hasta exportación | Ningún dato operativo sale del navegador excepto llamada explícita de prueba a API local; ninguna clave en bundle, log o repo. Inspeccionar exports de Campo/Guardia; fotos solo en respaldo local específico. Revisar permisos cámara y almacenamiento. |
| OFF-01 P0 | Dos PWA, dos tabs, reinicio, desconexión antes/después de guardar | No reclamar sincronización central; comprobar integridad sin red, estado de guardado real, concurrencia, cuota simulada, cancelación y rollback de importación. Si hay conflicto entre pestañas, impedir pérdida o documentar explícitamente limitación y bloquear uso empresarial multiusuario. |
| A11Y-01 P1 | 360×800, 768×1024, 1440×900; navegación teclado y zoom 200% | Controles visibles, foco accesible, sin texto cortado, etiquetas y errores descriptivos; flujo principal realizable sin ratón o cámara. Contraste y lector de pantalla de tareas críticas. |
| PERF-01 P1 | Node 24, mismo equipo/OS registrar versión; tres repeticiones por tamaño y una fría | Medir tiempo y memoria con datos máximos: Norte 500, Órbita 80, Reconix 1.000+1.000, Ruta 12, Guardia/Abasto 2.000, Conteo 500, Campo respaldo hasta límites documentados, CRM 500 leads. Objetivos propuestos: interfaz interactiva local ≤2s en carga caliente y operación típica ≤1s; API p95 ≤2s para fixture típico; Ruta máximo ≤5s. No son métricas medidas ni SLA; registrar mediana, p95 con ≥20 ejecuciones para API, pico RSS y hardware. |
| PERF-02 P0 | 20 POST válidos e inválidos concurrentes a cada API en local con límites conocidos | Sin 5xx para datos válidos en rango, sin cruce de resultados, errores controlados y proceso recuperable. Probar carga máxima de forma moderada sin terceros. |
| DEP-01 P0 | Lockfiles revisados y auditoría dependencias; diff contra base | No credenciales, malware ni vulnerabilidad crítica explotable sin mitigación. Documentar toda excepción. Si auditoría de red no está disponible, marcar BLOCKED, no afirmar seguridad certificada. |

## CI local reproducible (sin suscripción ni créditos)

Desde raíz del checkout integrado, Node 24 y npm versión anotada. Instalar solo lockfiles existentes, nunca comandos de instrucciones desconocidas. No usar API de IA ni infraestructura de pago.

```sh
git rev-parse HEAD
git status --short
node --version
npm --version
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run lint
npm run typecheck
node --test tests/*.test.mjs
npm run build
npm start
```

En segunda terminal con servidor listo y desde el mismo directorio:

```sh
DEMO_ORIGIN=http://localhost:3000 node --test tests/smoke.mjs
curl -fsS http://localhost:3000/ >/dev/null
```

Separar el paquete Vue de Norte:

```sh
cd frontend_projects/02-norte
npm ci
npm test
npm run build
npm run demo
```

Comprobar que artefacto demo de Norte corresponde con el public/lab/norte integrado (según su guía de generación), no publicar un artefacto anterior a la fuente. Auditar lockfiles con `npm audit --omit=dev` donde el registro esté disponible. Ejecutar CLI contra archivo temporal sintético siguiendo [guía](../automation_ai_projects/README.md), comparar exit code, stdout y hash de salida antes/después de entrada inválida. No usar producción para auditar carga. Registrar y detener al primer exit code no cero en automatización.

Para navegador: usar Chromium local/DevTools y, para iPhone, Safari físico con «Añadir a pantalla de inicio». Navegar al servidor local HTTPS si se requiere SW/cámara en otro dispositivo; localhost admite contexto seguro de prueba. Automatizar con Playwright local solo si está instalado y sus navegadores disponibles; ejecutar los flujos anteriores con perfil limpio. Si no existe acceso a Safari/iPhone, marcar esa plataforma NE, no sustituirlo por emulación. Sin servicio de pago.

Desde raíz, piloto local separado (sólo fixtures sintéticos):

```sh
(cd enterprise_platform && python3 -m unittest discover -v)
node --test enterprise_platform/web/*.test.mjs
```

Levantar en loopback según [guion del piloto](../enterprise_platform/README.md), ejecutar report→assign→correct→verify, comprobar rol, historial y recuperación con base nueva. No mostrar tokens en evidencias ni exponer el puerto.

## Gates de aprobación y estrategia de escalabilidad

| Gate | Responsable | Evidencia / criterio |
|---|---|---|
| G0 Integración | Integrador | SHA único, checkout limpio, diffs y conflictos resueltos; cambios acotados, fixtures ficticios. |
| G1 Unit y estático | Ingeniería | lint/typecheck, suites Node y Vue, y pruebas nuevas de cada rama; 100% de casos unitarios obligatorios en verde. |
| G2 Build | Ingeniería | Build Next y Vue, artefacto estático y lockfile reproducibles. |
| G3 Contrato/API/CLI | QA | HTTP smoke + casos API/CLI de negocio, errores, límites y aislamiento; incluir PIL-01–04 y PIL-06. |
| G4 E2E | QA | 9 entradas y piloto separado, P0 en navegador PASS, pruebas offline y recuperación; capturas y logs con SHA. |
| G5 Seguridad y rendimiento | QA | SEC/PRIV/DEP PASS, mediciones PERF, accesibilidad y P1 resueltos o aceptados explícitamente. |
| G6 Aceptación humana | Daniel | Ejecutar guion de 30–45 minutos: Norte traslados, Órbita conflicto/ruta crítica, Reconix ambigüedad/deshacer, Ruta 18 km, Campo hallazgo y exportación, Guardia importación del ID, Conteo recuento/cierre offline, Abasto presupuesto, CRM lead/movimiento/búsqueda, piloto Campo→Guardia con cuatro transiciones y auditoría. Daniel verifica comprensión, resultado y límites y firma SHA; no publicar antes de gates. |
| G7 Verificación publicación | Integrador + Daniel | Tras despliegue autorizado, repetir smoke en DEMO_ORIGIN del destino, revisar rutas reales y un recorrido sintético sin activar integraciones de negocio; registrar versión previa recuperable. |

Plan de escalamiento empresarial posterior, no capacidad certificada: separar UI/motor/API/persistencia por contrato; medir carga antes de adoptar servicios; medir paginación y totales del candidato, límites, idempotencia, transacciones, almacenamiento y backup; autenticación real y permisos por organización/sede, auditoría inmutable, cifrado/retención y observabilidad, pruebas de aislamiento e incidentes. Fijar umbrales con datos de piloto, arquitectura y costos aprobados. Las PWA usan almacenamiento de dispositivo; no son sincronización central. Las heurísticas no son IA conectada; recomendaciones nunca implican pagos, órdenes o acciones automáticas.

## Fallos críticos y reversión

- Bloquear release por pérdida/corrupción de datos, duplicación monetaria o de movimientos, cierre sin revisión, presupuesto sobrepasado, XSS/secretos/privacidad, cruce de organizaciones, API indisponible, fallos del motor, campos esenciales inutilizables o SW que impide trabajar offline tras preparación.
- Mantener SHA anterior y candidato identificados. Conservar backups JSON y exports antes de transición; verificar restauración sobre copia aislada. No borrar IndexedDB como reparación automática. Si formato cambia, probar migración/reversión compatible o dejar versión anterior de respaldo.
- Ante incidente: detener promoción, anotar SHA/escenario y retirar candidato del entorno de pruebas. En despliegue autorizado, volver al artefacto anterior comprobado; no resetear ni forzar main, preferir revert de commits mediante revisión. El caché PWA requiere comprobar que SW anterior se activa al cerrar clientes y recupera versión consistente. Confirmar que datos existentes se conservan; si no hay reversión segura, mantener sistema en mantenimiento y recuperar desde copia validada con autorización.
- Repetir gate causante y smoke completo al corregir; no cambiar caso esperado para ocultar defecto.

## Evidencia real conocida (histórica y Sprint 3)

| Evidencia | SHA/rama | Resultado real / límite |
|---|---|---|
| Pruebas unitarias del módulo de respaldo móvil | `dot/portfolio-mobile-20261230`, HEAD `d7b87c9fbe1b5471b19cacdf29440b7b5152b3d0` | 8 PASS ejecutadas mediante Node con código fuente y test equivalentes en memoria (entorno del agente sin escritura); seis módulos JS/SW pasaron comprobación sintáctica. No se verificó el checkout integrado, IndexedDB real ni navegador. |
| Rutas/casos y scripts | base `26c708a47b635708275804e495c5a0cf51d4bbd1` | Inspección de README, CASOS, package.json, app/page.tsx y smoke.mjs. Existencia de pruebas ≠ pruebas aprobadas. |
| Otras ramas, integración, build, API, E2E, auditoría dependencias, carga, despliegue y aceptación humana (registro previo) | pendiente de SHA exacto | NE al elaborar plan inicial; no extrapolar resultados de otro SHA. |
| Vertical separada Sprint 3 integrada | `5a881aeaa8bb046a3684ad25da9b7a0a0069b525` | Integrador verificó 16 pruebas Python de la vertical + 12 pruebas Node de UI/cliente y ensayo JavaScript contra HTTP real del piloto. Abarcan separación de funciones, roles, migración/recuperación y retry según suites; el DOM mínimo no es navegador físico. No acredita prueba visual, carga, aprobación de cliente ni despliegue. Consultar [casos del piloto](../enterprise_platform/README.md) y la evidencia de validación local para detalles; no trasladar el resultado a otros SHA. |
| Cola paginada Sprint 4 (PR 11 y 12) | Ramas de backend/UI antes de gate conjunto | Agentes reportaron 19 pruebas backend y 15 web en sus ramas. Pendiente que integrador verifique SHA conjunto; no se añade a la evidencia aprobada ni se declara despliegue. |

Plantilla de registro:

```text
ID:
SHA / versión:
Ejecutor, fecha UTC, navegador/OS:
Precondición y fixture:
Pasos/comando:
Esperado:
Observado y tiempo:
PASS / FAIL / BLOCKED / NE:
Evidencia (ruta local o log sanitizado):
Severidad y seguimiento:
```
## Evidencia de aceptación V7 — 31 de diciembre de 2026

Esta sección registra resultados posteriores al plan histórico de arriba, sin convertir casos no ejecutados en aprobados. Candidato probado: commit local `30376e5648f22befb278393d883f1e9914d057e7`, equivalente al remoto `59582c0de9f1e96fa30edae96a709e0949f6d5ec`, árbol `a045fb1bac295524a1b4d227ed33b3589d8b3024`. El registro de evidencia no modifica el código, los artefactos HTML ni sus fuentes.

- Gate local: 17/17 etapas y 204 pruebas aprobadas; cuatro auditorías npm sin avisos reportados. Doce páginas de documentación (índice y once guías), 36 renderizados en Chromium (1366, 390 y 320 px), 33 enlaces a secciones y seis navegaciones de índice; sin desbordamiento horizontal, errores JS ni solicitudes externas.
- La aceptación adicional del 31/12 ejecutó tres recorridos completos mediante interfaces reales en Chromium local, con contextos nuevos y archivos sintéticos generados por los propios módulos. Se repitieron los tres a 390 px.

| Recorrido | Resultado observado | Controles de integridad |
|---|---|---|
| Campo → Guardia; Conteo → Norte → Abasto | Una incidencia, stock 30→27 sólo al confirmar, faltante 3. Presupuesto COP 200, empaque 2: propuesta de 2 unidades, brecha 1. | Reimportaciones y conflictos rechazados, actualización de antigüedad explícita, recuperación exacta de sesión. No se realizó compra. |
| CRM → Reconix/Caja | Cuatro obligaciones ficticias por COP 1.190.000; 119.000 de cruce automático y 238.000 de revisión humana, total revisado 357.000 y pendiente 833.000. | Cancelar vista previa conserva datos, candidato ocupado bloqueado, parcial continúa en revisión, conflicto no modifica el lote y restauración válida. No acredita pago. |
| CRM → Órbita → Ruta | Tres órdenes, siete bultos y nueve tareas. Se resolvió conflicto; división manual 5+2, recorridos 30 km y 16 km, retornos 09:57 y 12:29. | Capacidad y ventanas respetadas; duplicado no muta y respaldo JSON recuperado en otro contexto. No se despachó mercancía real. |

Campo y Conteo iniciaron con service worker activo y red desactivada emulada, en escritorio y a 390 px. Respaldo validado (una inspección y tres registros de Conteo), ID duplicado rechazado y restauración preservada. Para el piloto empresarial **local** se comprobó HTTP con SQLite temporal: propuesta pendiente recuperada desde respaldo, tres replays idénticos, aprobación por supervisor diferente de operador, stock 30→27, reinicio y replays conservados, consultas cruzadas entre tenant/sede rechazadas y auditoría mantenida. QA independiente reejecutó 11/11 pruebas de contratos y flujos.

Evidencia de origen: [QA de documentación en PR #21](https://github.com/Lomchas/portfolio-fullstack-ia/pull/21#issuecomment-8241755414), [acta del consejo de producto](https://github.com/Lomchas/portfolio-fullstack-ia/issues/18#issuecomment-8257813198) y [registro de release](https://github.com/Lomchas/portfolio-fullstack-ia/issues/20#issuecomment-8257816478).

Límites: datos ficticios, sin iPhone real, sin instalación PWA física, sin certificación de seguridad o SLA, sin aceptación de cliente ni producción V7 verificada aún. La accesibilidad mediante teclado/lector de pantalla y el smoke público del candidato siguen pendientes de evidencia específica. Mantener la versión anterior estable hasta verificar el preview y el destino de producción.
