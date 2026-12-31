# Campo → Guardia · vertical empresarial local

**[Guía independiente del piloto empresarial: incidencias e inventario V6](../docs/proyectos/piloto-empresarial.md).**

Piloto **sintético y local** separado de los laboratorios. No es un SaaS seguro para producción. Python 3.12+, SQLite WAL, biblioteca estándar, cero servicios externos. Docker no estaba disponible en el entorno de ejecución; PostgreSQL/RLS, OIDC real, TLS, revocación, backups programados y sincronización offline quedan pendientes. No introducir información real ni exponer el puerto hacia internet.

## Arrancar

Desde la raíz del repositorio:

```sh
cd enterprise_platform
python3 server.py seed --db pilot.sqlite
python3 server.py serve --db pilot.sqlite
```

El seed crea dos empresas sintéticas con dos sedes y cuatro actores por empresa. Imprime **tokens aleatorios locales solo una vez**; no copiar estos tokens en Git, URL, capturas ni archivos compartidos. Sólo almacena su SHA-256. Una base ya inicializada no se reinicializa; para volver a probar usa un archivo nuevo. El servidor escucha estrictamente en 127.0.0.1:8090 (puerto configurable), sin CORS abierto, no registra cuerpos ni credenciales. No usar el mecanismo de tokens como identidad de producción.

Abre http://127.0.0.1:8090/ si el frontend está integrado. Sin la carpeta web, la API sigue disponible. El servidor sólo sirve `index.html`, `styles.css`, `app.mjs`, `client.mjs`, `inventory.mjs` e `inventory.css` explícitamente; ningún archivo de base o configuración.

- `demo-a`, `demo-b`: actores `operator` (operario), `supervisor` (supervisor), `auditor` (auditor) en `dock-1`; `other-site` (supervisor) en `dock-2`.
- El token determina empresa, actor y rol. Las membresías de sede se verifican en el servidor. Nunca aceptar tenant del cuerpo.
- Operario/supervisor reportan; supervisor asigna a un operario/supervisor de la misma sede. El actor asignado declara corrección; supervisor diferente del corrector verifica. No se reasigna una vez declarada la corrección. Auditor lee la cola y bitácora.
- Hallazgo e incidencia comparten ID y agregado; creación atómica, no se duplica una incidencia en Guardia. No confundir con sistema de colas/eventos distribuido. La bitácora de eventos representa contratos mínimos de dominio; no hay worker/outbox ni entrega a sistemas externos.

## API JSON v1

Todos los endpoints salvo health requieren `Authorization: Bearer TOKEN`. Los comandos POST requieren `Content-Type: application/json` y UUID canónico en `Idempotency-Key` (una clave por comando lógico, conservarla ante reintentos). UUID de hallazgo aportado por Campo para poder reintentar. La clave se liga a actor, tenant, ruta y hash JSON canónico (detectedAt se normaliza UTC). Repetición idéntica retorna la respuesta original incluso si cambia la versión posterior; recargar cola para ver estado vigente. Clave reutilizada con contenido distinto: 409. Nuevo comando con ID existente: 409 salvo si está fuera del ámbito permitido (404). Toda actualización exige revisión actual del agregado. No se permite enviar foto, descripción libre o datos personales.

| Método y ruta | Entrada | Respuesta |
|---|---|---|
| GET /api/v1/health | ninguna | 200 {status} |
| GET /api/v1/me | ninguna | 200 {tenantId,actorId,role} |
| GET /api/v1/sites | ninguna | 200 {items:[siteId]} |
| GET /api/v1/members | ninguna | 200 {items:[actorId]} de sedes compartidas, asignables |
| GET /api/v1/incidents | limit,cursor,siteId,status,priority,category opcionales | 200 {items:[incident],truncated,nextCursor,totals}; paginación por cursor |
| POST /api/v1/findings | {id,siteId,category,priority,detectedAt} | 201 {incident} |
| POST /api/v1/incidents/{id}/assign | {version,assignee} | 200 {incident} |
| POST /api/v1/findings/{id}/correct | {version,result:"corrected"} | 200 {incident} |
| POST /api/v1/findings/{id}/verify | {version,result:"corrected"} | 200 {incident} |
| GET /api/v1/incidents/{id}/audit | supervisor/auditor | 200 {items:[event]} |

