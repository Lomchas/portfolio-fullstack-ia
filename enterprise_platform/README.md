# Campo → Guardia · vertical empresarial local

Piloto **sintético y local** separado de los laboratorios. No es un SaaS seguro para producción. Python 3.12+, SQLite WAL, biblioteca estándar, cero servicios externos. Docker no estaba disponible en el entorno de ejecución; PostgreSQL/RLS, OIDC real, TLS, revocación, backups programados y sincronización offline quedan pendientes. No introducir información real ni exponer el puerto hacia internet.

## Arrancar

Desde la raíz del repositorio:

```sh
cd enterprise_platform
python3 server.py seed --db pilot.sqlite
python3 server.py serve --db pilot.sqlite
```

El seed crea dos empresas sintéticas con dos sedes y cuatro actores por empresa. Imprime **tokens aleatorios locales solo una vez**; no copiar estos tokens en Git, URL, capturas ni archivos compartidos. Sólo almacena su SHA-256. Una base ya inicializada no se reinicializa; para volver a probar usa un archivo nuevo. El servidor escucha estrictamente en 127.0.0.1:8090 (puerto configurable), sin CORS abierto, no registra cuerpos ni credenciales. No usar el mecanismo de tokens como identidad de producción.

Abre http://127.0.0.1:8090/ si el frontend está integrado. Sin la carpeta web, la API sigue disponible. El servidor sólo sirve `index.html`, `styles.css`, `app.mjs` y `client.mjs` explícitamente; ningún archivo de base o configuración.

- `demo-a`, `demo-b`: actores `operator` (operario), `supervisor` (supervisor), `auditor` (auditor) en `dock-1`; `other-site` (supervisor) en `dock-2`.
- El token determina empresa, actor y rol. Las membresías de sede se verifican en el servidor. Nunca aceptar tenant del cuerpo.
- Operario/supervisor reportan; supervisor asigna a un operario/supervisor de la misma sede. Supervisor verifica resultado corregido si ya está asignado y no verifica su propia corrección. Auditor lee la cola y bitácora.
- Hallazgo e incidencia comparten ID y agregado; creación atómica, no se duplica una incidencia en Guardia. No confundir con sistema de colas/eventos distribuido. La bitácora de eventos representa contratos mínimos de dominio; no hay worker/outbox ni entrega a sistemas externos.

## API JSON v1

Todos los endpoints salvo health requieren `Authorization: Bearer TOKEN`. Los comandos POST requieren `Content-Type: application/json` y UUID canónico en `Idempotency-Key` (una clave por comando lógico, conservarla ante reintentos). UUID de hallazgo aportado por Campo para poder reintentar. La clave se liga a actor, tenant, ruta y hash JSON canónico (detectedAt se normaliza UTC). Repetición idéntica retorna la respuesta original incluso si cambia la versión posterior; recargar cola para ver estado vigente. Clave reutilizada con contenido distinto: 409. Nuevo comando con ID existente: 409 salvo si está fuera del ámbito permitido (404). Toda actualización exige revisión actual del agregado. No se permite enviar foto, descripción libre o datos personales.

| Método y ruta | Entrada | Respuesta |
|---|---|---|
| GET /api/v1/health | ninguna | 200 {status} |
| GET /api/v1/me | ninguna | 200 {tenantId,actorId,role} |
| GET /api/v1/sites | ninguna | 200 {items:[siteId]} |
| GET /api/v1/members | ninguna | 200 {items:[actorId]} de sedes compartidas, asignables |
| GET /api/v1/incidents | ninguna | 200 {items:[incident],truncated}; máximo 200 más recientes por receivedAt de servidor, no paginación todavía |
| POST /api/v1/findings | {id,siteId,category,priority,detectedAt} | 201 {incident} |
| POST /api/v1/incidents/{id}/assign | {version,assignee} | 200 {incident} |
| POST /api/v1/findings/{id}/verify | {version,result:"corrected"} | 200 {incident} |
| GET /api/v1/incidents/{id}/audit | supervisor/auditor | 200 {items:[event]} |

