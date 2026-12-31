# Piloto empresarial · incidencias e inventario transaccional

**Guía independiente · V6, esquema SQLite v4 · exclusivamente local.** [Manual API](../../enterprise_platform/README.md) · [Interfaz local](../../enterprise_platform/web/README.md). No desplegar en Internet ni introducir datos de clientes.

## 1. Problema y alcance

El valor para una empresa de operaciones es registrar hallazgos, asignar responsabilidad, evidenciar corrección y verificarla por otra persona. En inventario, un recuento discrepante no cambia existencias hasta aprobación independiente, evitando sobrescribir un saldo obsoleto. Este piloto demuestra transacciones, aislamiento lógico y revisión segregada con datos de dos empresas ficticias. No es el CRM ni las PWA conectadas a un servidor real; no consume archivos de Campo/Conteo automáticamente. No es un ERP, no almacena fotos ni fuerza órdenes; no promete seguridad/escala certificada. Un piloto real mediría horas de resolución, diferencias verificadas y errores de ajuste versus una línea base.

## 2. Instalación y trabajo seguro

Requiere Python 3.12+ (biblioteca estándar) y Node 24 para pruebas de cliente. Desde raíz:

```sh
cd enterprise_platform
python3 server.py seed --db pilot-v4.sqlite
python3 server.py serve --db pilot-v4.sqlite
```

Seed imprime tokens aleatorios **una sola vez**: no subirlos a Git, URL, capturas ni compartirlos. Guardar localmente y usar un archivo nuevo si la base existe. Servidor en loopback 127.0.0.1:8090. Abrir http://127.0.0.1:8090/ y pegar token correspondiente en la interfaz. Roles de ejemplo: demo-a y demo-b, dock-1/dock-2, operator, supervisor, auditor, other-site (supervisor de otra sede). Los tokens residen en memoria del navegador, sólo hashes SHA-256 en SQLite. Cambiar identidad requiere logout/relogin.

## 3. Recorrido A · incidencia

1. Como demo-a/operator en dock-1, registrar hallazgo con categoría Calidad y prioridad Alta (contrato API quality/high). La entrada de fecha/hora usa hora local del navegador: por ejemplo, en Colombia 2026-12-30 a las 07:00 corresponde a 2026-12-30T12:00:00Z. Debe aparecer una única incidencia open/version 1. La hora de detección la declara cliente; receivedAt es hora independiente de servidor.
2. Entrar como supervisor demo-a, asignar operator de misma sede. Se vuelve assigned/version 2. No puede verificar aún.
3. Entrar como operator asignado y pulsar **Declarar corrección** después de simularla: corrected/version 3, con corrector y correctedAt del servidor. No reasignar después. 
4. Entrar como supervisor distinto del corrector: **Verificar corrección**: closed/version 4, verifiedAt de servidor. **Ver auditoría** como supervisor/auditor: cuatro eventos y revisiones. Auditor sólo lee; operario no asigna/verifica; other-site/demo-b no ven los datos de demo-a/dock-1.
5. Cambiar filtros de estado/sede/prioridad/categoría. La cola ordena activos antes de cerrados, después prioridad, estado, recepción descendente e ID; UI muestra 50 por página y totales de todo ámbito autorizado bajo filtros. Cada mutación/actualización vuelve primera página. El cursor firmado opaco liga filtros/actor/rol, expira al reiniciar; no es snapshot global.

## 4. Recorrido B · inventario V6

1. En **Inventario**, entrar como demo-a/operator y seleccionar dock-1. SKU-01 en seed nuevo muestra 10 unidades, revisión 1. Introducir contado 12, motivo controlado, revisar delta +2 y confirmar propuesta. Resultado: pending/version 1, no cambia saldo. 
2. Entrar como supervisor distinto, revisar propuesta pendiente y aprobar; resultado approved/version 2, saldo 12/revisión 2; se registra un movimiento +2 y evento de revisión en una transacción. auditor consulta movimientos y auditoría sin mutar. 
3. Para probar conflicto, crear dos propuestas sobre misma revisión vigente antes de aprobar una. Tras aprobación, la otra queda obsoleta: no aplicar un segundo movimiento automáticamente. Rechazar con motivo entre stale-count, invalid-count, insufficient-evidence; saldo no cambia. No reintentar usando cifras nuevas sin recuento y aprobación.
4. Probar otro tenant/sede: no debe ver SKU/propuesta del primero. Los KPI son del conjunto de ámbito completo, no sólo registros de página. Si se pierde respuesta o consulta, UI muestra desconocido y bloquea nuevas mutaciones hasta recuperar.

## 5. Contrato y arquitectura

Python `server.py` implementa HTTP v1 con SQLite WAL y `schema.sql`; `inventory.py`, `inventory.sql` añaden stock/propuesta/movimiento, eventos y comandos. UI sin dependencias en `web/app.mjs`, `web/client.mjs`, `web/inventory.mjs`; cliente no autoriza por sí mismo. La API autentica bearer local, deriva tenant/rol/sede de token y exige UUID canónico `Idempotency-Key` por comando POST lógico; hashes canónicos atan comando a actor, ruta y contenido. Repetición exacta devuelve respuesta original aunque versión actual haya avanzado. En comando nuevo, misma clave con otro cuerpo devuelve 409. Revisión optimista y transacción atómica: agregado, evento, movimiento y clave se confirman juntos o no. Los triggers dificultan modificación de históricos pero un administrador del archivo puede alterarlo: no auditoría inviolable.

