# Arquitectura de producción · Suite operativa para pymes

**Decisión propuesta, no infraestructura desplegada.** Basada en las ocho herramientas descritas en [CASOS](CASOS.md) y el [README](../README.md). El CRM original queda disponible como demo separada. El candidato incluye además una vertical local, sintética, Campo→Guardia sobre Python/SQLite; el diseño de producción sigue siendo propuesta. Este diseño establece condiciones para ofrecer un piloto real con datos autorizados y evolucionarlo sin confundir una demostración local con un SaaS seguro ni afirmar rendimiento no medido.

## 1. Principios y alcance actual

- Los laboratorios comparten sitio y motores JavaScript/TypeScript, pero no una base de datos empresarial. Algunas vistas guardan estado en el navegador y otras exportan archivos; las API de Reconix y Ruta son independientes. El enlace Campo → Guardia mediante CSV de ID y clasificación es una transferencia manual, no integración en tiempo real.
- Mantener la experiencia actual de portafolio con datasets sintéticos, y separar su hostname/origen, configuración y almacenamiento de cualquier piloto con datos reales. Nunca enviar datos de clientes a la demo pública.
- Aplicar el enfoque **monolito modular** antes de distribuir servicios: procesos de negocio y persistencia separados por contratos, un mismo despliegue de aplicación y una base relacional transaccional. Conservar las funciones puras de cálculo y pruebas existentes; agregar adaptadores de persistencia, autorización y transacciones. Evitar microservicios, Kubernetes o IA de pago sin una necesidad probada.
- Ninguna sugerencia financiera, compra, ajuste de inventario, envío de comunicación o movimiento físico se ejecuta automáticamente por el mero resultado de un algoritmo. Propuesta, aprobación y ejecución registrada son estados diferentes.

## 2. Fronteras funcionales

| Contexto | Fuente de verdad propuesta | Operación y restricción |
|---|---|---|
| Norte | Traslados y movimientos de stock | El optimizador genera planes; sólo una aprobación con revisión vigente reserva/ejecuta movimientos. Tres sedes hoy, no generalizar la optimalidad sin nuevo algoritmo. |
| Órbita | Planes, tareas, dependencias y calendario | Programa actividades; holgura y conflictos son resultados calculados. No asigna personas automáticamente ni crea turnos externos. |
| Reconix | Lotes, movimientos bancarios/libro y decisiones | Coincidencias uno a uno, ambiguas a revisión; moneda y unidad explícitas. No contabiliza ni mueve dinero. |
| Ruta | Paradas, matriz versionada y planes de recorrido | Optimizador acotado, usa distancias aportadas o línea recta; no equivale a GPS ni tráfico real. |
| Campo | Inspecciones, hallazgos, correcciones y evidencias | Evidencias se almacenan fuera de la base principal; sólo quien tenga permiso valida cierre. |
| Conteo | Sesiones, observaciones y diferencias | Conteo ciego con revisión; cierre no modifica inventario sin movimiento autorizado y conciliado. |
| Guardia | Cola de incidencias, asignación, SLA y bitácora | Recepción idempotente de hallazgos Campo; resolución requiere autoridad definida, respetando la fuente. |
| Abasto | Pronósticos, propuestas y aprobaciones de compra | Presupuesto y empaques validados en servidor; el proveedor no recibe órdenes automáticamente. |

Inventario compartido: Norte, Conteo y Abasto pueden leer proyecciones de un libro común de movimientos. El catálogo de productos, sedes y proveedores pertenece al contexto Inventario; una sola fuente canónica evita stocks contradictorios. Cada dominio es dueño exclusivo de sus transiciones; los demás consumen API/eventos versionados, no actualizaciones SQL sobre tablas ajenas.

## 3. Topología objetivo mínima

~~~text
Navegador web/PWA             Cliente PWA con cola offline
        | HTTPS                      | HTTPS / sync
        +--------------+-------------+
                       v
              API autenticada /v1
              control de tenant/rol
                       |
      +----------------+----------------+
      | módulos de negocio + motores   |
      | validación, transacciones, audit|
      +-----------+---------------------+
                  |
       PostgreSQL | outbox transaccional
                  +----------> worker local (reintento, tareas)
                  |
       objetos privados (fotos) + metadatos
                  |
         backups fuera del entorno