Categorías: quality, safety, logistics, other. Prioridades: low, medium, high, critical. detectedAt UTC ISO con Z (reloj de cliente no verificado; no se utiliza para autorización). Incident: id,siteId,category,priority,detectedAt,receivedAt (UTC independiente, inmutable y asignado por servidor),status(open/assigned/closed),assignee nullable,version,verifiedAt nullable. Auditoría: schemaVersion,eventId,tenantId,aggregateId,aggregateVersion,eventType,occurredAt UTC de servidor,correlationId,actorId,details mínimos. Errores: {error:{code,message,currentVersion?},correlationId}; 401 token ausente/incorrecto, 403 rol/segregación, 404 inexistente/ajeno, 409 conflicto, 413 límite 8 KiB, 415 MIME, 422 esquema, 503 fallo de almacenamiento. No se muestran trazas internas al cliente. Las peticiones con cabeceras de seguridad/encuadre duplicadas o transferencia chunked se rechazan; cuerpo truncado 400, espera de cuerpo agotada 408 (timeout de inactividad de 10 s), error inesperado 500. El registro local de fallos contiene sólo correlación, código HTTP y código fijo, sin URLs, cabeceras, identidad, cuerpos ni mensajes de excepción. No sustituye monitoreo ni protección contra abuso de conexiones de producción.

## Guion reproducible

1. Iniciar con token de demo-a/operator y consultar identidad/sede.
2. Reportar:

```json
{"id":"9d42e230-a914-4fab-b0f9-b0a9bd46c050","siteId":"dock-1","category":"quality","priority":"high","detectedAt":"2026-12-30T12:00:00Z"}
```

3. Guardar la clave del comando y repetir el POST: mismo 201 y una única incidencia. En cola de demo-b/operator el ID no aparece. La misma ID puede utilizarse en otra empresa y sus datos permanecen separados.
4. Cambiar al token de demo-a/supervisor. Asignar con nueva clave y cuerpo `{"version":1,"assignee":"operator"}`; status assigned y versión 2.
5. Repetir con nueva clave y versión 1: conflicto 409 con currentVersion=2. Verificar usando otra clave y `{"version":2,"result":"corrected"}`; status closed, versión 3.
6. Reiniciar el proceso conservando la BD y comprobar cola y tres eventos auditables usando supervisor/auditor.
7. El actor other-site no encuentra el ID, y el operario no puede asignar ni verificar.

## Verificación

```sh
python3 -m unittest -v test_pilot test_http_hardening
```

Ejecuta un servidor HTTP real en loopback, base SQLite temporal en disco, dos empresas/sedes, 100 reintentos concurrentes, recuperación tras reinicio, matriz de acceso y roles, verificación separada, conflictos de versiones e idempotencia, rechazo de JSON inválido, fallo de auditoría inyectado, fecha cliente futura vs recepción de servidor, migración desde v0, y backup/restore vía CLI de WAL activo con protección contra sobrescritura. El cambio, auditoría y comando confirmado están dentro de una transacción; ante fallo se revierte todo. SQLite impide cambios/borrados directos de la auditoría mediante triggers; un administrador de archivos puede modificar el esquema, **no es una garantía de inmutabilidad**.

## Tiempo de servidor y migración

El esquema SQLite pasa de original sin versión (user_version=0) a versión 2. Antes de abrir una base antigua se recomienda crear un respaldo por CLI. La migración transaccional añade received_at, rellena sólo a partir del evento de auditoría original reportado (hora de servidor) y se detiene/revierte si falta ese evento; no usa ni reescribe detectedAt. En nuevas altas, receivedAt es generado por el servidor, inmutable. El orden de lectura usa receivedAt para que un reloj cliente adelantado no desplace indefinidamente casos nuevos. No se utiliza como prueba de hora real del hallazgo o SLA. Respuestas idempotentes almacenadas antes de v2 se preservan exactamente; en ese caso receivedAt puede no estar presente en el replay, pero sí en una lectura actualizada.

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
4. Paginación, métricas/SLA con timestamps confiables, backup/restore, pruebas de carga, retención de claves idempotentes. No medir rendimiento sólo por test de 100 reintentos: no equivale a capacidad de carga real.
5. Probar experiencia con usuarios, ver requisitos de producción en docs/ARQUITECTURA_PRODUCCION.md y decisión de producto en docs/PRODUCTO.md cuando esas ramas se integren.

Sin datos de clientes, integraciones externas, hosting nuevo ni compras. No desplegar esta implementación en Vercel ni abrir túneles de acceso.