Categorías: quality, safety, logistics, other. Prioridades: low, medium, high, critical. detectedAt UTC ISO con Z (reloj de cliente no verificado; no se utiliza para autorización). Incident: id,siteId,category,priority,detectedAt,receivedAt (UTC independiente, inmutable y asignado por servidor),status(open/assigned/corrected/closed),assignee nullable,corrector nullable,correctedAt nullable (UTC servidor),version,verifiedAt nullable. Auditoría: schemaVersion,eventId,tenantId,aggregateId,aggregateVersion,eventType,occurredAt UTC de servidor,correlationId,actorId,details mínimos. Errores: {error:{code,message,currentVersion?},correlationId}; 401 token ausente/incorrecto, 403 rol/segregación, 404 inexistente/ajeno, 409 conflicto, 413 límite 8 KiB, 415 MIME, 422 esquema, 503 fallo de almacenamiento. No se muestran trazas internas al cliente. Las peticiones con cabeceras de seguridad/encuadre duplicadas o transferencia chunked se rechazan; cuerpo truncado 400, espera de cuerpo agotada 408 (timeout de inactividad de 10 s), error inesperado 500. El registro local de fallos contiene sólo correlación, código HTTP y código fijo, sin URLs, cabeceras, identidad, cuerpos ni mensajes de excepción. No sustituye monitoreo ni protección contra abuso de conexiones de producción.

## Cola paginada y filtros autorizados

`GET /api/v1/incidents?limit=50&status=active&priority=critical&siteId=dock-1`

- `limit`: entero 1–200, predeterminado 200 (clientes antiguos siguen leyendo items/truncated). `cursor`: usa nextCursor de la respuesta previa y conserva los mismos filtros; cambiar limit está permitido. Si nextCursor es null, no hay otra página.
- `status`: all (predeterminado), active (open/assigned/corrected), open, assigned, corrected, closed. `priority`: critical/high/medium/low. `category`: quality/safety/logistics/other. `siteId`: sede autorizada; si se omite, todas las sedes del actor. Nunca se acepta tenantId de cliente. Parámetros desconocidos, repetidos, vacíos o inválidos devuelven 400; sede ajena 404.
- Orden estable: activos antes de cerrados, prioridad critical/high/medium/low, estado open/assigned/corrected/closed, hora recibida por servidor descendente, ID ascendente. Un crítico activo antiguo no se oculta detrás de 200 incidencias leves nuevas.
- `totals`: {total,active,open,assigned,corrected,closed,criticalActive} de todo el conjunto autorizado bajo los filtros actuales, no únicamente de items. Para métricas globales del actor consulta sin filtros. `truncated` indica si hay otra página (igual que nextCursor no nulo).
- Cursor opaco firmado con HMAC-SHA256 y clave local aleatoria por proceso; contiene sólo posición y digest de ámbito (no cifra su contenido). Está ligado a tenant/actor/rol/filtros; un cursor manipulado, ajeno, de otro filtro o anterior a un reinicio recibe 400 invalid_queue_query. Reiniciar la consulta sin cursor. Permisos se revalidan en cada petición.
- El conteo y los registros de una respuesta leen la misma transacción SQLite. Keyset evita duplicados en un conjunto **estático** incluso con horas idénticas. Entre páginas, el conjunto puede cambiar: una incidencia que cambia estado/prioridad o entra/sale del filtro puede moverse antes o después del cursor y omitirse/reaparecer; actualizar desde la primera página tras los comandos y al detectar cambios. No es un snapshot persistente ni un informe de auditoría completo. No se han medido cargas de producción; consultas de totales escanean el ámbito filtrado. Exportación consistente masiva y monitorización siguen pendientes.

