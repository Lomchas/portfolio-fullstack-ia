# Guardia · Entrega de turno y gestión de incidencias por prioridad

**Tipo:** Automatización Node.js + interfaz web · **Versión documentada:** suite V6 · **Estado:** procesamiento por lotes local y CLI, sin avisos enviados.

[Demo Guardia](https://portfolio-fullstack-ia.vercel.app/lab/guardia/index.html) · [Código fuente](../../frontend_projects/01-crm-ventas-ia/public/lab/guardia/) · [Guion de aceptación](../CASOS.md)

## 1. Problema y valor
Al cambiar de turno, tickets de pagos, acceso, entrega o calidad pueden quedar sin responsable. Revisar chats o planillas a mano consume tiempo y oculta atrasos. Guardia transforma un CSV de incidencias en cola por equipo, tiempo restante, vencimiento y alerta preventiva; recupera responsables anteriores y admite paquetes mínimos de Campo. Es una herramienta para planear respuesta, no un sistema de tickets conectado a producción ni un reloj en tiempo real.

**Actor:** coordinador de turno, responsables operativos. **Entradas:** ID del ticket, tipo, prioridad, minutos transcurridos, estado; límites por prioridad y aviso previo; archivo anterior de sesión. **Salidas:** cola y métricas de abiertos/vencidos/avisos, asignaciones, CSV de turno por filtros, resumen por equipo, sesión privada.

## 2. Ejecutar
Con Node.js 24/npm, desde raíz del repo:
```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```
Abrir http://127.0.0.1:3000/lab/guardia/index.html o demo HTTPS. Solo datos ficticios. Para CLI descarga plantilla, guarda CSV y usa Node sin arrancar servidor:
```sh
node scripts/batch.mjs guardia guardia-ejemplo.csv alertas.csv 1
node scripts/batch.mjs guardia guardia-ejemplo.csv alertas.csv 1 --policy 90,240,960
```
El último número son horas de anticipación 0–6; la política alta, media y baja se expresa en minutos. El proceso CLI valida antes de reemplazar salida, escribe resumen JSON en stdout con parámetros, métricas y SHA-256 de entrada/salida; guarda ambos para trazabilidad. No se programa solo ni envía un aviso.

## 3. Ensayo de turno con entradas reproducibles
En «Formato y origen de los datos» → Editar datos de entrada, usa muestra o carga CSV UTF-8 delimitado por punto y coma, sin comillas:
```csv
ticket;tipo;prioridad;minutos;estado
INC-401;pago;alta;140;abierto
INC-402;acceso;media;320;abierto
INC-403;entrega;alta;51;abierto
INC-404;pago;baja;20;cerrado
INC-405;entrega;media;44;abierto
INC-405;entrega;media;44;abierto
INC-406;otro;baja;820;abierto
```
1. Deja política 60,240,960 y aviso 1 hora. Pulsa **Procesar lote**: cinco abiertos, dos vencidos (INC-401/402), uno preventivo (INC-403, 9 min restantes), cerrado omitido y duplicado exacto omitido. Un ID repetido con información distinta invalida el lote.
2. En **Equipo** filtra Logística; en **Cola** elige Vencido/Avisar/Sin asignar. En el caso INC-403 escribe responsable «Ana ficticia». Usa **Descargar turno** y **Resumen por equipo CSV**. Verifica que no se confundan minutos restantes con retraso.
3. **Guardar sesión JSON**, recarga; **Retomar sesión JSON** y conserva política, lote y asignaciones. Para turno siguiente, carga y procesa CSV actualizado; **Recuperar responsables de turno anterior** con la sesión vieja. Solo se recuperan IDs todavía abiertos con mismo equipo y sin responsable nuevo. Los cerrados, ausentes, reasignados o ya asignados se omiten.
4. Con la cola procesada, carga [Campo](campo.md) **JSON v1 para Guardia** en **Paquete Campo JSON**, inspecciona vista previa y pulsa **Agregar casos revisados**. Un nuevo incidente entra sin responsable; reenvío exacto no duplica; mayor edad de mismo ID abierto actualiza minutos sin perder asignación; edad regresiva se ignora. Cambio de clasificación/estado bloquea lote completo; verifica manualmente. El cierre en Campo no elimina automáticamente aquí el caso.

## 4. Diseño técnico y reglas
```text
CSV/paquete v1 → validar → deduplicar → excluir cerrados
 → asignar equipo → plazo menos edad → ordenar por tiempo restante
 → revisar responsables → CSV + sesión explícita
```
- [engine.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/guardia/engine.mjs): prioridad alta=60, media=240, baja=960 min (configurable). `delta=plazo-minutos`. Si delta≤0, Vencido; si 0<delta≤60×aviso, Avisar; demás En plazo. Tipo calidad→Calidad, pago→Facturación, acceso→Soporte, entrega→Logística, otro→Mesa general. Orden de cola delta ascendente. Los minutos son captura, no reloj que se actualiza.
- [batch.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/batch.mjs) valida filas/cabecera y números; hasta 2.000 filas/500 KB. [pipeline.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/pipeline.mjs) maneja entradas, errores y sesión. [app.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/guardia/app.mjs) gestiona filtros, vista previa y asignaciones.
- [handoff.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/guardia/handoff.mjs): valida responsables, cruza ID y equipo y calcula resumen por equipo (abiertos, vencidos, sin asignar, urgentes sin asignar). [receive.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/guardia/receive.mjs): acepta sobre `incidents` v1, source campo, IDs de hallazgo, type, priority, ageMinutes, team; archivo receptor 500 KB. No trae foto, lote ni observaciones.
- [scripts/batch.mjs](../../frontend_projects/01-crm-ventas-ia/scripts/batch.mjs): CLI para cálculo reproducible, recibo con hashes y salida atómica. [session.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/session.mjs): sesión versionada con app/lote/parametrización/asignaciones validables; no persistencia automática.

## 5. Pruebas, seguridad y diagnóstico
Desde el CRM:
```sh
node --test tests/batch.test.mjs tests/cli.test.mjs tests/automation-session.test.mjs tests/automation-handoff.test.mjs tests/automation-envelope.test.mjs tests/v3-vertical.test.mjs
```
La prueba vertical reproduce hallazgo de 90 minutos, priorización, reenvío, aumento/regresión de edad, privacidad y rechazo de cambio contradictorio. Hay pruebas de traspaso de responsables, política y hashes. La CLI necesita permiso de escritura de la carpeta de salida; si la ejecución falla por entorno solo lectura, usa directorio autorizado. Los tests no envían avisos. El gate integrado está en [QA](../QA_RELEASE.md).
- CSV inválido: confirma delimitador, cabecera y estados/prioridad minúsculos. Lote de otra aplicación: rechazar, no renombrar extensión. Datos desactualizados: actualizar CSV antes de recuperar responsables; no reutilizar un ID para otro incidente.
- Los nombres de responsables son etiquetas locales; no validan identidad. Un CSV de turno o sesión puede contener datos internos: conservarlo privado. Hashes acreditan igualdad de archivos, no autenticación ni secreto. No hay licenciamiento de acceso multiempresa ni seguimiento automático de incidentes.

## 6. Habilidades y evolución
Demuestra automatización determinista, manejo de tiempo y políticas, ETL/validación, deduplicación, CLI y trazabilidad, contratos con otra aplicación y continuidad sin servidor. Para un cliente: ticketing autorizado, SLA en horario laboral si lo requiere, identidad/roles y responsable único, reloj de servidor, avisos revisables y auditables, pruebas de seguridad e integración. Medir tiempo de entrega de turno, casos urgentes sin responsable y tasa de duplicados sobre línea base. El [piloto empresarial local](../../enterprise_platform/README.md) ilustra roles y auditoría de incidencias, pero no alimenta ni se sincroniza con Guardia.