~~~

Next.js existente puede alojar UI y adaptadores HTTP al inicio; Vue Norte sigue compilándose como cliente consumidor. PostgreSQL y worker de proceso único son un objetivo propuesto; inicialmente el worker usa outbox y bloqueo de filas, no depende de broker externo. Versionar OpenAPI y JSON Schema en el repositorio cuando se implementen contratos; no exponer sesiones por URL. Guardar el identificador de correlación en logs y respuestas, no credenciales.

### Modelo conceptual (PK UUID; FK incluyen tenant)

- Empresa/tenant, sede, usuario, membresía, rol, permiso y ámbito de sede. La membresía pertenece a un tenant y nunca se deduce del correo o del cliente.
- Producto/SKU, almacén, proveedor, movimiento_stock (tipo, origen/destino, unidades, referencia, estado, fecha, versión), reserva_stock y saldo derivado. Saldo no editable; ajuste compensatorio firmado.
- Plan_traslado y líneas; revisión de inventario utilizada, estado, autor, aprobador, ejecución. Una reserva se libera o consume atómicamente. Bloqueos ordenados por SKU/sede reducen deadlocks.
- Proyecto, tarea, dependencia, calendario (festivos y zona horaria), asignación de recurso; validar grafo acíclico y límites del motor.
- Lote_conciliación, movimiento_banco, asiento_libro, decisión (estado, motivo, autor, versión). Restricciones únicas en cruces aceptados; no aceptar el mismo asiento dos veces. Dinero en unidades mínimas enteras y moneda ISO; no flotantes.
- Plan_ruta, parada, matriz_versionada (hash y procedencia), resultado, parámetros.
- Inspección, hallazgo, acción_correctiva, evidencia (id objeto privado, MIME validado, hash, tamaño, fecha y propietario). Una evidencia no es un enlace público.
- Sesión_conteo, observación, recuento, cierre y motivo; expected/observed separados. Propuesta_abasto, línea, regla y aprobación; precio/moneda/versionamiento.
- Incidencia, origen, SLA, responsable, estado, timestamp de detección y eventos. No sincronizar antigüedad mutable: calcularla a partir de timestamp confiable.
- Evento_outbox, idempotencia, cola_cliente, audit_event y cursor_sync. Todos con tenant_id, identificadores y restricciones únicas por tenant cuando proceda.

En tablas de datos de clientes: `tenant_id NOT NULL`, FKs compuestas `(tenant_id,id)` incluso para joins, índices comenzando por tenant y restricciones únicas con tenant. Timestamps UTC con presentación en zona de sede; fechas de calendario como date local. Versiones monotónicas de agregado en cada cambio, no confiar en reloj del cliente. Conservar las reglas de límites que cada motor declare.

## 4. Contratos de integración y consistencia

**Implementación local comprobada (Sprint 3):** [enterprise_platform](../enterprise_platform/README.md) utiliza un solo agregado hallazgo/incidencia con UUID por tenant y versión, SQLite WAL y transacción que incluye cambio, evento de auditoría y comando idempotente. El reporte almacena `detectedAt` declarado y `receivedAt` generado por servidor; corrección y verificación conservan sus respectivas horas UTC del servidor. La cola REST usa paginación keyset con filtros de estado/sede/prioridad/categoría; UI solicita 50, API máximo 200 registros por respuesta. Orden: activos antes de cerrados, prioridad, estado, receivedAt descendente, ID ascendente. Totales y registros de una respuesta comparten la misma lectura transaccional; filtros se aplican al ámbito autorizado. Cursor firmado HMAC por proceso, ligado a actor/tenant/rol/filtros, no cifrado, inválido tras reinicio; no reutilizar bajo otro filtro. Entre páginas las escrituras pueden desplazar registros: no es snapshot global ni exportación masiva consistente. Paginación, carga y totales no acreditan rendimiento de producción. No existe outbox, broker, worker ni eventos distribuidos en el piloto. Las garantías de entrega y proyecciones siguientes pertenecen a la arquitectura objetivo.

