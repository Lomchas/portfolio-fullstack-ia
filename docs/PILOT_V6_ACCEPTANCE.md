# Piloto V6: aceptación del ajuste de inventario

## Alcance

Flujo local y sintético en Python/SQLite, dos empresas (`demo-a`, `demo-b`) y dos sedes por empresa. El operario propone un ajuste por discrepancia de conteo, el supervisor distinto y autorizado aprueba o rechaza, auditor de lectura consulta movimientos y trazabilidad. No es ERP, no modifica inventario real, no automatiza compra, no prueba producción; el inventario local del piloto es ficticio. Campo/Guardia conserva su flujo independiente de calidad. No hay integración automática bidireccional con Conteo ni Abasto.

## Ejecución reproducible sin credenciales

Desde `enterprise_platform` con Python 3.12:

```sh
python -m unittest -v test_inventory_vertical.py
python scripts/benchmark_inventory.py --samples 100 --workers 4
python -m unittest discover -v
```

El harness utiliza `seed()` sobre un archivo temporal, puerto TCP loopback efímero y tokens sintéticos en memoria; nunca imprime ni guarda tokens en texto plano. Cada caso limpia base, respaldos y servidor. No ejecutar contra un servidor público. El benchmark limita 1–500 solicitudes y 1–8 workers, mide solicitudes HTTP idénticas de reintento tras una propuesta real local, sin métricas de producción. Informa p50/p95/máximo en milisegundos (nearest rank), errores HTTP o respuesta no idéntica, muestras y workers. No mide capacidad máxima, tiempo de aprobación humana ni disponibilidad, no establece SLA y no debe compararse entre máquinas sin controlar condiciones.

## Caso de aceptación observable

1. `demo-a/operator`, `dock-1`, `SKU-03` inicia 30 unidades/revisión 1. `POST /api/v1/inventory/proposals` con `{id:<UUID>,siteId:'dock-1',sku:'SKU-03',expectedStock:30,expectedRevision:1,counted:27,reason:'count-discrepancy'}` y clave idempotente UUID produce propuesta pendiente, sin cambiar stock. Los 100 reintentos concurrentes con la misma clave y cuerpo devuelven exactamente 201 y respuesta original, una propuesta, un evento y cero movimientos nuevos.
2. El operario/auditor no aprueba (403); un supervisor de otra sede o empresa no puede acceder (404). Supervisor autorizado aprueba con nueva clave y `{version:1}`. El stock pasa a 27/revisión 2, se registra exactamente un movimiento Δ−3 y auditoría de versiones 1→2, actor operador→supervisor, tipo evento y detalle de movimiento. No se modifica la otra sede ni empresa.
3. Rechazar una propuesta posterior debe preservar stock y movimientos. Dos aprobaciones concurrentes del mismo ajuste con claves distintas producen éxito 200 y conflicto 409, sin doble ajuste. El rechazo registra motivo fijo, nunca texto privado.
4. El harness ejecuta `server.py backup --db SOURCE --output NEW` y `restore --db BACKUP --output NEW` sobre sus archivos temporales; un intento de sobrescribir respaldo falla. Reinicia HTTP con copia restaurada: revisiones, resumen, auditoría, movimientos y respuestas idempotentes conservados. La migración explícita de la base antigua a v4 debe validarse mediante las pruebas de migración del backend y salida nueva; no inventa stock inicial para bases antiguas, no modifica el origen.

## Evidencia local de desarrollo (30/12/2026)

Sobre snapshot del backend V6 en desarrollo, Python 3.12.16, Linux de cloud: **2/2 tests HTTP aprobados**. Medición reproducible una ejecución (100 solicitudes, 4 workers): p50 **21,484 ms**, p95 **67,612 ms**, máximo **260,889 ms**, 0 errores o respuestas no idénticas. Repetir sobre candidato integrado; los valores dependen del entorno y no representan resultados comerciales o rendimiento garantizado.

Indicadores ficticios útiles: SKU con ajuste pendiente, cantidad de propuestas aprobadas/rechazadas, movimientos registrados y suma de unidades por sede. No sumar sedes/empresas sin autorización; no convertir unidades heterogéneas a dinero. Tiempo de resolución y reducción de trabajo aún no validados con usuarios.

**Pendientes producción:** identidad OIDC y revocación real, TLS, PostgreSQL/RLS, datos autorizados y retención, migraciones/revisión de roles, backups programados verificados, observabilidad con objetivos acordados y pruebas de carga/recuperación. El piloto local no se autoriza para datos reales ni se publica en Internet.
