# Daniel Losada · Suite de operaciones comerciales

[Portafolio](https://portfolio-daniellosada.vercel.app/web-portfolio) · [Hoja de vida](https://portfolio-daniellosada.vercel.app/cv) · [Código del sitio](https://github.com/Lomchas/Portfolio) · [CRM / demos públicas anteriores](https://portfolio-fullstack-ia.vercel.app/)

Suite de nueve herramientas orientadas a problemas concretos de pymes comerciales: ventas, inventario, planificación, conciliación, despacho, recepción de mercancía y turnos de operación. Incluye un **piloto empresarial local Campo → Guardia** separado, que demuestra cómo pasar de herramientas individuales a un flujo centralizado con control de acceso, transacciones y una bitácora verificable.

**Estado de esta versión: candidato integrado de desarrollo (30/12/2026).** Los enlaces públicos indican las ubicaciones de las demos anteriores; no certifican que el nuevo código haya sido desplegado. Todas las cifras y clientes de los ejemplos son sintéticos. No hay clientes en producción, certificación de seguridad ni métricas comerciales verificadas. No se necesitan suscripciones o API de IA de pago para los ensayos locales.

## Qué resuelve cada módulo

| Área | Demo anterior | Valor y alcance del código integrado |
|---|---|---|
| CRM | [Kanban](https://portfolio-fullstack-ia.vercel.app/) | Leads, etapas, actividades, cotizaciones PDF, reportes y seguimiento heurístico local; sin envío ni IA generativa externa. |
| Frontend | [Norte](https://portfolio-fullstack-ia.vercel.app/lab/norte/index.html) | Redistribuir inventario entre tres sedes con margen/capacidad, guardar movimientos, importar/exportar inventario y controlar confirmaciones obsoletas. |
| Frontend | [Órbita](https://portfolio-fullstack-ia.vercel.app/lab/orbita/index.html) | Ruta crítica, disponibilidad de responsables, calendario con días no laborables definidos por el usuario, persistencia, importación y deshacer. |
| Backend | [Reconix](https://portfolio-fullstack-ia.vercel.app/lab/reconix/index.html) | Conciliar uno a uno, distinguir candidatos libres/ocupados y conservar justificación y saldos. Motor y HTTP API. |
| Backend | [Ruta](https://portfolio-fullstack-ia.vercel.app/lab/ruta/index.html) | Recorrido óptimo con matriz dirigida, circuito o final libre e itinerario reproducible por API. |
| Automatización | [Guardia](https://portfolio-fullstack-ia.vercel.app/lab/guardia/index.html) | Prioridades y responsable por incidencia, sesiones JSON portables, deduplicación y CLI configurable con hashes de auditoría. |
| Automatización | [Abasto](https://portfolio-fullstack-ia.vercel.app/lab/abasto/index.html) | Reposición según cobertura ponderada y tránsito, cantidades por empaque, presupuesto, sesiones JSON y CLI. No realiza compras. |
| Móvil | [Campo](https://portfolio-fullstack-ia.vercel.app/lab/campo/index.html) | PWA de recepción con hallazgos, foto local, verificación de corrección y respaldo JSON; CSV mínimo para Guardia. |
| Móvil | [Conteo](https://portfolio-fullstack-ia.vercel.app/lab/conteo/index.html) | PWA de inventario ciego con reconteo, cierre, historial y respaldo JSON validado. |

[Guion reproducible de las nueve herramientas y piloto empresarial](docs/CASOS.md).

## Arquitectura que existe hoy

```text
frontend_projects/01-crm-ventas-ia/
  app/             CRM Next.js + APIs Reconix y Ruta
  public/lab/      8 demos, motores ES, PWA, CSS y CSV
  lib/services/    Adaptadores de servidores HTTP
  scripts/         CLI de Guardia y Abasto
  tests/           Pruebas Node
frontend_projects/02-norte/  Vue/TypeScript, motor de inventario y tests
enterprise_platform/         API y UI Campo → Guardia local, SQLite
backend_projects/            Guías backend
automation_ai_projects/      Guías CLI y sesiones
mobile_projects/             Guías PWA y respaldo
docs/                        Casos, producto, arquitectura, QA y seguridad
```

Las ocho demos comparten el dominio y artefacto Next del CRM, no comparten una base empresarial. Las API públicas de cálculo son sin estado, usan los mismos motores que la interfaz y deben probarse con datos ficticios. Las PWA guardan datos localmente mediante IndexedDB; no sincronizan con el piloto ni con otros equipos. El CRM mantiene datos del navegador y sus roles son filtros de demostración, no autenticación server-side. Guardia y Abasto exportan/restauran explícitamente sesiones; no hay tareas programadas activas.

El piloto `enterprise_platform` usa Python estándar y SQLite WAL. Un token local de muestra determina empresa/rol/sede; no se confía en un tenant enviado por el cliente. Reportar crea una única incidencia transaccional. El flujo v3 separa cuatro transiciones: reporte (`open`), asignación por supervisor (`assigned`), declaración de corrección por el actor asignado (`corrected`) y verificación por supervisor distinto de quien corrigió (`closed`). Los comandos exigen revisión e idempotencia; no se puede reasignar después de declarar ni verificar la propia corrección. El auditor tiene lectura de cola/bitácora. El reloj del cliente (`detectedAt`) es distinto de la recepción (`receivedAt`), declaración (`correctedAt`) y verificación (`verifiedAt`) del servidor. La bitácora se guarda con el cambio. La cola paginada del candidato usa 50 registros por página en UI, filtros autorizados de servidor y totales de todo el ámbito filtrado; prioriza activos y críticos. Cada página es una consulta actual y no una instantánea global; el cursor expira tras reiniciar el proceso. La migración v3 es explícita a un archivo nuevo mediante SQLite backup, conserva fuentes e históricos, y no inventa el corrector de los cierres antiguos. Es una prueba local, no un servicio habilitado en Vercel, y no recibe fotos, datos personales ni colas offline de las PWA.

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

Abrir `http://127.0.0.1:3000/` y las ocho rutas `/lab/<slug>/index.html`. Para verificar el paquete Norte de forma independiente y regenerar el artefacto estático sigue [su guía](frontend_projects/02-norte/README.md).

El piloto empresarial se ejecuta en otra terminal desde la raíz del repo:

```sh
cd enterprise_platform
python3 -m unittest discover -v
python3 server.py seed --db pilot.sqlite
python3 server.py serve --db pilot.sqlite
```

Abre `http://127.0.0.1:8090/` e introduce un token emitido por el comando seed en la pantalla local. Los tokens se imprimen una sola vez; no compartirlos ni copiarlos a Git, URL o capturas. Si ya existe la base, usa un nombre nuevo para otro ensayo. **No abrir el puerto a Internet ni introducir datos de clientes.**

```sh
# Desde la raíz: cliente HTTP y manejadores del DOM mínimo (fetch simulado)
node --test enterprise_platform/web/*.test.mjs
```

En el checkout de integración `5a881aeaa8bb046a3684ad25da9b7a0a0069b525` se verificaron 16 pruebas Python de la vertical, 12 pruebas Node y un ensayo JavaScript contra HTTP real del piloto. No equivalen a navegadores físicos, E2E visual, carga ni aceptación comercial. Consulta [QA de release](docs/QA_RELEASE.md) para evidencia y pendientes.

Si tienes una base v0/v1/v2, detén escrituras y ejecuta desde `enterprise_platform` `python3 server.py migrate --db pilot-v2.sqlite --output pilot-v3.sqlite`; sirve la copia nueva después de verificarla. El servidor v3 no modifica ni arranca bases antiguas automáticamente.

Consulta [piloto y API](enterprise_platform/README.md) y [cliente web](enterprise_platform/web/README.md) para reintentos, historial y recuperación SQLite verificada en base separada. No borres bases ni registros de navegador como solución de errores.

## Desarrollo, aceptación y futuro empresarial

- [Producto y segmentación](docs/PRODUCTO.md): hipótesis de clientes y propuesta de valor, historias funcionales, aceptación y métricas a validar; no resultados vendidos.
- [Arquitectura objetivo](docs/ARQUITECTURA_PRODUCCION.md): ruta hacia autenticación real, aislamiento de clientes, datos, eventos, despliegue, recuperación y escalado.
- [QA y release](docs/QA_RELEASE.md): matriz de escenarios, gates unit/build/API/E2E/aceptación, riesgos y reversión.
- [Seguridad y dependencias](docs/RELEASE_SECURITY.md): auditoría y plan de actualización, no certificado.
- Guías por área: [Frontend](frontend_projects/README.md), [Backend](backend_projects/README.md), [Automatización](automation_ai_projects/README.md), [Móvil](mobile_projects/README.md).

Los comandos anteriores son reproducibles, no declaraciones de aprobación. Vincular los resultados al SHA integrado y ejecutar las comprobaciones restantes de UI, seguridad y recuperación antes de publicar. Promover a un entorno real requiere OIDC/identidad y revocación, TLS, controles tenant/sede y aislamiento revisados, políticas de datos, backup externo protegido, monitorización, concurrencia medida y aprobación del cliente. La arquitectura de PostgreSQL/RLS y sincronización offline empresarial es objetivo futuro, no parte del piloto SQLite actual.

No se afirma que las mejoras de esta rama estén publicadas; revisar [guía de despliegue](docs/GUIA_DESPLIEGUE.md) y los gates antes de promover.
