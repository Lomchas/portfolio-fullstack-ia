# Daniel Losada · Suite de operaciones comerciales

[Portafolio](https://portfolio-daniellosada.vercel.app/web-portfolio) · [Hoja de vida](https://portfolio-daniellosada.vercel.app/cv) · [Código del sitio](https://github.com/Lomchas/Portfolio) · [CRM / demos públicas](https://portfolio-fullstack-ia.vercel.app/)

Suite de nueve herramientas orientadas a problemas concretos de pymes comerciales: ventas, inventario, planificación, conciliación, despacho, recepción de mercancía y turnos de operación. Incluye **tres recorridos sintéticos conectados** por archivos y un **piloto empresarial local separado** de incidencias e inventario con segregación de funciones, transacciones, revisiones y bitácora.

**Estado: V6 de demostración validada localmente; la entrega pública se verifica por commit en el [tablero de publicación](https://github.com/Lomchas/portfolio-fullstack-ia/issues/2).** Los enlaces públicos indican los puntos de entrada estables; por sí solos no certifican qué versión sirve Vercel. Todas las cifras y clientes de los ejemplos son sintéticos. No hay clientes en producción, certificación de seguridad ni métricas comerciales verificadas. No se necesitan suscripciones o API de IA de pago para los ensayos locales.

## Qué resuelve cada módulo

| Área | Demo pública | Valor y alcance del código integrado |
|---|---|---|
| CRM | [Kanban](https://portfolio-fullstack-ia.vercel.app/) | Leads, etapas, actividades, cotizaciones PDF, reportes y seguimiento heurístico local, obligaciones COP y órdenes operativas exportables; sin envío ni IA generativa externa. |
| Frontend | [Norte](https://portfolio-fullstack-ia.vercel.app/lab/norte/index.html) | Redistribuir inventario entre tres sedes con margen/capacidad, guardar movimientos, importar/exportar inventario y controlar confirmaciones obsoletas, revisar ajustes de Conteo y exportar necesidades residuales. |
| Frontend | [Órbita](https://portfolio-fullstack-ia.vercel.app/lab/orbita/index.html) | Ruta crítica, disponibilidad de responsables, calendario con días no laborables definidos por el usuario, persistencia, importación y deshacer; preparación de órdenes con dependencias y recursos. |
| Backend | [Reconix](https://portfolio-fullstack-ia.vercel.app/lab/reconix/index.html) | Conciliar uno a uno, distinguir candidatos libres/ocupados y conservar justificación y saldos; importación de obligaciones y resumen Caja. Motor y HTTP API. |
| Backend | [Ruta](https://portfolio-fullstack-ia.vercel.app/lab/ruta/index.html) | Recorrido óptimo con matriz dirigida, circuito o final libre e itinerario reproducible por API, revisión de manifiestos con capacidad y ventanas. |
| Automatización | [Guardia](https://portfolio-fullstack-ia.vercel.app/lab/guardia/index.html) | Prioridades y responsable por incidencia, sesiones JSON portables, deduplicación, importación ID-only de Campo y CLI configurable con hashes de auditoría. |
| Automatización | [Abasto](https://portfolio-fullstack-ia.vercel.app/lab/abasto/index.html) | Reposición según cobertura ponderada y tránsito, cantidades por empaque, presupuesto, necesidades de Norte, sesiones JSON y CLI. No realiza compras. |
| Móvil | [Campo](https://portfolio-fullstack-ia.vercel.app/lab/campo/index.html) | PWA de recepción con hallazgos, foto local, verificación de corrección y respaldo JSON; CSV y JSON v1 ID-only para Guardia. |
| Móvil | [Conteo](https://portfolio-fullstack-ia.vercel.app/lab/conteo/index.html) | PWA de inventario ciego con reconteo, cierre, historial, respaldo JSON validado y propuestas de ajuste de cortes cerrados. |

[Guion reproducible de las nueve herramientas y piloto empresarial](docs/CASOS.md).

## Documentación independiente de proyectos

[Centro de documentación público](https://portfolio-fullstack-ia.vercel.app/lab/documentacion/index.html) · [Fuentes Markdown](docs/proyectos/).

Cada guía describe el problema, uso reproducible con datos ficticios, arquitectura, límites, pruebas y evolución. Hay nueve aplicaciones, una guía adicional de Caja (vista de Reconix) y una del piloto empresarial exclusivamente local.

Las páginas HTML están versionadas junto con sus fuentes. Para regenerarlas después de editar una fuente, necesitas Python 3.12 y Pandoc 3.x (herramienta libre, sin credenciales ni API); desde la raíz ejecuta:

```sh
python3 frontend_projects/01-crm-ventas-ia/scripts/build-documentation.py
node --test frontend_projects/01-crm-ventas-ia/tests/documentation.test.mjs
```

La publicación sirve HTML estático y no requiere instalar Pandoc en Vercel. La prueba comprueba integridad SHA-256 de cada fuente, enlaces internos y cobertura del índice. No edites directamente los HTML generados: actualiza el Markdown y vuelve a generar, revisa y versiona ambos.


## Tres recorridos conectados

Los nueve módulos son herramientas independientes; se conectan mediante archivos JSON versionados transferidos voluntariamente, con IDs estables, validación y revisión humana. No hay sincronización automática ni sistema ERP integrado.

| Caso | Recorrido | Resultado esperado en fixture sintético (no KPI comercial) |
|---|---|---|
| Recepción e inventario | Campo → Guardia; Conteo → Norte → Abasto | 30 unidades esperadas, 27 contadas, ajuste −3 tras revisión; objetivo de reposición residual 3, con presupuesto 200 COP se proponen 2 unidades y queda 1. |
| Venta y cobros | CRM → Reconix → vista Caja de Reconix | 4 obligaciones COP por 1.190.000; 357.000 revisión confirmada y 833.000 sin revisión confirmada. La clasificación no prueba pago, efectivo ni contabilización real. |
| Pedido y despacho | CRM → Órbita → Ruta | 3 órdenes, 9 tareas, 7 bultos; con capacidad 5, dos viajes elegidos de 5 y 2, distancias de matriz sintética 30 y 16 km. No es GPS ni entrega real. |

[Ver guía interactiva en código](frontend_projects/01-crm-ventas-ia/public/lab/operaciones/index.html) y, después de arrancar localmente, abrir `http://127.0.0.1:3000/lab/operaciones/index.html`. Consulta el [estado de publicación](https://github.com/Lomchas/portfolio-fullstack-ia/issues/2) y, una vez verificada, la [guía pública V6](https://portfolio-fullstack-ia.vercel.app/lab/operaciones/index.html). El progreso de los pasos es manual, los resultados referencian fixtures, no telemetría de usuarios.

Desde la raíz, reproducir cada escenario con Node 24:

```sh
node --test frontend_projects/01-crm-ventas-ia/tests/v3-vertical.test.mjs
node --test frontend_projects/01-crm-ventas-ia/tests/v4-vertical.test.mjs
node --test frontend_projects/01-crm-ventas-ia/tests/v5-vertical.test.mjs
```

## Evolución del portafolio

| Versión de entrega | Alcance técnico |
|---|---|
| V2 | Respaldo/continuidad de trabajo, recuperación explícita y protección contra cambios concurrentes; estabilización de las nueve demos. |
| V3 | Handoff de incidencias ID-only y flujo Conteo/Norte/Abasto con propuestas de ajustes, stock local revisado y reposición presupuestada. |
| V4 | Obligaciones comerciales en CRM y revisión de conciliación/Caja en Reconix con IDs y montos COP; no se certifican pagos. |
| V5 | Órdenes operativas desde CRM, preparación con dependencias y recursos en Órbita, exportación a Ruta con capacidad/ventanas; revisión antes de planificar. |
| V6 (validación local aprobada) | Guía interactiva de los tres casos y una vertical local de inventario transaccional con propuesta de ajuste y aprobación independiente. Su esquema SQLite es **v4**, distinto de las versiones de entrega de la suite. |

Los enlaces públicos de las demos son puntos de entrada históricos. El código y las instrucciones corresponden al candidato; no afirmar que cada cambio está desplegado hasta verificar el SHA y el resultado público. El piloto empresarial sigue separado y es exclusivamente local.


## Arquitectura que existe hoy

```text
frontend_projects/01-crm-ventas-ia/
  app/             CRM Next.js + APIs Reconix y Ruta
  public/lab/      8 demos + guía de recorridos, motores ES, PWA, CSS, CSV y JSON
  lib/services/    Adaptadores de servidores HTTP
  scripts/         CLI de Guardia y Abasto
  tests/           Pruebas Node
frontend_projects/02-norte/  Vue/TypeScript, motor de inventario y tests
enterprise_platform/         API y UI local de incidencias e inventario, Python/SQLite
backend_projects/            Guías backend
automation_ai_projects/      Guías CLI y sesiones
mobile_projects/             Guías PWA y respaldo
docs/                        Casos, producto, arquitectura, QA y seguridad
```

Las ocho demos comparten el dominio y artefacto Next del CRM, no comparten una base empresarial. Las API públicas de cálculo son sin estado, usan los mismos motores que la interfaz y deben probarse con datos ficticios. Las PWA guardan datos localmente mediante IndexedDB; no sincronizan con el piloto ni con otros equipos. El CRM mantiene datos del navegador y sus roles son filtros de demostración, no autenticación server-side. Guardia y Abasto exportan/restauran explícitamente sesiones; no hay tareas programadas activas. El flujo de archivos entre demos no comunica automáticamente con la API local del piloto.

El piloto `enterprise_platform` usa Python estándar y SQLite WAL. Un token local de muestra determina empresa/rol/sede; no se confía en un tenant enviado por el cliente. Reportar crea una única incidencia transaccional. El flujo v3 separa cuatro transiciones: reporte (`open`), asignación por supervisor (`assigned`), declaración de corrección por el actor asignado (`corrected`) y verificación por supervisor distinto de quien corrigió (`closed`). Los comandos exigen revisión e idempotencia; no se puede reasignar después de declarar ni verificar la propia corrección. El auditor tiene lectura de cola/bitácora. El reloj del cliente (`detectedAt`) es distinto de la recepción (`receivedAt`), declaración (`correctedAt`) y verificación (`verifiedAt`) del servidor. La bitácora se guarda con el cambio. La cola paginada del candidato usa 50 registros por página en UI, filtros autorizados de servidor y totales de todo el ámbito filtrado; prioriza activos y críticos. Cada página es una consulta actual y no una instantánea global; el cursor expira tras reiniciar el proceso. La migración a esquema v4 es explícita a un archivo nuevo mediante SQLite backup, conserva fuentes e históricos, y no inventa el corrector de los cierres antiguos. Es una prueba local, no un servicio habilitado en Vercel, y no recibe fotos, datos personales ni colas offline de las PWA.

### Piloto local de inventario (V6, esquema SQLite v4)

El operario autorizado propone una diferencia sobre SKU, saldo y revisión vigentes de su sede; no cambia stock. Un supervisor de la sede distinto del proponente revisa y aprueba o rechaza. Al aprobar, el servidor comprueba de nuevo saldo/revisión y registra stock, movimiento, evento y comando idempotente en una sola transacción. Un rechazo no genera movimiento ni cambia cantidad. Auditor consulta historial y movimientos sin mutar; otro tenant/sede no puede acceder. Los indicadores son totales del ámbito autorizado y el backend es autoridad. No administrar catálogo ni conectar ERP, ni extrapolar seguridad o escala de producción.

Ejemplo sintético de seed: demo-a/dock-1, SKU-01 esperado 10/revisión 1, contado 12. Crear propuesta mantiene 10; aprobar por supervisor distinto debe producir 12/revisión 2 y un único movimiento +2. Una propuesta obsoleta provoca conflicto, no ajuste automático; rechazar conserva saldo. El seed nuevo crea inventario ficticio; migrar v0–v3 deja inventario vacío y no fabrica saldos. [Contrato API y guion](enterprise_platform/README.md) · [UI local](enterprise_platform/web/README.md).

## Ejecutar y verificar (sin servicios pagos)

Requisitos: Node 24, npm y Python 3.12+. No configurar tokens de terceros.

```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run lint
npm run typecheck
node --test tests/*.test.mjs
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```

En otra terminal desde el mismo directorio:

```sh
DEMO_ORIGIN=http://127.0.0.1:3000 node --test tests/smoke.mjs
```

Abrir `http://127.0.0.1:3000/`, las ocho rutas `/lab/<slug>/index.html` y la guía `/lab/operaciones/index.html` en el checkout candidato. Para verificar el paquete Norte de forma independiente y regenerar el artefacto estático sigue [su guía](frontend_projects/02-norte/README.md).

El piloto empresarial se ejecuta en otra terminal desde la raíz del repo:

```sh
cd enterprise_platform
python3 -m unittest discover -v
python3 server.py seed --db pilot-v4.sqlite
python3 server.py serve --db pilot-v4.sqlite
```

Abre `http://127.0.0.1:8090/` e introduce un token emitido por el comando seed en la pantalla local. Los tokens se imprimen una sola vez; no compartirlos ni copiarlos a Git, URL o capturas. Si ya existe la base, usa un nombre nuevo para otro ensayo. **No abrir el puerto a Internet ni introducir datos de clientes.**

```sh
# Desde la raíz: cliente HTTP y manejadores del DOM mínimo (fetch simulado)
node --test enterprise_platform/web/*.test.mjs
```

En el checkout de integración `5a881aeaa8bb046a3684ad25da9b7a0a0069b525` se verificaron 16 pruebas Python de la vertical, 12 pruebas Node y un ensayo JavaScript contra HTTP real del piloto. Es evidencia histórica anterior: no equivale a validación V6, navegadores físicos, E2E visual, carga ni aceptación comercial.

**Gate V6, 30/12/2026:** 17/17 etapas del checkout `059969bec6da39738643b2be3ce60ad4ab76ebbb`, árbol `f89187c6fc7b4d3e8331e604d8d78306e27dc3e5` (commit compuesto `eecc4afdbfde5c9b3c8468ca0ff349273e82f34e`). 200 pruebas suite: 128 unitarias CRM/labs/CLI, 29 Python HTTP/CLI incluido cliente Node→Python real, 20 cliente piloto/modelo DOM, 13 humo HTTP de producción local incl. activos/headers de guía y 10 Norte incl. 527 escenarios. Sitio separado: 9 pruebas, build y auditoría. Total 209; cuatro auditorías npm de suite más sitio sin avisos registrados (no certificación). Medición local adicional de 100 reintentos sintéticos, 4 trabajadores: p50 9,6 ms, p95 26,732 ms, 0 errores/no idénticos; no capacidad medida de producción ni SLA. Los tests usan datos inventados y no sustituyen aceptación visual/interactiva completa; navegador cloud no accedió al piloto loopback, PWA física no verificada. Esta actualización README no cambia el árbol de código probado. [Evidencia y estado de publicación](https://github.com/Lomchas/portfolio-fullstack-ia/issues/18) · [QA de release](docs/QA_RELEASE.md) · [Aceptación V6](docs/PILOT_V6_ACCEPTANCE.md).

Si tienes una base antigua v0–v3, detén escrituras y desde `enterprise_platform` migra explícitamente a un archivo nuevo; no se sobrescribe la fuente ni se generan saldos nuevos:

```sh
python3 server.py migrate --db pilot-v3.sqlite --output migrated-v4.sqlite
python3 server.py serve --db migrated-v4.sqlite
```

Verifica historial y permisos antes de usar esa copia; para ensayar inventario usa otra base nueva creada con seed. El servidor v4 no modifica ni arranca bases antiguas automáticamente. v0/v1 requieren evidencia original de reporte para recuperar receivedAt; si falta, se cancela. Conserva replays originales y antiguos cierres sin corrector conocido.

Respaldo/restore local a destinos nuevos (con base existente v4):

```sh
python3 server.py backup --db pilot-v4.sqlite --output snap-v4.sqlite
python3 server.py restore --db snap-v4.sqlite --output restored-v4.sqlite
python3 server.py serve --db restored-v4.sqlite --port 8091
```

Verificar la copia restaurada y no compartirla; contiene datos del piloto y hashes de tokens. No cifrada, no backup externo ni objetivos RPO/RTO medidos. Mantener SQLite fuera de Git y de publicación web.

Consulta [piloto y API](enterprise_platform/README.md) y [cliente web](enterprise_platform/web/README.md) para reintentos, historial y recuperación SQLite verificada en base separada. No borres bases ni registros de navegador como solución de errores.

## Desarrollo, aceptación y futuro empresarial

- [Producto y segmentación](docs/PRODUCTO.md): hipótesis de clientes y propuesta de valor, historias funcionales, aceptación y métricas a validar; no resultados vendidos.
- [Arquitectura objetivo](docs/ARQUITECTURA_PRODUCCION.md): ruta hacia autenticación real, aislamiento de clientes, datos, eventos, despliegue, recuperación y escalado.
- [QA y release](docs/QA_RELEASE.md): matriz de escenarios, gates unit/build/API/E2E/aceptación, riesgos y reversión.
- [Seguridad y dependencias](docs/RELEASE_SECURITY.md): auditoría y plan de actualización, no certificado.
- Guías por área: [Frontend](frontend_projects/README.md), [Backend](backend_projects/README.md), [Automatización](automation_ai_projects/README.md), [Móvil](mobile_projects/README.md).

Los comandos anteriores son reproducibles, no declaraciones de aprobación. Vincular los resultados al SHA integrado y ejecutar las comprobaciones restantes de UI, seguridad y recuperación antes de publicar. Promover a un entorno real requiere OIDC/identidad y revocación, TLS, controles tenant/sede y aislamiento revisados, políticas de datos, backup externo protegido, monitorización, concurrencia medida y aprobación del cliente. La arquitectura de PostgreSQL/RLS y sincronización offline empresarial es objetivo futuro, no parte del piloto SQLite actual.

No se afirma que las mejoras de esta rama estén publicadas; revisar [guía de despliegue](docs/GUIA_DESPLIEGUE.md) y los gates antes de promover.