## Guion reproducible

1. Iniciar con token de demo-a/operator y consultar identidad/sede.
2. Reportar:

```json
{"id":"9d42e230-a914-4fab-b0f9-b0a9bd46c050","siteId":"dock-1","category":"quality","priority":"high","detectedAt":"2026-12-30T12:00:00Z"}
```

3. Guardar la clave del comando y repetir el POST: mismo 201 y una única incidencia. En cola de demo-b/operator el ID no aparece. La misma ID puede utilizarse en otra empresa y sus datos permanecen separados.
4. Cambiar al token de demo-a/supervisor. Asignar con nueva clave y cuerpo `{"version":1,"assignee":"operator"}`; status assigned y versión 2.
5. Repetir con nueva clave y versión 1: conflicto 409 con currentVersion=2. Con token de demo-a/operator, POST correct usando otra clave y `{"version":2,"result":"corrected"}`; status corrected, versión 3. No permite reasignar. Volver a token supervisor y POST verify con otra clave y `{"version":3,"result":"corrected"}`; status closed, versión 4.
6. Reiniciar el proceso conservando la BD y comprobar cola y cuatro eventos auditables usando supervisor/auditor.
7. El actor other-site no encuentra el ID, y el operario no puede asignar ni verificar.

## Verificación

```sh
python3 -m unittest -v test_pilot test_http_hardening test_queue test_inventory
```

Ejecuta un servidor HTTP real en loopback, base SQLite temporal en disco, dos empresas/sedes, 100 reintentos concurrentes de incidentes y 100 de propuesta más 100 de aprobación de inventario, recuperación tras reinicio, matriz de acceso y roles, verificación separada, conflictos de versiones e idempotencia, rechazo de JSON inválido, fallo de auditoría inyectado, fecha cliente futura vs recepción de servidor, migración a copia v4 desde v0/v1/v2/v3 y replays antiguos, carrera de corrección versus reasignación, y backup/restore vía CLI de WAL activo con protección contra sobrescritura. El cambio, auditoría y comando confirmado están dentro de una transacción; ante fallo se revierte todo. SQLite impide cambios/borrados directos de la auditoría mediante triggers; un administrador de archivos puede modificar el esquema, **no es una garantía de inmutabilidad**.

## Tiempo de servidor y migración

El esquema SQLite actual es **user_version=4**: mantiene el flujo de incidentes v3 (campos corrector/corrected_at y estado corrected) y añade inventario mediante `inventory.sql` en la misma transacción de inicialización. Una base anterior no arranca automáticamente; el servidor no modifica su esquema. Para migrar detener escrituras en la fuente, obtener una copia nueva consistente y trabajar sólo sobre ella:

```sh
python3 server.py migrate --db pilot-v3.sqlite --output pilot-v4.sqlite
python3 server.py serve --db pilot-v4.sqlite
```

El comando usa SQLite Connection.backup() con validación de integridad y claves foráneas; transforma sólo el destino nuevo dentro de una transacción, comprueba invariantes y conserva bitácora, tokens, versiones y respuestas idempotentes originales. Si falla, elimina la nueva copia y no modifica la fuente. Nunca sobreescribe destinos existentes. También admite versiones 0–2; en v0/1, si falta received_at, se obtiene sólo del evento original de reporte; si no hay evidencia suficiente, se rechaza la migración. Los casos cerrados en v0–2 conservan corrector/correctedAt nulos: aquellas versiones no registraban la declaración y no se inventa quién la hizo. En v3 se preservan los campos de corrección ya registrados. Los replays antiguos se devuelven exactamente, incluso si no tienen campos nuevos; leer cola para estado actual. Las altas nuevas usan hora de servidor para receivedAt, correctedAt y verifiedAt. detectedAt queda como hora declarada del cliente, no prueba de SLA. El orden de la cola utiliza receivedAt.