La API recibe una versión de revisión y devuelve resultado con nueva revisión, estado y correlación. Un comando con efecto se identifica por UUID; header `Idempotency-Key` está ligado a tenant, actor, endpoint y hash normalizado del payload. Mismo comando/payload devuelve respuesta original; misma clave con payload distinto devuelve 409. Clave no reemplaza autorización. Transacción: validar pertenencia/permisos → verificar revisión y reglas → guardar cambio y auditoría → insertar outbox → confirmar. Ante conflicto, 409/412 con revisión actual y datos mínimos autorizados, no sobrescribir silenciosamente.

Eventos llevan esquema común: `schemaVersion,eventId,tenantId,aggregateId,aggregateVersion,eventType,occurredAt,correlationId`; el tenant se establece en backend, no se confía en el body. Entrega al menos una vez: consumidor registra `(tenantId,eventId)` y aplica transición una vez en una transacción. Orden por agregado, no global. Reintentos exponenciales con límite, dead letter revisable y reejecución manual autorizada; exposición pública prohibida.

| Contrato propuesto | Emisor → receptor | Carga mínima y garantía |
|---|---|---|
| `campo.hallazgo.reportado.v1` | Campo → Guardia | hallazgoId, sedeId, categoría, prioridad, detectedAt. No fotos, nombre o descripción libre. Incidencia única por hallazgo; actualizar clasificación sólo con versión superior. |
| `guardia.incidencia.asignada.v1` | Supervisor → Guardia | hallazgoId, assignee, versión; open/assigned solamente. |
| `campo.hallazgo.corregido.v1` | Actor asignado → Guardia | hallazgoId, corrector, correctedAt, versión, resultado; transición assigned→corrected independiente del cierre. |
| `campo.hallazgo.verificado.v1` | Supervisor distinto del corrector → Guardia | hallazgoId, corrector, verifiedAt, versión, resultado; corrected→closed. Política de cierre explícita; Guardia no inventa cierre de Campo. |
| `conteo.cierre.confirmado.v1` | Conteo → Inventario | sesiónId, sedeId, líneas con SKU y diferencias, revisión. Crea propuesta de ajuste, nunca cambio directo de saldo. |
| `inventario.movimiento.aprobado.v1` | Inventario → Norte/Abasto | movimientoId, SKU, sedes, unidades, estado, revisión. Lecturas actualizan proyecciones por revisión; no volver a descontar. |
| `abasto.propuesta.aprobada.v1` | Abasto → Compras (futuro) | propuestaId, líneas, moneda, totales, versión. Aprobación no equivale a pedido enviado ni stock en tránsito confirmado. |
| `ruta.plan.aprobado.v1` | Ruta → Despacho (futuro) | planId, paradaIds, orden y versión matriz. Evitar coordenadas completas en broadcasts; despacho oficial sólo bajo autorización. |

Para CSV de transición: versionar cabeceras, tamaño y fila máxima, validar tipos antes de procesar; una importación íntegra transaccional o informe explícito de filas rechazadas, nunca estados parciales silenciosos. Registrar hash de lote, origen, autor, fecha, cantidad y errores sin copiar filas sensibles a logs. Escapar fórmulas en exportaciones destinadas a hojas de cálculo. Mantener las demos con sus formatos actuales hasta que un contrato migrado y probado los sustituya.

## 5. Autenticación, tenant y separación de funciones

- Identidad mediante un proveedor OIDC estándar o biblioteca madura con sesiones seguras; no construir OAuth ni contraseñas con criptografía casera. En local usar un proveedor local de prueba con cuentas sintéticas prefijadas. En piloto, MFA obligatorio para administradores y roles aprobadores sensibles, expiración/revocación, rotación de sesión y cookies `HttpOnly; Secure; SameSite`. Proteger operaciones contra CSRF y restringir CORS por origen.
- Autorización explícita por action/resource/tenant/sede en cada ruta y en worker; devolver 404 ante recurso ajeno sin revelar existencia. No aceptar un tenantId arbitrario del cliente. PostgreSQL RLS como defensa adicional: fijar tenant de contexto por transacción, sin superusuario/bypassrls en aplicación y con tests de pool y jobs. Administración global no tiene lectura implícita de datos.
- Roles mínimos:

| Rol | Acceso |
|---|---|
| Admin de empresa | Gestiona membresías, sedes y configuración; no hereda aprobación financiera. |
| Operario | Crea borradores/inspecciones/conteos en sedes asignadas; no cierra ajustes financieros. |
| Supervisor | Revisa y aprueba operaciones de su sede según umbral; no aprueba su propia propuesta cuando exige segregación. |
| Contabilidad | Reconcilia y revisa lotes de su empresa; sólo accede a evidencia estrictamente necesaria. |
| Auditor | Lectura acotada y exportación trazada; sin edición. |
| Soporte | Metadatos operativos, sin acceso por defecto a registros de clientes. Acceso excepcional temporal, autorizado y auditado. |

En el piloto local v3 los roles están acotados a operario, supervisor y auditor; los tokens sintéticos determinan actor, tenant y sedes. Operario y supervisor pueden reportar; sólo supervisor asigna/reasigna actor habilitado de la sede (open/assigned), sólo actor asignado declara (`POST /api/v1/findings/{id}/correct`), sólo supervisor distinto del corrector verifica (`POST /api/v1/findings/{id}/verify`) y auditor consulta cola/bitácora sin mutar. Tras declaración no hay reasignación, rectificación ni retroceso; no se trata de prueba de corrección física. La autorización se impone en servidor, no por visibilidad de controles. Este mecanismo bearer de prueba no reemplaza OIDC/revocación/MFA de objetivo.

Permisos granulados: `read,create,propose,approve,execute,export,manage` por contexto. Negación por defecto. Pruebas cruzadas entre dos tenants, sedes y roles para cada endpoint, objeto, exportación y evento. Aprobación de operaciones reales por humano responsable; límites monetarios/unidades, validación de fuente y separación de funciones.

## 6. Offline y sincronización (Campo / Conteo)

El dispositivo almacena sólo los conjuntos de datos mínimos asignados. IndexedDB contiene snapshots con `tenant/user/device` y vence; cola de comandos pendientes (UUID, agregado, baseVersion, payload permitido, createdAt local). Indicador visible sin conexión, enviado, confirmado, conflicto y error. Al cambiar de tenant/usuario: bloquear accesos antiguos y ofrecer sincronización/exportación autorizada; borrar sólo después de confirmar la política y no perder pendientes. No cachear respuestas privadas en service worker ni secretos; app shell estático separado. En dispositivos compartidos exigir cierre de sesión y considerar modo sin persistencia.

Proceso de sync:
1. Autenticar de nuevo si expira sesión; revocación invalida comandos, no omitir controles offline.
2. Push ordenado por agregado; servidor valida permisos, esquema, versión y clave de idempotencia. La foto viaja aparte con autorización, tamaño y checksum; referencias a objeto no aceptadas hasta completar validación.
3. Pull por cursor opaco ligado a tenant y usuario; incluir eliminaciones (tombstones) y paginación. Cursor expirado exige resync con no pérdida de pendientes.
4. Fusiones sólo para observaciones independientes con ID único. Cierres, recuentos, cantidades, estado, aprobación, asignaciones y datos económicos: conflicto explícito; supervisor compara y decide con motivo. Nunca last-write-wins para stock/dinero.
5. Reintentar interrupciones sin duplicar operaciones. Un registro sin confirmación no se presenta como ejecutado. Registrar resolución y novedad de revisión. Si se pierde un equipo, revocar dispositivo/cuenta, evaluar exposición y notificar al responsable según procedimiento.

Limitar cola y uso de almacenamiento según peso validado. La protección contra acceso físico al dispositivo exige bloqueo y controles del sistema operativo; cifrado local no reemplaza una gestión de dispositivos. Incluir pruebas de modo avión, reinicio, reloj incorrecto, datos duplicados, revocación, reenvío parcial, conflicto entre dos dispositivos y limpieza controlada.

## 7. Seguridad defensiva y datos

