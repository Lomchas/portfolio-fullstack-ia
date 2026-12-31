# CRM Cotizaciones · gestión comercial y entregas

**Guía independiente · V6 · demostración sintética.** [Abrir CRM](https://portfolio-fullstack-ia.vercel.app/) · [Cotizaciones](https://portfolio-fullstack-ia.vercel.app/cotizaciones) · [Código](../../frontend_projects/01-crm-ventas-ia/README.md).

## 1. Qué problema resuelve

Para una pyme que recibe oportunidades por teléfono, correo o WhatsApp, una cotización perdida o un seguimiento sin fecha puede detener la venta. El CRM permite organizar el embudo, registrar responsables y actividades, calcular propuestas y convertir una propuesta aceptada en dos flujos de trabajo independientes: revisión comercial de cobros (Reconix) y preparación de entregas (Órbita). El equipo conserva decisión humana; no se envían mensajes ni se ejecutan cobros. Un gerente podría medir oportunidades sin próximo contacto y tiempo de preparación de cotización antes/después de un piloto real.

## 2. Alcance y arquitectura

Next.js 16, React, TypeScript, Tailwind, dnd-kit para Kanban, Recharts para reportes y jsPDF para documentos. Las páginas `app/page.tsx`, `app/leads/page.tsx`, `app/pipeline/page.tsx`, `app/cotizaciones/page.tsx`, `app/reportes/page.tsx` y `app/config/page.tsx` consumen un estado React en `app/lib/store.tsx`. La persistencia `app/lib/persistence.ts` utiliza localStorage (`crm-ia-v1`), valida estructura y relaciones en respaldo, y comprueba versión leída antes de escribir; no es una transacción distribuida. Usuarios/roles admin, gerente y vendedor son filtros de demostración, no autenticación. El motor heurístico `app/lib/ai.ts` evalúa actividad completada en siete días, fecha de cierre, etiquetas y ticket solamente con umbrales USD; COP no puntúa por importe nominal sin convertir. Devuelve una puntuación explicable 5–98, no probabilidad calibrada ni IA generativa. Las plantillas de email/WhatsApp son texto editable para copia manual. No hay llamadas a APIs de IA.

Modelo: lead pertenece a pipeline, etapa y responsable; actividad apunta a lead y creador, con fecha, recordatorio y estado; cotización apunta a lead y conserva moneda, ítems, descuentos e impuesto. Obligación y orden referencian cotización por IDs estables y bloquean cambios para conservar trazabilidad. Los archivos entre módulos son versionados, no sincronización automática. No hay servidor de CRM, base central ni control de permisos real.

## 3. Ejecutar

Requisitos: Node 24, npm. Desde la raíz del repositorio:

```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run dev -- --hostname 127.0.0.1
```

Abrir http://127.0.0.1:3000/. Para una compilación reproducible, detener el servidor dev y ejecutar `npm run lint`, `npm run typecheck`, `npm run build`, `npm start -- --hostname 127.0.0.1 --port 3000`. No configurar claves externas. Usar un perfil de navegador de pruebas separado; los datos iniciales son de demostración.

## 4. Manual del operador

1. Crear un lead ficticio Empresa Alfa con responsable, etapa, valor y moneda COP, contacto inventado y fecha de cierre. Buscar por nombre/etiqueta y moverlo en el Kanban. Recargar: etapa y total deben conservarse.
2. Registrar una llamada completada y una tarea futura. Abrir panel de sugerencias y Reportes; la tarea futura no cuenta como vencida ni un lead cerrado queda activo. Cambiar el rol vendedor/admin en la demo y observar filtro, sin inferir aislamiento real.
3. En **Cotizaciones** seleccionar **Nueva**, elegir lead, declarar COP, ítem “Servicio demo” de 100.000 COP x 1, descuento 0 e impuesto 19%. Seleccionar estado aprobada y **Guardar**. Total esperado de ese ejemplo: 119.000 COP. **PDF** genera un documento local (antes de registrar obligación/orden, mientras el editor no esté bloqueado). No factura fiscal ni precio recomendado.
4. Pulsar **Revisar obligación de cobro** con fecha explícita. Verificar referencia, importe y estado pendiente; **Cancelar** no modifica el estado. **Confirmar obligación** requiere confirmación adicional, registra localmente y protege la cotización. **Exportar a Reconix (sin datos personales)** genera `crm-cobros-reconix.json`. Un USD, moneda indefinida, total no válido o duplicado no debe entrar al flujo COP.
5. En **Órdenes operativas de demostración**, escoger cotización aprobada, fecha de aceptación 2027-01-04 y entrega 2027-01-08, etiqueta “Demo parada A”, lat 6.200/lon -75.500 ficticias, unidades 2, ventana 09:00–10:00 Medellín, servicio 10 min. Marcar confirmación de datos ficticios, **Revisar orden**, **Confirmar orden** (requiere segunda decisión). La orden no depende de cobro ni representa envío. Elegir 1–9 órdenes con misma fecha de entrega y **Exportar selección a Órbita**. 
6. Probar previsualización, cancelar y volver a entrar: no debe crearse una nueva obligación/orden. Probar cambiar la cotización protegida: editor muestra bloqueo; el intento de reaplicar previsualización obsoleta debe rechazarse.

## 5. Contratos y controles

Obligaciones: envelope v1 `receivables`, origen crm, records con id=crm:quoteId, quoteId, ref=COBRO:quoteId, date AAAA-MM-DD válida, amount COP entero positivo hasta 100.000.000.000, currency COP; 1.000 obligaciones máximo. Huella interna de cotización no sale en el archivo. Referencias normalizadas/IDs contradictorios se rechazan. La obligación no se marca pagada por importar una revisión a Reconix.

Órdenes: envelope v1 `work-orders`, origen crm; id=work:quoteId, quoteId, stopId=stop:quoteId, etiqueta sintética Demo parada CODE (1–20 letras ASCII/dígitos/guiones, única incluso ignorando mayúsculas), lat/lon, acceptedDate/dueDate, units 1–1.000.000, windowStart/windowEnd y serviceMinutes 0–720, dentro de la ventana. Fechas 2000–2099, aceptación no posterior a entrega. Selección 1–9 de misma fecha. No exporta nombre, teléfono, precio, notas ni PII. Un archivo no es firmado ni autenticado.

Fuentes clave: [estado](../../frontend_projects/01-crm-ventas-ia/app/lib/store.tsx), [heurísticas](../../frontend_projects/01-crm-ventas-ia/app/lib/ai.ts), [persistencia](../../frontend_projects/01-crm-ventas-ia/app/lib/persistence.ts), [importe/contrato](../../frontend_projects/01-crm-ventas-ia/app/lib/receivables.ts), [órdenes](../../frontend_projects/01-crm-ventas-ia/app/lib/work-orders.ts), [editor PDF](../../frontend_projects/01-crm-ventas-ia/app/components/QuoteEditor.tsx). Datos de usuario, contacto y notas podrían estar en respaldo/PDF: usar solo ficticios.

## 6. Pruebas y aceptación

Desde el directorio CRM:

```sh
node --test tests/crm-csv.test.mjs tests/crm-followup.test.mjs tests/crm-persistence.test.mjs tests/crm-receivables.test.mjs tests/crm-work-orders.test.mjs
node --test tests/v4-vertical.test.mjs tests/v5-vertical.test.mjs
```

Las suites cubren cálculo/moneda, siguiente contacto, restauración, almacenamiento concurrente, previsualización sin mutar y exportaciones sin PII. V4 crea cuatro cotizaciones ficticias por 119.000, 238.000, 357.000 y 476.000; V5 crea tres órdenes de 2, 3 y 2 unidades. Revisar las aserciones, no tomar los importes por ventas reales. Para validar UI, repetir manualmente pasos 1–6 en nueva sesión y anotar SHA/fecha. El gate V6 registró pruebas automatizadas del suite; no certifica el recorrido completo en dispositivos físicos ni clientes.

## 7. Recuperación y evolución

- Si una segunda pestaña cambió datos, no reemplazarlos; recargar tras preservar respaldo. Si falla almacenamiento, conservar datos y usar controles de respaldo/recuperación disponibles. No borrar localStorage para «arreglar».
- Si falta aprobación, abrir cotización y validar que el estado se guardó. Si total/moneda no pasan la validación, revisar valores y no convertir moneda manualmente sin una tasa acordada.
- Si la exportación falla, corregir referencia, etiqueta o fecha; elegir máximo nueve de misma fecha para Órbita. Nunca agregar datos reales al JSON de laboratorio.
- Antes de un piloto empresarial: identidad central, permisos por equipo y tenant, base transaccional, migraciones y backups cifrados; integración autorizada a ERP y mensajería con consentimiento, control de entregas; calibración del scoring con aceptación real. Medir seguimiento, tiempos y tasa de errores, no prometer ventas.

**Capacidades demostradas:** desarrollo full-stack orientado a dominio, TypeScript/React, UI/Kanban, contratos versionados, generación PDF, cálculo determinista, persistencia local, privacidad por minimización y QA cruzada. [Reconix](reconix.md) · [Órbita](orbita.md).