Política de incidentes introducida en v3 y conservada en v4: open → assigned (supervisor) → corrected (sólo actor asignado) → closed (supervisor distinto del corrector). assigned permite reasignar con revisión actual; una corrección declarada es inmutable y no se permite reasignar/retroceder. El cierre no puede verificarse a sí mismo aunque el corrector tenga rol supervisor; cualquier nuevo comando exige revisión actual. La asignación/corrección concurrente de la misma versión admite sólo un ganador. Los eventos de declaración `campo.hallazgo.corregido.v1` registran actor, UTC y resultado; la verificación añade corrector al evento. Una corrección declarada no equivale a evidencia fotográfica ni revisión de calidad real. No hay reapertura/rectificación; casos donde se reportó mal la corrección requieren procedimiento futuro. El flujo anterior v2 no es compatible con esta transición; utiliza la UI integrada actual.


## Inventario transaccional v4 · propuesta y aprobación separadas

El inventario tiene sus propias tablas y bitácora append-only (`inventory.sql`), sin alterar el flujo de incidentes v3. **Migrar desde v0–3 no genera stock**: la copia v4 contiene los datos y replays anteriores, con inventario vacío; no se inventan saldos ni movimientos. Utiliza una base nueva con seed explícito para el ejercicio completo. El seed sintético crea SKU-01/02/03 en cada empresa y sede, con revisión 1 y movimientos de apertura: demo-a/dock-1 cantidades 10/20/30, dock-2 suma 3 por SKU, demo-b suma 7. Cada movimiento conserva revisión antes/después, cantidad antes/después y actor. El stock es una proyección transaccional de los movimientos, no editable por endpoints libres.

Todos los endpoints requieren bearer local y membresía de sede. GET:

| Ruta | Parámetros | Respuesta |
|---|---|---|
| /api/v1/inventory/stock | siteId, sku opcional | {items:[{siteId,sku,quantity,revision}],truncated} |
| /api/v1/inventory/proposals | siteId, status all/pending/approved/rejected | {items:[proposal],truncated} |
| /api/v1/inventory/summary | siteId | {siteId,skuCount,unitsTotal,proposals:{pending,approved,rejected},movementCount} |
| /api/v1/inventory/proposals/{id}/audit | supervisor/auditor | {items:[auditEvent]} |
| /api/v1/inventory/movements | siteId, sku opcional; supervisor/auditor | {items:[movement],truncated} |

Los listados tienen máximo 200 filas y truncated explícito; el resumen calcula sobre todas las filas autorizadas, no sobre una página. No hay paginación de inventario ni administración de catálogo en este piloto. No acepta tenantId del cliente ni sede fuera de membresía.

POST con Idempotency-Key UUID:

- /api/v1/inventory/proposals (sólo operador): {id,siteId,sku,expectedStock,expectedRevision,counted,reason}. ID estable ASCII 1–128 (p. ej. closure:index), SKU ASCII 1–64, cantidades enteras 0..1.000.000.000, revisión esperada 1..2147483647, reason count-discrepancy/damage/entry-correction. El contado debe diferir del esperado. El stock y revisión esperados deben coincidir al proponer. Devuelve 201 {proposal}, estado pending/version 1, delta, proposedBy y createdAt del servidor. No cambia stock.
- /api/v1/inventory/proposals/{id}/approve (sólo supervisor distinto del proponente): {version}. Confirma sólo si propuesta pendiente, revisión actual y stock original siguen vigentes. Devuelve 200 {proposal,stock,movement}, estado approved/version 2. En una sola transacción actualiza stock/revisión, registra movimiento, evento y comando idempotente.
- /api/v1/inventory/proposals/{id}/reject (sólo supervisor distinto): {version,reason}, reason stale-count/invalid-count/insufficient-evidence. Devuelve 200 {proposal}, estado rejected/version 2. No cambia stock ni genera movimiento, aunque la revisión de stock esté obsoleta.
- Conflictos de stock devuelven 409 stock_conflict con currentStock/currentStockRevision cuando están disponibles; conflictos de propuesta devuelven 409 version_conflict o proposal_closed. Nunca reintentar con nueva clave y nuevas cifras sin recuento y aprobación. La clave de un comando confirmado retorna su respuesta original; actor/tenant/endpoint/hash validado antes del replay.