| Amenaza | Prevención / detección | Verificación |
|---|---|---|
| Lectura entre tenants (IDOR) | Contexto servidor + RLS + FKs; permisos por sede; respuestas no enumerables | Suite negativa en todos los endpoints, descargas y eventos |
| Sesiones robadas o abuso de privilegio | MFA, caducidad, revocación, TLS, secreto fuera del repositorio, límites de acceso | Rotación/revocación y registro de accesos excepcionales |
| XSS, CSRF, inyección y datos malformados | Codificación de salida, CSP sin unsafe-inline cuando viable, esquemas, SQL parametrizado, límite de payload, CSRF/CORS | Entradas hostiles sintéticas, escapes, análisis estático y pruebas HTTP |
| Archivos maliciosos, fuga de evidencia | Tamaño, extensión y firma real MIME, cuarentena/no ejecución, validación, acceso privado y expiración de URL, eliminar metadatos no necesarios | Carga inválida y acceso cruzado denegados; sin contenido real en pruebas |
| Errores/reintentos/abuso de cálculo | Cuotas y timeout por tenant; límites del motor; idempotencia, binarios no ejecutables en uploads | Pruebas de duplicados, concurrencia y saturación |
| Dependencias comprometidas/secreto accidental | Lockfiles, `npm ci`, lista de dependencias, revisión de versiones/licencias, escaneo de código y secretos; mínimo permiso de CI | Comprobación antes de release, rotación si se detecta exposición |
| Fuga en logs, reportes, IA o integraciones | Redacción de tokens, referencias bancarias, nombres, fotos; no enviar información a IA/API de terceros ni escribir a proveedores sin autorización | Revisar muestra de logs/exports y trazabilidad de envío autorizado |
| Borrado/ransomware/error humano | Backup separado, acceso limitado, registros de cambios y restauración probada | Restore de entorno aislado, comparación de conteos e invariantes |

**Clasificación:** público (demo sintética y material aprobado); interno (operaciones agregadas); restringido (datos de identidad, cuentas bancarias, fotos, coordenadas, costos/márgenes, contratos, evidencia). Minimizar campos y propósito, conservar lista de propietarios de datos y política de retención revisada con responsable de negocio. En piloto no almacenar números completos de cuentas/credenciales ni datos de tarjetas; preferir referencias enmascaradas. El responsable define consentimiento/base de tratamiento, tiempos y proceso para ejercer derechos aplicables antes de cargar información real. No afirmar cumplimiento legal o certificación. Borrado programado por clase, con excepciones de conservación aprobadas, y eliminación efectiva de objetos/cachés/backups conforme a ventana de retención. Exportaciones autenticadas, limitadas, con auditoría de solicitud y expiración. Datos cifrados en tránsito y en reposo, claves fuera de la base de datos y del control de versiones. Nunca importar datos de Renault, clientes o proveedores sin permiso.

## 8. Auditoría, observabilidad y recuperación

- Auditoría append-only: actor (usuario/servicio), tenant, sede, acción, agregado/ID, revisión previa/posterior, resultado, motivo, UTC, correlación y origen autorizado. Guardar mínimos metadatos, no copiar íntegros CSV/fotos o credenciales. Restringir lectura de bitácora, impedir edición por actor de negocio y detectar huecos; opcional cadena hash verificable, no venderla como inmutabilidad si el administrador puede alterar toda la base. Registrar ingresos y salidas de datos, cambios de roles, aprobaciones, negaciones, revisiones y restauraciones.
- Métricas: latencia p50/p95/p99 por ruta, tasa error 4xx/5xx separada, éxito de comandos, backlog y edad máxima de outbox, conflictos sync, tiempo de cálculo, consultas lentas, saturación disco, fallos de backups. Evitar etiquetas por usuario/ID; identificadores de correlación en logs estructurados redactados. Un dashboard local puede usar scripts de métricas/logs y herramientas libres; alertas a responsables operativos autorizados.
- Incidentes: clasificar P1 fuga/alteración de dinero o stock, P2 indisponibilidad/cola inoperante, P3 defectos sin efecto crítico. P1: contener acceso, revocar sesiones, preservar evidencia restringida, detener escrituras afectadas, confirmar alcance, recuperación segura y aviso al responsable; no ejecutar cambios masivos sin aprobación. Registrar cronología, causa, acciones y aprendizaje sin secretos.
- Backups: objetivo inicial diarios de base y objetos (consistencia entre referencias, snapshot y objeto), cifrados y probados fuera del servidor primario. RPO 24 h/RTO 4 h propuestos para piloto; producción exige objetivos acordados y medidos (p.ej. RPO 15 min/RTO 1 h con WAL/PITR y redundancia). Ensayo mensual de restauración a instancia aislada; validar conteos por tenant, hashes de objetos, relaciones e invariantes, documentar tiempos reales. El backup no es prueba de recuperación. Nunca restaurar sobre producción primero.

