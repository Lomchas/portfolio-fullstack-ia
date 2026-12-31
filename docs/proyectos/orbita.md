# Órbita · planificación y preparación de pedidos

**Guía independiente · V6 · laboratorio sintético.** [Abrir Órbita](https://portfolio-fullstack-ia.vercel.app/lab/orbita/index.html) · [Código](../../frontend_projects/01-crm-ventas-ia/public/lab/orbita).

## 1. Problema

Una empresa necesita coordinar tareas dependientes, responsables y fecha de entrega sin prometer que un pedido está listo cuando faltan pasos. Órbita contiene dos escenarios separados: planificador general (ruta crítica/holgura y carga) y panel de órdenes comerciales derivadas del CRM. Muestra conflictos para que un planificador los resuelva; no hace turnos automáticos, envía encargos, confirma despacho ni registra cobros. Evaluar, con usuarios reales autorizados, replanificaciones por cruce, pedidos listos dentro de fecha y tiempos de coordinación.

## 2. Arquitectura

Módulos ES independientes del DOM: `engine.mjs` calcula ruta crítica mediante dependencias y recursos; `calendar.mjs` aplica días laborales y fechas excluidas por usuario; `app.mjs` gestiona escenario general. `work-orders.mjs` valida y construye plan comercial y `work-panel.mjs` lo presenta. El escenario general admite hasta 80 tareas; el panel comercial hasta nueve pedidos de la misma fecha, tres tareas por orden, calendario lunes–viernes y confirmación individual. Usa localStorage, con comprobación de revisión entre pestañas; el panel comercial tiene clave `orbita-work-orders-v1` independiente. Respaldo JSON y CSV general; no hay base central, firmas, autenticación ni calendarios nacionales importados.

## 3. Puesta en marcha y plan general

Desde la raíz:

```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run dev -- --hostname 127.0.0.1
```

Abrir http://127.0.0.1:3000/lab/orbita/index.html.
1. Usar muestra inicial. Cambiar responsable de **Adecuar la red**, que comparte Mario con otra tarea; observar dos conflictos pasar a cero en el escenario original.
2. Editar duración de actividad crítica, **Guardar cambios**, comparar fecha final y holgura. Definir días de trabajo lunes–viernes, añadir fecha no laborable dentro del proyecto: fechas se actualizan sin inventar festivos. 
3. Agregar dependencia circular o inexistente: no aceptar plan inválido. Cambiar una actividad, **Deshacer**: comparar estado anterior. 
4. Descargar **Plan JSON** y **Cronograma CSV**. Probar **Importar plan JSON** en perfil separado; revisar confirmación, calendario y persistencia al recargar. **Nuevo plan** sustituye escenario, guardar antes.

## 4. Panel «Órdenes comerciales · plan de entrega»

1. En [CRM](crm.md) crear 3 órdenes ficticias con aceptación 2027-01-04 y entrega 2027-01-08, etiquetadas Demo parada A/B/C, unidades 2/3/2. V5 usa lat/lon ficticias 6.200/-75.500, 6.201/-75.501, 6.202/-75.502, ventanas 09:00–10:00, 09:30–11:00 y 12:00–13:00, servicios 10/15/20 minutos. Exportar las tres.
2. En **Paquete CRM JSON**, elegir JSON v1 work-orders/source crm. Ver previsualización de nuevas/repetidas, IDs, fechas, destinos y unidades; **Confirmar importación** inicia 9 tareas, ninguna completada. Importar duplicado idéntico no altera confirmaciones; contradicción de ID, etiqueta o fecha se rechaza. Límite 500 KB del panel.
3. En cada tarea asignar un responsable ficticio distinto y duración 1 día; pulsar **Aplicar** y confirmar. Repetir asignaciones cruzadas primero para observar conflicto, corregir antes de avanzar. El inicio se define lunes–viernes mediante **Aplicar inicio**. Editar fecha/responsable/duración invalida cumplimiento previo. 
4. Confirmar **realizada** cada tarea respetando predecesoras, revisar fecha y conflictos. Luego **Confirmar lista** en cada pedido; no permite orden con falta de tareas, cruces o incumplimiento de plazo. Elegir **Incluir en salida** y **Exportar paquete de entregas listas**. Seleccionar 2 primeras (5 unidades) y tercera (2) por separado para Ruta; no se ejecuta entrega. 
5. **Guardar respaldo JSON** y **Restaurar respaldo** validan todo el plan; **Nuevo lote** requiere confirmación. No mezclar el respaldo del plan general con el panel comercial.

El fixture V5 valida 3 órdenes → 9 tareas → 7 unidades (dos paquetes 5+2). Si todo va en un único envío con capacidad 5, Ruta debe declarar infactible. No es una medición de operación real.

## 5. Contratos y límites

Entrada: IDs work:quoteId y stop:quoteId, etiqueta sintética, fecha aceptación/entrega (2000–2099), lat/lon, unidades, ventana HH:mm y tiempo servicio. Una selección de 1–9 órdenes para una misma entrega; todas válidas y sin datos personales. El panel crea tareas y dependencias, determina fechas de trabajo y detecta conflicto de recursos; exige cumplimiento de tareas y revisión de cada pedido antes de exportar.
Salida: envelope v1 dispatch-ready/source orbita con id=dispatch:quoteId, workOrderId=work:quoteId, stopId, stopName, lat/lon, date, windowStart/windowEnd, serviceMinutes, units; no incluye dato de contacto, precio ni comprobación de cobro. Exporta sólo seleccionadas confirmadas; no contiene evidencia autenticada de ejecución física.

Fuentes: [motor](../../frontend_projects/01-crm-ventas-ia/public/lab/orbita/engine.mjs), [calendario](../../frontend_projects/01-crm-ventas-ia/public/lab/orbita/calendar.mjs), [órdenes](../../frontend_projects/01-crm-ventas-ia/public/lab/orbita/work-orders.mjs), [panel](../../frontend_projects/01-crm-ventas-ia/public/lab/orbita/work-panel.mjs).

## 6. Pruebas y recuperación

Desde directorio CRM:

```sh
node --test tests/schedule.test.mjs tests/orbita-holidays.test.mjs tests/orbita-work-orders.test.mjs tests/v5-vertical.test.mjs
```

Comprueba grafo válido, holgura y calendario, tareas cruzadas, orden de realización, modificaciones que invalidan confirmaciones, deduplicación y salida sólo de órdenes listas. El recorrido manual requiere corroborar cada control en navegador; fixtures no certifican entrega.
- Si otra pestaña cambió el plan, recarga; no sobreescribir. Si respaldo local no válido, descarga original antes de restaurar o iniciar un nuevo lote; no borres almacenamiento a ciegas.
- Si no deja completar, revisar predecesoras, plazo y responsable (no simular realizado para saltarse un bloqueo). Si otra fecha, nuevo lote; exportar el anterior primero.
- Si están confirmadas pero cambias una tarea, validar nuevamente toda ejecución: se eliminan marcas para no conservar cumplimiento obsoleto.

## 7. Escalado

Antes de trabajo real, calendario de turnos/feriados por sede, identidades y permisos, dependencias revisadas, registro de eventos autenticado, persistencia transaccional, restricciones de capacidad de recursos y sincronización con el cliente. No prometer programación automática de personal: el cálculo de ruta crítica no resuelve por sí solo optimización de plantillas.

**Capacidades demostradas:** ingeniería de algoritmos/grafos, gestión de calendario y restricciones, UI operativa, contratos JSON, recuperación, QA y revisión humana. [Continuar a Ruta](ruta.md).
