# Evidencia de candidato integrado — 30 diciembre 2026

**Decisión de release:** GO para revisión de código y demostración local sintética; NO-GO para producción con clientes o promoción pública automática. Se conservaron las ramas principales y no se activaron servicios pagos.

## Resultados ejecutados

Entorno Node 24.24.0, npm 11.21.3, Python 3.12.16. Integración local de los cambios de frontend, backend, móvil, automatización, CRM, piloto empresarial y remediación de dependencias.

| Verificación | Resultado observado |
|---|---|
| CRM + laboratorio, `TZ=America/Bogota node --test tests/*.test.mjs` | 52/52 |
| Next 16.5.3, `npm ci`, typecheck, lint, build Turbopack | Correctos |
| Smoke HTTP con servidor local Next: 8 demos y 2 POST | 10/10; rutas CRM / y /leads HTTP 200 |
| Norte: pruebas Vue/TS y motor | 6/6; 527 escenarios incluidos; build correcto y HTML sincronizado |
| Campo → Guardia: Python HTTP/CLI con SQLite temporal | 10/10; incluye 100 reintentos concurrentes, aislamiento y recuperación |
| Cliente web piloto, `node --test web/client.test.mjs` | 5/5 |
| Sitio Portfolio (repositorio separado) | 5/5 pruebas, build correcto |
| npm audit total y producción, CRM | 0 avisos reportados después de actualizar Next/React y transitivas |

88 pruebas en seis grupos; no son 88 suites E2E ni una certificación de seguridad. Las 527 simulaciones forman parte de un caso de Norte y no se suman a las 88. Antes de migrar se habían reportado 14 entradas vulnerables en el árbol CRM; la auditoría posterior de npm no garantiza ausencia de vulnerabilidades desconocidas. Persisten advertencias de peer dependencies de plugins de ESLint, sin fallo de lint.

## Revisión de diseño externa: GLM-5.4 (Z.ai Free)

Se compartió únicamente una descripción del diseño sintético, sin código privado, datos personales ni credenciales. El modelo declaró no haber ejecutado código. Su análisis identificó ocho vectores: aislamiento por ID; validación de sedes/asignaciones; versiones y concurrencia; idempotencia; transacciones y WAL; credenciales de desarrollo; reloj cliente; restauración de respaldos. El equipo contrastó estos riesgos con la implementación. Agregó recepción UTC del servidor independiente del dispositivo, condición de versión en UPDATE, migración transaccional y CLI de copia/restauración SQLite con verificación de integridad. Las pruebas HTTP/CLI anteriores se ejecutaron realmente, no por el modelo externo. Las recomendaciones de OIDC/TLS, expiración y revisión operacional siguen pendientes. No se usó Claude automáticamente: su acceso gratuito no habilita automatización del sitio.

## Próximos gates

- Revisar cambios y escenas manualmente en navegadores reales, desktop/móvil; la instalación Chromium de prueba no estuvo disponible. Confirmar PWA offline, accesibilidad y descargas.
- Ejecutar CI en rama sin secretos; revisar headers, CSP, abuso de APIs y límites de almacenamiento. Verificar que el entorno de hosting vigente no facture previews antes de promover.
- Mantener el piloto local: no hay OIDC de producción, base multiempresa central desplegada, sincronización offline, observabilidad operacional, almacenamiento de evidencias, integraciones ERP ni pruebas de carga de producción. Consultar [arquitectura](ARQUITECTURA_PRODUCCION.md), [QA](QA_RELEASE.md) y [seguridad](RELEASE_SECURITY.md).
- Para una empresa real, validar requisitos y datos autorizados, objetivos de disponibilidad y recuperación, pruebas con usuarios y seguridad de despliegue. No afirmar ahorro o resultados comerciales aún.

Repetir instrucciones de [README](../README.md) y [guiones](CASOS.md) antes de aprobar cualquier release.
