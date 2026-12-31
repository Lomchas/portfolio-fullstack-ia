# Automatización

Ambas automatizaciones comparten validación de lotes y un ejecutor Node.js. Descarga la plantilla en la demo. Formato UTF-8 separado por punto y coma, sin comillas, máximo 2.000 filas o 500 KB. Desde frontend_projects/01-crm-ventas-ia ejecuta

```sh
node scripts/batch.mjs guardia guardia-ejemplo.csv alertas.csv 1
node scripts/batch.mjs abasto abasto-ejemplo.csv pedidos.csv 2
```

El último valor representa horas de aviso o días de reserva, respectivamente. El CLI valida antes de reemplazar la salida de forma atómica. Devuelve un resumen JSON por stdout con la versión de contrato, parámetros, conteo, métricas y SHA-256 de entrada y salida para reproducir un cálculo. Guarda ese resumen si necesitas auditoría. No hay tareas programadas activas.

Opcionalmente puedes definir un plazo de respuesta personalizado por prioridad (alta, media, baja; en minutos) y aplicar un presupuesto de mercancía cuando el CSV incluye la columna final `precio`:

```sh
node scripts/batch.mjs guardia entrada.csv alertas.csv 1 --policy 90,240,960
node scripts/batch.mjs abasto entrada-con-precios.csv propuesta.csv 2 --budget 1200000
```

En Abasto con presupuesto, la propuesta CLI contiene solamente las líneas comprables, cantidades enteras de empaques y costos. El resumen distingue el resultado inicial de abastecimiento (métricas), el monto autorizado por el cálculo, el saldo y las líneas de la propuesta. En Guardia las alertas y el aviso preventivo respetan la política indicada.

### Continuidad de trabajo (ambas aplicaciones)

**Guardar sesión JSON** exporta de manera explícita una copia de trabajo con el CSV, parámetros y asignaciones de Guardia o precios, paquetes elegidos y presupuesto de Abasto. No se guardan datos automáticamente en el navegador. **Retomar sesión JSON** vuelve a validar el lote y los identificadores antes de restaurar; identifica la versión de formato y la aplicación. No compartas la sesión con destinatarios no autorizados.

Los datos siguen siendo una fotografía del momento de captura. Revisa existencias, tránsito u horas transcurridas contra la fuente original antes de utilizar una sesión anterior. No hay sincronización central ni aprobación de órdenes. La política de Guardia ajusta minutos continuos, no horario laboral; Abasto aplica cobertura ponderada, no predice temporadas ni garantiza disponibilidad.

Pruebas de regresión (sin servicios pagos ni credenciales):

```sh
node --test tests/batch.test.mjs tests/cli.test.mjs tests/automation-session.test.mjs
```

Verificación manual: en Guardia carga un lote, asigna a Ana un incidente abierto, guarda JSON y recarga. Retoma la sesión y confirma el responsable; intenta importar ese JSON en Abasto y comprueba el error. En Abasto añade precios y cambia presupuesto y paquetes, guarda JSON, recarga y confirma valores y subtotales al retomar. Abre el CSV descargado y contrástalo con la suma de las líneas; cambia el presupuesto y comprueba que el exceso bloquea exportar hasta corregirlo.

## Guardia

[Guía independiente de Guardia: políticas, CLI, entrega y pruebas](../docs/proyectos/guardia.md)