## 9. NFR y criterios medibles (objetivos, NO mediciones)

Carga sintética representativa de pymes, hardware/versión de Node/PostgreSQL documentados, entorno local o piloto aislado. Medir con scripts reproducibles (p.ej. autocannon/k6 local) sin afectar demo pública. Dataset inicial: 2 empresas, 3 sedes por empresa, 10 mil movimientos por tenant, hasta límites actuales de cada motor y 20 sesiones concurrentes durante 10 min; repetir con 5 tenants/50 usuarios si se pasa el primer umbral. Son escenarios propuestos, no volumen de clientes confirmado.

| Aspecto | Umbral de salida piloto |
|---|---|
| Rendimiento | p95 ≤300 ms lectura CRUD y ≤700 ms escritura básica; medición sin incluir cargas de archivo. Motores ≤2 s al límite actual, o job asíncrono cancelable con progreso; no afirmar si no se mide. |
| Fiabilidad | 0 efectos duplicados en 100 reintentos y 0 pérdidas en prueba de 100 operaciones offline/reconexión; 0 escrituras parciales ante fallo inyectado. |
| Consistencia | 100% de invariantes verificadas: stock no negativo, conservación por traslado, aprobaciones vigentes, conciliación uno a uno, no mezcla de tenants. |
| Seguridad | 0 casos exitosos de acceso cruzado en matriz de roles/tenants/sedes; 0 vulnerabilidades críticas conocidas sin mitigación validada y documentada antes de publicar. |
| Disponibilidad | Objetivo piloto 99% durante horario acordado, medido; no SLA comercial previo a monitorización. Producción objetivo inicial 99,9% sujeto a diseño, presupuesto y operación. |
| Accesibilidad | WCAG 2.2 AA como objetivo: navegación por teclado, foco visible, contraste, etiquetas, errores asociados, estados anunciados, tablas semánticas, zoom 200%, móvil y lectores de pantalla. Sin declarar conformidad hasta evaluar. |
| Recuperación | Restauración mensual medida vs RPO/RTO acordados; recuperación de backup con validación de objetos/invariantes. |
| Usabilidad | ≥80% de 5 usuarios del piloto completan flujo principal sin asistencia; medir tiempo, errores y comentarios frente a proceso actual. |

## 10. Pruebas, CI/CD y migraciones

Capas: motores unitarios y propiedades/invariantes; integración real con PostgreSQL, transacciones y RLS; contrato API/evento y compatibilidad de versión; E2E navegador/PWA contra stack local incluyendo rol/tenant; accesibilidad automatizada + manual; seguridad negativa; carga y recuperación. Los tests existentes deben mantenerse y la demo sintética continúa siendo entrada de aceptación en paralelo. Fixtures pequeños deterministas y seed con dos tenants y IDs deliberadamente similares. Tests de fórmulas, matrices inválidas, dependencia circular, presupuesto, importaciones, datos duros, concurrencia y restauración por módulo. Evitar credenciales o PII en fixtures y capturas.

Pipeline propuesto reproducible en local: `npm ci` → lint/typecheck donde existan → tests unitarios → build reproducible (incluido artefacto Norte) → migración en base efímera → integración/E2E → escaneo dependencias/secretos → revisión de artefactos. Mantener lockfiles, SBOM y versiones aprobadas. CI en GitHub sólo si los recursos disponibles están autorizados y no generan costo; alternativa script local. Publicar artefactos etiquetados por SHA. PR con revisión, protección de rama si está disponible, environments separados y aprobación de despliegue. No desplegar automáticamente producción con cada push a main.

