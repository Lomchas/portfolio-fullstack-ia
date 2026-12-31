# Órbita V5 · preparación de pedidos aceptados

Panel separado del proyecto genérico, sin envío real ni cobro. Importa exclusivamente paquetes locales v1 `work-orders` de `crm`: ID `work:<quoteId>`, ID parada `stop:<quoteId>`, fechas aceptación/entrega, nombre ficticio iniciado por Demo, coordenadas sintéticas, unidades y una ventana HH:mm del mismo día (Medellín), minutos de servicio. Máximo nueve órdenes, todas con la misma fecha comprometida. Los duplicados idénticos no cambian tareas ni confirmaciones; ID conflictivo, inválida o fecha incompatible bloquean el lote. La aplicación muestra vista previa y requiere confirmar.

Cada orden genera las tareas Validar → Preparar → Verificar con IDs numéricos ordinales estables en el plan guardado. El inicio por defecto es la última aceptación; el calendario usa lunes a viernes sin festivos inferidos y el motor genérico calcula dependencias y simultaneidad. Duración y responsable ficticio son editables. Modificar inicio, tarea o añadir órdenes reinicia confirmaciones, sin inventar cumplimiento; los esfuerzos y responsables existentes sobreviven al añadir órdenes. Una tarea solo se confirma con responsable, sin conflicto y predecesoras confirmadas. Confirmar lista es un paso adicional que exige las tres tareas completas, sin conflictos y con fecha estimada dentro del compromiso. No se infiere cumplimiento por fecha o pago.

Selecciona una o varias órdenes listas para exportar `dispatch-ready` del origen `orbita`: ID `dispatch:<quoteId>`, `workOrderId`, `stopId`, `stopName`, coordenadas, `date`, ventana, servicio y unidades. No contiene precios, personas ni estado de pago. No se generan rutas ni se despliega vehículo. Ruta debe verificar capacidad y ventanas con sus propios datos.

## Verificación sintética

1. Importa dos órdenes ficticias aceptadas 2027-01-04, compromiso 2027-01-08, 12 unidades, ventana 08:00–12:00, servicio 15 minutos. Confirma vista previa.
2. Asigna la misma persona a tareas simultáneas de diferentes órdenes: se señala conflicto; marcar realizada queda rechazado. Asigna responsables distintos; intenta confirmar Preparar sin Validar: rechazado.
3. Confirma manualmente las tres tareas de la primera orden; confirma lista; selecciona solo esta orden y descarga JSON. La segunda no puede incluirse mientras esté pendiente. Reimportar idéntico no altera estado. Un cambio de unidades del mismo ID bloquea el lote.
4. Cambia el inicio al 8 de enero: se invalidan confirmaciones y el calendario muestra incumplimiento. Exporta respaldo, restaura, comprueba estado. Otra pestaña no puede escribir sobre revisión cambiada sin recargar (comprobación local no es bloqueo transaccional entre dispositivos).

`node --test tests/orbita-work-orders.test.mjs` desde CRM. Estado local separado `orbita-work-orders-v1`, respaldo explícito y restauración validada; no guardar información real. No hay identidad, sincronización central, pruebas de tránsito, horario laboral detallado ni auditoría de entrega. Los nombres Demo son un requisito de esta simulación, no garantía de que una coordenada sea ficticia: introducir únicamente datos sintéticos autorizados.