Proposal incluye id,siteId,sku,expectedStock,expectedRevision,counted,delta,reason,status,version,proposedBy,createdAt,reviewedBy,reviewedAt,rejectionReason (últimos null en pendiente). Movement incluye id,proposalId (null en apertura sintética),siteId,sku,before,after,delta,revisionBefore,revisionAfter,occurredAt,actorId. Eventos inventory.adjustment.proposed/approved/rejected.v1 contienen eventId,proposalId,actorId,eventType,version,occurredAt,correlationId,details. Triggers bloquean actualización/borrado de movimientos y auditoría, modificación de atributos propuestos o estados finalizados. Un administrador de archivos aún puede alterar SQLite: no vender como auditoría inmutable certificada.

Guion sintético: operador demo-a propone SKU-01 esperado 10/revisión 1, contado 12. Supervisor de otra sede/empresa no ve propuesta; auditor lee sin modificar; supervisor demo-a aprueba y saldo 12/revisión 2, movimiento +2, dos eventos. Dos propuestas sobre misma revisión pueden coexistir pendientes; al aprobar una la otra queda obsoleta, no se ajusta de nuevo; el supervisor puede rechazarla. Repetir 100 veces con la misma clave no duplica ajustes. No integrar con ERP o stock real, no publicar en Internet.

## Respaldo y restauración local

```sh
python3 server.py backup --db pilot.sqlite --output snap.sqlite
python3 server.py restore --db snap.sqlite --output restored.sqlite
python3 server.py serve --db restored.sqlite --port 8091
```

Ambos comandos copian usando SQLite Connection.backup(), no una copia informal del archivo activo. Incluyen el contenido confirmado en WAL, verifican integrity_check y foreign_key_check y reconocen el esquema de piloto. El destino se crea sólo si no existe, con permisos restringidos donde el SO admite 0600; nunca sobrescriben una base anterior. Si una validación falla, se elimina el nuevo destino. Un respaldo contiene los hashes de los tokens y todos los datos del piloto: mantenerlo local, no compartirlo ni añadirlo a Git. Restaurar en un nombre separado y verificar flujo/auditoría antes de apuntar el servicio; los cambios posteriores al snapshot no se recuperan. No hay cifrado de backup ni almacenamiento externo/separado, y no se han medido RPO/RTO.

## Próximo gate

1. Migrar esquema a PostgreSQL con RLS y pruebas de conexión concurrente por tenant, migraciones y copias/restauración verificadas.
2. Identidad real con OIDC, membresías revocables, MFA, TLS, límites por usuario, expiración de sesión y controles de seguridad adicionales. El servidor Python estándar y las capacidades bearer actuales son únicamente para simulación local.
3. Separar Campo/Guardia si existe necesidad de integración externa; outbox transaccional, inbox deduplicada, sync offline con cola persistente y conflictos explícitos, fotos privadas y política de retención. Actualmente no hay cola offline ni imágenes.
4. Medición de rendimiento de paginación y exportación completa, métricas/SLA con timestamps confiables, backup/restore, pruebas de carga, retención de claves idempotentes. No medir rendimiento sólo por test de 100 reintentos: no equivale a capacidad de carga real.
5. Probar experiencia con usuarios, ver requisitos de producción en docs/ARQUITECTURA_PRODUCCION.md y decisión de producto en docs/PRODUCTO.md cuando esas ramas se integren.

Sin datos de clientes, integraciones externas, hosting nuevo ni compras. No desplegar esta implementación en Vercel ni abrir túneles de acceso.