[Demo](https://portfolio-fullstack-ia.vercel.app/lab/guardia/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/guardia)

Clasificación de incidencias por equipo y plazo. Importa la plantilla, cambia el umbral y asigna los casos. Exporta el turno por equipo o estado. La CLI exporta alertas con plazos predeterminados o con `--policy`. Los duplicados idénticos se omiten y los contradictorios invalidan el lote. No envía mensajes.

## Abasto

[Guía independiente de Abasto: algoritmo, presupuesto, CLI y escenario residual](../docs/proyectos/abasto.md)


[Demo](https://portfolio-fullstack-ia.vercel.app/lab/abasto/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/abasto)

Reposición por proveedor con inventario en tránsito. Ajusta la reserva y observa la cantidad a pedir por empaque. Las ventas se ordenan de la más antigua a la más reciente. La previsión es una media ponderada. La interfaz web permite añadir precios, limitar el presupuesto y exportar propuestas por proveedor. La CLI calcula cantidades sugeridas o aplica `--budget` cuando se proporcionan precios. No coloca órdenes.

<details><summary>Plan original y convenciones anteriores</summary>

# Automation + AI Projects (n8n / scripts / agentes / bots)

Demos de automatización e IA para negocios y ventas. No siempre se "despliegan" como web: se muestran con README + video + diagrama + código.

## Reglas:
1. Una carpeta por automatización: `01-cotizador-auto`, `02-bot-whatsapp-ventas`, etc.
2. Cada una debe tener `README.md` con: problema → solución → diagrama → cómo replicarlo + `workflow.json` (si es n8n) o código.

## Próximos:
- [ ] `01-cotizador-auto` — Form → PDF → WhatsApp/email + CRM
- [ ] `02-bot-whatsapp-ventas` — Bot RAG que responde y agenda
- [ ] `03-lead-scoring-ia` — Scoring automático de leads

</details>

### Continuidad de turnos y revisión de compras

**Guardia:** guarda el JSON al terminar un turno. En el turno siguiente importa primero el CSV actualizado y procesa el lote; después usa «Recuperar responsables de turno anterior» con el JSON viejo. Solo recupera responsables de IDs todavía abiertos cuyo equipo no cambió; conserva los responsables ya asignados y muestra cuántos se omitieron por cierre/ausencia, cambio de equipo o asignación existente. El resumen por equipo cuenta abiertos, vencidos, sin asignar y urgentes sin asignar (vence o requiere aviso). Descarga ese resumen aparte del CSV de entrega. Guarda un JSON nuevo si deseas conservar el traspaso. Verifica que el ID sigue identificando el mismo incidente: no existe una base central que compruebe reutilización de IDs ni un reloj en vivo.

**Abasto:** después de confirmar precios y cantidades, la tabla de cobertura muestra todas las referencias, incluso las que no recibieron presupuesto, con saldo inicial más tránsito, objetivo, unidades propuestas, saldo proyectado y brecha pendiente. El CSV consolidado de revisión se habilita si la propuesta no supera presupuesto; no equivale a una orden de compra. Los botones por proveedor siguen disponibles para propuestas positivas. El recibo JSON de la CLI `--budget` incluye `pendingReferences`, el número de SKU con brecha luego de la asignación. La cobertura supone que las unidades en tránsito y propuestas llegan a tiempo, no considera caducidad ni variaciones de demanda.

Prueba de regresión: `node --test tests/automation-handoff.test.mjs tests/automation-session.test.mjs` desde la carpeta CRM. Prueba manual: importar un turno nuevo con un caso cerrado, uno reasignado a otro equipo, otro previamente asignado y otro vigente; recuperar JSON anterior y confirmar el resumen de resultados. Para Abasto, limitar presupuesto, priorizar cobertura y revisar que las brechas de los SKU sin compra aparecen en el CSV consolidado. No hay envío de avisos ni órdenes, conectores reales, aprobación multiusuario o forecast de temporada; esos son requisitos futuros separados del piloto local.

### Paquetes operativos v1: Campo y Norte

Guardia: con el turno vigente ya procesado, selecciona el paquete JSON `incidents` exportado por Campo. La vista previa valida toda la estructura, origen, versión, ID, equipo, prioridad y minutos; informa nuevos y repetidos. Solo al pulsar «Agregar casos revisados» se añaden al CSV activo como abiertos y sin responsable, manteniendo las asignaciones previas. Identidad repetida con mismos datos es idempotente; si solo aumenta la edad de un caso abierto de igual clasificación, la vista previa permite actualizar minutos sin reasignarlo. La edad regresiva se ignora como desactualizada. Si cambia prioridad, equipo o estado (incluido un caso cerrado) se bloquea el lote completo para revisión manual. No se importan fotos, nombres ni detalles privados. Guarda el JSON de sesión para conservar el turno actualizado.

Abasto: tras procesar el lote de compras, carga el paquete JSON `replenishment-needs` de Norte; revisa sede, SKU, producto, revisión, necesidad residual, proveedor con coincidencia exacta, saldo más tránsito, sugerido y empaque de Abasto. Confirma «Guardar revisión» para conservar esas filas en la sesión JSON. No se modifica el stock, tránsito, precio ni cantidad de compra; el operador ajusta los paquetes manualmente si corresponde. Una revisión nueva puede tener otro identificador: no se suman necesidades históricas entre revisiones. Para un escenario, confirma y selecciona un paquete individual; se exige una única revisión y se consolidan necesidades de sedes diferentes por SKU exacto. IDs de sede/SKU duplicados se bloquean. El escenario usa precio confirmado, empaque y presupuesto de Abasto, prioriza mayor necesidad residual, muestra brechas y SKU sin coincidencia, y permite exportar su CSV por separado. No se suma al plan normal de compras ni se descuenta nuevamente el tránsito; valida disponibilidad antes de decidir. Los casos sin coincidencia exacta requieren identificar el SKU real antes de comprar. Eliminar la revisión es explícito. Presupuesto y empaques siguen validados por el motor normal. No hay mensajes, pedidos, conexiones ni actualizaciones de inventario reales.

Ambos receptores limitan el archivo JSON a 500 KB; el contrato v1 compartido realiza validación estructural adicional y deduplicación canónica. Prueba local desde CRM: `node --test tests/automation-envelope.test.mjs`. Con los productores integrados, exporta dos veces el mismo paquete, confirma una vez y verifica que la repetición no añade registros. Modifica los datos de un mismo ID y comprueba que se rechaza sin alterar el lote. Los resultados son propuestas sintéticas, no integración de producción ni sincronización en vivo.