El esquema del piloto local v3 no se activa sobre una base antigua automáticamente. Con escrituras detenidas, `python3 server.py migrate --db pilot-v2.sqlite --output pilot-v3.sqlite` valida y transforma una copia nueva con SQLite backup, conserva fuente, historial y replays idempotentes; los cierres antiguos tienen corrector/correctedAt nulos. v0/v1 requieren auditoría original para derivar receivedAt; si falta, error y sin cambio de fuente. Verificar restauración de copia antes de servirla; no sobrescribir destino. La migración de producción PostgreSQL permanece pendiente.

Migrar datos: exportar copia local, mapear versión/esquema a staging, validar tenant y sedes explícitamente, previsualizar conteos/errores/duplicados, importar a tenant autorizado mediante comando idempotente y emitir informe. No leer indiscriminadamente IndexedDB del usuario. Importación sintética antes de datos reales; conciliar totales y obtener aceptación. Migraciones de esquema expand → backfill verificado → deploy lectores/escritores compatibles → contract en release posterior. Migración reversible donde viable; snapshot previo, feature flags para aislar módulos nuevos y conservar versión anterior del artefacto. Rollback de código sólo con esquema compatible; preferir forward fix si hubo escrituras posteriores, no perder datos al restaurar. Ensayar recuperación con tráfico sintético y registrar tiempos.

## 11. Fases y puertas de salida

1. **Estabilizar demo (sin infraestructura nueva):** cerrar fallos, asegurar build reproducible, tests por módulo, historia verificable y documentación de casos. Puerta: todos los smoke tests pasan, no secretos/datos reales, descripción honesta de límites. Esto sigue siendo portafolio.
2. **Base local multiusuario (parcial):** existe el piloto sintético Python/SQLite Campo/Guardia con API, roles, cuatro transiciones, bitácora, idempotencia y restauración. Evolucionar tenant/identidad a OIDC, base PostgreSQL/RLS, auditoría, API versionada y dos dominios (Campo/Guardia) cuando se justifique la integración distribuida. Local con Node 24, npm y contenedor/proceso PostgreSQL, almacenamiento privado en directorio/servicio local, correo y proveedor externo simulados, cuentas y secrets exclusivamente de prueba. Configuración `.env.example` sin secretos reales, gitignore y seed regenerable. Verificar aislamiento, idempotencia y backup/restore; no abrir puertos a Internet. Puerta: matriz de autorización negativa y flujos transaccionales pasan, instalación desde cero documentada.
3. **Piloto operativo acotado:** un negocio autorizado, datos mínimos, propietario y supervisor designados, soporte, retención, plan de incidentes, conexión segura, MFA, backups, exportación y retiro de datos. Elegir uno o dos flujos con mayor dolor medido; ampliar Inventario (Norte/Conteo/Abasto) y Reconix sólo tras validar su control transaccional y revisión. Ejecutar 14–30 días, medir tiempo/errores y objetivos NFR. Puerta: resultados documentados, aceptación del responsable, riesgos cerrados o formalmente aceptados; no prometer disponibilidad no medida.
4. **Producción antes de comercializar como SaaS:** presupuesto/hosting aprobados (no activar aquí), revisión de seguridad independiente, TLS/dominio e identidad real, backups fuera de dominio de fallo, observabilidad con guardia humana, capacidad/latencia medidas, privacidad contractual, términos, retención y canal de incidentes. Prueba de carga con perfil real y rollbacks. Escalar sólo según cuellos: índices y consultas → asíncrono → nodos de API sin estado → réplicas/colas si lectura o backlog lo exige. Separar servicios por límite medido y necesidad de despliegue independiente, no por moda. Revisar límites de Held–Karp y Norte con cambios de tamaño/condiciones; no extrapolar optimalidad o latencia.

**Lo que se implementaría después del piloto local:** (a) schema PostgreSQL/RLS, identidad OIDC/tenant y pruebas negativas; (b) Campo–Guardia outbox, entrega de eventos y sync; (c) libro de inventario transaccional con propuestas Norte/Conteo/Abasto; (d) Reconix con revisión persistente y segregación, seguida de Ruta/Órbita multiusuario; (e) instrumentación, restauración y ensayo piloto. Mantener cada cambio detrás de puerta verificable. Todo el desarrollo y simulación pueden realizarse localmente con herramientas gratuitas; operar en producción tiene costos y responsabilidades que se presupuestarán sólo con aprobación. No dependencias de modelos IA de pago ni claves en el repositorio.