Endpoints:
- GET /api/v1/health sin token, /me, /sites, /members, /incidents con autorización dentro de /api/v1.
- POST /api/v1/findings, POST /api/v1/incidents/{id}/assign, POST /api/v1/findings/{id}/correct y POST /api/v1/findings/{id}/verify; GET /api/v1/incidents/{id}/audit exige supervisor/auditor.
- GET /api/v1/inventory/summary y listas de stock/propuestas/movimientos autorizadas; POST /api/v1/inventory/proposals, /proposals/{id}/approve y /reject dentro de /api/v1/inventory. Ver [campos exactos, ejemplos y códigos](../../enterprise_platform/README.md). No aceptar tenantId del cliente, foto, texto libre ni PII. El servidor limita 8 KiB de cuerpo. 401 token, 403 rol, 404 ajeno/inexistente, 409 revisión/idempotencia, 413 tamaño, 415 MIME, 422 esquema, 503 almacenamiento. No mostrar trazas privadas.

La reconsulta tras respuesta perdida usa **Reintentar exactamente** con mismo cuerpo, UUID y clave mientras la UI mantiene estado en memoria. Si recargas o sales, el estado incierto desaparece: consultar servidor antes de cualquier otro envío. No es una cola offline. Los comandos exigen revisión actual, las respuestas servidor son autoridad. No combinar datos reales, no copiar tokens ni bases a otros dispositivos.

## 6. Respaldo, migración y recuperación

Detener escrituras antes de migrar esquema anterior v0-v3 (salida nueva):

```sh
python3 server.py migrate --db pilot-v3.sqlite --output migrated-v4.sqlite
python3 server.py serve --db migrated-v4.sqlite
```

La migración conserva origen, incidencias, auditoría/replays; no inventa correctores antiguos ni saldos. v0/v1 requieren eventos originales para receivedAt; si falta, aborta. Una base migrada tiene inventario vacío: usar seed en otro archivo para demo con stock. 
Respaldo de base v4 y restauración a destino nuevo:

```sh
python3 server.py backup --db pilot-v4.sqlite --output snap-v4.sqlite
python3 server.py restore --db snap-v4.sqlite --output restored-v4.sqlite
python3 server.py serve --db restored-v4.sqlite --port 8091
```

SQLite backup incorpora WAL confirmado, valida integridad y FK, no sobrescribe destino. En 8091 repetir consulta/auditoría y stock. Respaldos no cifrados y contienen hashes/datos: mantener locales, no publicar o subir a Git. Cambios posteriores al snapshot no se recuperan. RPO/RTO no medidos.

## 7. Pruebas y operación

```sh
# Desde enterprise_platform
python3 -m unittest discover -v
# Desde raíz
node --test enterprise_platform/web/*.test.mjs
```

Pruebas incluyen roles, cruces tenant/sede, transición/auto-verificación prohibidas, revisión concurrente, reintentos idénticos y pérdida de respuesta, backups/migración, cola/cursores, totales de más de 200 filas, transacciones de inventario y contrato JS contra HTTP Python real. Los tests del DOM mínimo no equivalen a visual real: repetir ambos recorridos personalmente en loopback, verificar teclado/390 px y red interrumpida, sin exponer servidor. [Gate V6](../../docs/PILOT_V6_ACCEPTANCE.md) distingue evidencia, resultados esperados y limitaciones. 
- 409: actualizar, no repetir con revisión/trama nueva hasta leer el dato vigente. Reintento idéntico sólo si era el mismo comando.
- 404/403: revisar identidad y sede, no desbloquear controles ni forzar una mutación.
- 400 de cursor: consultar primera página; una lista viva no es snapshot persistente.
- Si base tiene esquema antiguo: migración explícita a copia; no modificar manualmente la base para que arranque.
- Si el piloto no abre, confirmar que el proceso escucha loopback y puerto correcto. No usar túneles, puertos públicos ni publicar el piloto en Vercel.

## 8. Camino empresarial

Próximas fases: autenticación OIDC/MFA y revocación, TLS, Postgres y RLS probados por tenant, políticas de fotos/datos y retención, copias externas cifradas y restauración medida, cuotas/telemetría, idempotencia durable con recolección, sincronización offline autorizada y outbox/inbox ante integración real. Medir carga y latencia con SLA acordado, no extrapolar pruebas unitarias o benchmark local a capacidad de producción. Aprobar privacidad y operación con cliente antes de un ensayo con datos reales.

**Capacidades demostradas:** Python/SQL, API HTTP y errores, autorización server-side, transacciones/idempotencia, control de concurrencia, auditoría, migración, recuperación, modelado de permisos y QA de integración.
