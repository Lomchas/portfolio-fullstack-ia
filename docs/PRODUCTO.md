# Dirección de producto · Suite de operaciones comerciales

**Fecha de referencia:** 30/12/2026 · **Estado:** estrategia, criterios de aceptación y plan de validación; no certificación de producción.

## 1. Decisión de producto

Una pyme no necesita necesariamente nueve aplicaciones. Necesita que cada excepción tenga un dueño, que los datos cuadren y que una decisión operativa se convierta en un resultado verificable. La suite reúne nueve demostraciones alrededor de ese problema. Las aplicaciones deben poder contratarse y usarse por separado; solo se integran cuando existe una transferencia de trabajo real que lo justifica.

**Cliente inicial:** comercios/distribuidores y empresas pequeñas de servicios de Medellín con una a varias sedes, operación manual, archivos CSV/Excel y responsables identificables. No sustituir ERP, contabilidad, CRM empresarial ni software de transporte por defecto. Una única operación recurrente y costosa puede justificar el primer piloto; no vender un paquete universal.

**Propuesta:** convertir decisiones manuales de ventas, inventario, recepción, compras, despacho y coordinación en acciones trazables con datos propios, reglas explicables y revisión humana. No depender de una API generativa de pago. El diferencial no es añadir IA a cada pantalla sino resolver un problema medible de principio a fin.

### Segmentos y usuarios

| Persona | Trabajo que quiere completar | Comprador | Barrera principal |
|---|---|---|---|
| Dueño/administrador de comercio multisede | Recuperar ventas y evitar reposiciones innecesarias | Dueño | Inventario desactualizado |
| Contador/auxiliar de tesorería | Conciliar extractos y encontrar excepciones | Dueño/contador | Importes, fechas y referencias inconsistentes |
| Coordinador logístico | Preparar una hoja de despacho fiable | Jefe de operación | Costos reales de trayecto y ventanas |
| Líder de proyectos/turno | Conocer bloqueos, responsables y plazo | Administrador | Mantener el cronograma y casos actualizados |
| Auxiliar de recepción/almacén | Registrar hallazgos y contar sin sesgos | Jefe de calidad/inventario | Conectividad y dispositivos compartidos |
| Comprador | Reponer cantidades justificadas y respetar presupuesto | Jefe de compras | Demanda, tránsito y costo no fiables |
| Vendedor/jefe comercial | Dar seguimiento oportuno a oportunidades | Dueño/jefe ventas | Disciplina de registro y permisos |

**Evidencia disponible (actualizada en Sprint 3):** [README](../README.md), [casos reproducibles](CASOS.md) y código de cada módulo describen tareas y mecanismos técnicos. Ejemplos y cifras son sintéticos; no hay entrevistas, contratos, despliegues en clientes ni reducción de tiempos demostrados aquí. Los problemas anteriores son hipótesis de mercado, aunque sean plausibles. El antecedente de tareas contables y operativas manuales motiva investigar, no demuestra demanda del producto. Las mejoras en ramas de desarrollo no equivalen a producción ni implican que los enlaces de demo hayan sido actualizados. El candidato local Campo→Guardia es una prueba técnica de segregación de funciones, no evidencia de ventas, aceptación del cliente ni reducción de errores en campo.

## 2. Historias, aceptación y demo

Leyenda: **actual** = capacidad descrita en la versión base; **en desarrollo** = mejora de rama no necesariamente integrada; **objetivo** = requisito pendiente de comprobar con pruebas, no afirmación de funcionalidad. Todos los resultados de las demos se presentan como ficticios. Cada guion dura 2–3 minutos.

### Norte · redistribuir existencias

- **Valor:** al administrador de dos o más tiendas, sugerir movimientos según margen recuperable y capacidad en vez de comprar sin mirar el excedente.
- **Historia:** como encargado de sedes, cargo stock, demanda, margen y costo; pruebo una capacidad y confirmo únicamente el plan que cabe en el transporte. Consulto el saldo y sus movimientos después.
- **Actual:** capacidad, excedentes, margen, inventario local, historial y descarga. Costos simétricos unitarios y demanda diaria son simplificaciones.
- **Aceptación funcional:** en la muestra de referencia hay 123 unidades faltantes; 65 trasladadas y $303.900 COP de margen *estimado* bajo los supuestos de la muestra. Al disminuir la capacidad nunca se supera el nuevo límite. Ningún SKU/origen termina negativo, los movimientos conservan unidades entre sedes, una confirmación no se aplica dos veces y un archivo inválido no modifica saldos. Probar 0 y límite de 500 productos; cambios persistentes deben sobrevivir recarga.
- **Demo:** mostrar faltantes → reducir capacidad → explicar diferencia entre utilidad esperada y ventas realizadas → confirmar → recargar y exportar historial.
- **Métrica a validar:** unidades faltantes cubiertas / faltantes iniciales, minutos por decisión y margen incremental realmente observado vs alternativa (restar transporte, sin extrapolar ventas potenciales).

### Órbita · ordenar el trabajo con dependencias

- **Valor:** evitar comprometer fechas sin saber qué actividad manda el plazo y qué persona está sobreasignada.
- **Historia:** como coordinador de apertura de tienda, registro actividades, responsable, duración y dependencia; detecto dos actividades de Mario que se solapan y replanifico antes de compartir el cronograma.
- **Actual:** cálculo de ruta crítica, conflictos de recursos, edición de calendario semanal y exportación CSV/JSON; no festivos.
- **Aceptación:** muestra inicial con dos tareas en conflicto; cambiar el responsable de una elimina ambos conflictos según guía. Aumentar un día de una actividad crítica recalcula plazo; una actividad con margen suficiente puede retrasarse sin alterar la fecha final. Rechazar ciclos y referencias inexistentes sin alterar último plan válido; exportar/reimportar conserva IDs, dependencias y duraciones. Hasta 80 tareas.
- **Demo:** mostrar entrega comprometida y ruta crítica → resolver cruce → aumentar duración → exportar y explicar qué no contempla el modelo.
- **Métrica:** minutos para actualizar y revisar el plan; cruces detectados antes de ejecución / cruces totales, y error entre pronóstico y fecha real.

### Reconix · conciliar sin ocultar excepciones

- **Valor:** minimizar revisión repetitiva sin convertir una coincidencia probable en un asiento aprobado indebidamente.
- **Historia:** como auxiliar, importo banco/libro, reviso candidatos ambiguos, justifico una decisión y exporto pendientes y evidencia.
- **Actual:** fecha, referencia normalizada, pesos enteros con signo, tolerancia de 0–7 días, cruce 1:1 y decisión manual reversible; no contabiliza ni escribe en Siigo.
- **En desarrollo:** separar asientos ocupados de ausentes, mostrar totales firmados y estados, impedir asignación automática cuando la ambigüedad original queda reducida por una decisión manual.
- **Aceptación:** muestra con 3/5 cruces automáticos; B02 duda entre L02/L03. Elegir L02 con justificación confirma 4/5 y mantiene L03 y B04 pendientes; deshacer devuelve L02 a candidatos. Un asiento jamás se usa dos veces; importes negativos preservan signo y banco/libro total = conciliado + pendiente en cada lado. Una fecha inválida, IDs duplicados o importe inválido se rechazan; contratos HTTP y ventana de tolerancia comprobados en 0 y 7 días. Límites de 1.000 filas por lado. Los datos de sesión se exportan antes de recargar, mientras no exista persistencia.
- **Demo:** ejecutar conciliación → mostrar ambigüedad y no forzar match → resolver con evidencia ficticia → deshacer y descargar informe → probar API con JSON sintético.
- **Métrica:** minutos por 100 movimientos (manual vs herramienta); precisión = cruces correctos / aceptados, cobertura automática = cruces auto / movimientos elegibles. Meta de piloto propuesta: cero cruces falsos aceptados en el lote auditado, no perfección garantizada.

### Ruta · preparar despacho de un vehículo

- **Valor:** comparar recorridos explícitamente y entregar una hoja operativa, sin prometer navegación ni tráfico.
- **Historia:** como despachador, importo hasta 12 destinos con base y matriz dirigida, elijo circuito o final libre, calculo y entrego orden y horas aproximadas.
- **Actual:** Held–Karp para distancia mínima bajo costos ingresados, alternativa por línea recta, exportación CSV/impresión.
- **En desarrollo:** contrato de hora de salida, velocidad y servicio por parada en motor común de UI y API, minutos absolutos para cruces de medianoche.
- **Aceptación:** con 8 km de ida y 10 km de vuelta devolver 18 km en circuito; en recorrido abierto, 8 km. En casos pequeños comparar con enumeración exhaustiva; cada destino aparece exactamente una vez, la base solo abre/cierra según modo. Rechazar matriz de orden/dimensión erróneos, valores negativos y horarios inválidos; recalcular itinerario sin redondear distancia intermedia y señalar día siguiente al cruzar medianoche. Detener entradas sobre límite, no colgar UI.
- **Demo:** matriz de calle unidireccional → alternar circuito/abierto → mostrar diferencia frente al orden original → fijar horario → exportar.
- **Métrica:** distancia teórica y kilómetros efectivamente conducidos, error de horas estimadas y tiempo de preparación; no usar distancia recta como prueba de ahorro real.

### Campo · inspección, evidencia y verificación

- **Valor:** que un hallazgo no se pierda entre chats y que una corrección se verifique.
- **Historia:** como receptor, evalúo cinco puntos, asigno hallazgo y responsable, comparto identificador del pendiente y después verifico el reemplazo.
- **Actual:** PWA, persistencia IndexedDB local, fotos opcionales, CSV a Guardia sin datos sensibles de evidencia.
- **Aceptación:** crear lote CAFE-037 con tres bolsas abiertas, prioridad alta y responsable; guardar y recuperar tras recarga; registrar hallazgo y cierre mediante verificación (no solo visita). CSV de Guardia incluye ID/clasificación y omite fotos, nombres y descripción. Sin conexión, luego de instalar/precargar, crear y consultar inspecciones; interrupción o permiso denegado de cámara no debe borrar registro. No declarar copia central si no existe.
- **Demo:** recepción → foto sintética y corrección asignada → mostrar CSV reducido → abrir caso tras recarga → verificar.
- **Métrica:** hallazgos con responsable y verificación / total, tiempo hasta cierre comprobado y registros recuperados después de pérdida controlada de conectividad.

### Conteo · inventario físico auditado

- **Valor:** reducir sesgo al ocultar cantidades esperadas hasta revisión, conservar un cierre explicable.
- **Historia:** como auxiliar, escaneo o ingreso códigos sin ver cantidades previstas; supervisor compara, solicita reconteo y cierra con motivo de diferencias.
- **Actual:** catálogo hasta 500 filas, conteo ciego, reconteo, cierre, exportación, soporte de teclado y cámara compatible.
- **Aceptación:** muestra 77001=15, 77002=12, 77003=24; revelar diferencia de una unidad solo en revisión, reconteo 77001=16 elimina la diferencia. Cierre exige responsable y motivo en diferencias pendientes; no permite alterar un cierre sin una acción explícita registrada. Cantidades negativas/fraccionarias o SKU desconocido deben provocar error claro; teclado funciona sin BarcodeDetector. En modo avión tras precarga, recuperar el lote y cierre tras recarga.
- **Demo:** conteo ciego → revisión → reconteo → cierre y exportación → mostrar que el registro es local.
- **Métrica:** discrepancias resueltas / discrepancias, minutos por 100 referencias, diferencias inexplicadas y pérdida de registros por dispositivo.

### Guardia · priorizar incidencias y entregar turno

- **Valor:** asegurar que cada excepción abierta se vea según tipo, prioridad, antigüedad y responsable.
- **Historia:** como jefe de turno, importo pendientes de Campo u otro sistema autorizado, clasifico, asigno y exporto el siguiente turno conservando identificadores.
- **Actual:** reglas de equipo/plazo, control de duplicados contradictorios, importación CSV, exclusión de cerrados; no mensajería ni sincronización.
- **Aceptación:** con muestra 5 abiertos, 2 vencidos y 1 aviso; modificar SLA cambia clasificación según minutos y no altera IDs. Cerrados quedan excluidos; dos filas contradictorias del mismo ID bloquean lote, duplicados idénticos no crean casos adicionales. Importar Campo sin fotos/PII; asignar y exportar conserva ID y responsable. 2.000 filas máximas en formato base; antigüedad es la medida en el momento de extracción, no seguimiento en vivo.
- **Demo:** revisar pendientes por vencimiento → importar Campo → filtrar Calidad → asignar → exportar turno y comprobar el ID en Campo.
- **Métrica:** casos abiertos con responsable y plazo / total, vencidos al cierre / abiertos, duplicados conflictivos detectados y minutos de preparación del relevo.

### Campo→Guardia · vertical centralizada local, separada de las PWA

- **Valor:** distinguir una excepción reportada, su responsable, declaración de corrección y revisión independiente. Evita que «corregido» e inspección verificada se traten como sinónimos.
- **Actual en candidato Sprint 3:** piloto Python/SQLite WAL y UI, dos empresas y dos sedes por empresa en la semilla sintética, permisos server-side por empresa/sede/rol, agregado transaccional, revisión monotónica, idempotencia y bitácora. La cola paginada del candidato prioriza activos/críticos y permite filtros de servidor; los totales corresponden al ámbito autorizado filtrado. Es consulta de datos vivos, no captura global. Reporte por operario/supervisor → asignación por supervisor → declaración por actor asignado → verificación por supervisor distinto del corrector. El auditor sólo consulta. No se reasigna después de corregir; no hay reapertura. La declaración no es evidencia física; sigue requerida revisión humana.
- **Aceptación:** crear un caso, intentar cierre prematuro (impedido), asignar, declarar corrección, intentar verificación por corrector (impedida), verificar con otro supervisor y consultar cuatro eventos ordenados. Probar reintento de declaración con respuesta perdida, conflicto de revisión, otro tenant/sede, acceso del auditor sin mutación, y recuperación/migración explícita v3 hacia una copia sin modificar origen ni atribuir cierres antiguos. Referencia técnica: [API local](../enterprise_platform/README.md).
- **Demo:** login de ensayo como operador → reporte, supervisor → asignación, operador → corrección, supervisor distinto → verificación, auditor → bitácora. Filtro de corregidos separa revisiones pendientes del cierre. Tokens se guardan en memoria, las PWA y esta vertical no están sincronizadas.
- **Métrica a validar:** proporción de correcciones declaradas con revisión independiente, tiempo entre recepción/declaración/verificación, excepciones bloqueadas por rol/revisión y recuperación exitosa de datos. Ninguno es un resultado de negocio probado.

### Abasto · reposición con presupuesto

- **Valor:** comprar cantidades justificadas por cobertura, empaque, tránsito y presupuesto, no por intuición.
- **Historia:** como comprador, importo existencias y ventas recientes, comparo orden propuesta con presupuesto, ajusto paquetes y preparo propuestas por proveedor.
- **Actual:** demanda ponderada 1–7 días, cobertura, tránsito, empaque, regla de prioridad, presupuesto de mercancía.
- **Aceptación:** muestra propone $1.347.000 COP con presupuesto de $1.200.000; bloquear orden excedida por $147.000. Priorizar por cobertura nunca supera el tope ni divide empaques; respetar tránsito y stock y mostrar faltantes que persisten. Rechazar cantidades/costos no válidos y datos de ventas incompletos; presupuesto cero no genera compras pagas; verificar suma por proveedor = total plan. Exportación es propuesta, no orden enviada.
- **Demo:** comparar propuesta y tope → priorizar paquetes → destacar referencias que siguen por debajo de objetivo → exportar por proveedor.
- **Métrica:** quiebres de inventario, días de cobertura, capital inmovilizado y diferencia de costo estimado vs real con flete/impuestos fuera del modelo. Medir por SKU/proveedor y temporada.

### CRM · evitar oportunidades sin siguiente acción

- **Valor:** seguimiento comercial claro, saber a quién contactar y por qué usando reglas explicables.
- **Historia:** como vendedor creo un lead, registro su actividad, recibo sugerencia, muevo etapa y reviso su importe; como jefe consulto el pipeline y detecto pendientes.
- **Actual:** Kanban, búsqueda, edición, filtros de rol en UI, scoring heurístico local y plantillas de contacto. README específico conserva como roadmap el almacenamiento centralizado y OpenAI; no existe justificación para pagar por generación. Filtro local de rol no es seguridad de servidor.
- **Aceptación:** crear lead sintético por $500.000 COP con dueño, etapa y contacto; aparece solo una vez, es localizable y su movimiento conserva ID y valor. Registrar actividad cambia recomendación de modo reproducible; filtros no mezclan pipelines; importes/monedas agregadas deben tener unidad coherente (si no se verifica, prohibir suma multimoneda). Recarga conserva datos si el almacenamiento local soporta el caso; documentar si no. Ningún correo o WhatsApp sale sin autorización explícita. En MVP, permisos aplicados también en servidor; demostrar usuario no autorizado no puede leer ni modificar lead de otra organización.
- **Demo:** capturar lead → buscar → mover etapa → añadir seguimiento → mostrar score como heurística, no probabilidad de compra → revisar próximo paso y plantilla sin enviar.
- **Métrica:** leads abiertos con responsable y próxima acción / total; cotizaciones sin seguimiento; tiempo entre contacto y seguimiento; tasa de respuesta controlada por segmento (no atribuir conversiones automáticamente).

## 3. Alcance y límites por etapa

| Etapa | Usuarios y datos | Incluye | Excluye | Salida |
|---|---|---|---|---|
| Demo de portafolio | Autor, reclutador; sintéticos | Guion realista, motor, errores, exportación, pruebas | Datos privados, promesas SLA, compra/venta real | Evidencia ejecutable y reproducible |
| Piloto técnico local Campo→Guardia (actual) | Dos empresas simuladas y roles de ensayo; sin clientes | Reporte→asignación→declaración→verificación independiente, aislamiento probado en fixtures, backup/restore y migración v3 explícita | Identidad productiva, TLS, sincronización offline, datos reales, SLA | Resultados técnicos asociados al SHA; no aceptación comercial |
| Piloto individual | 1 negocio, 1 responsable, datos aprobados y desidentificados localmente | Plantillas, comparación con proceso actual, recuperación/exportación manual, asistencia | Multiusuario, servicios pagos, integración automática | Un proceso medido y entrevista de cierre |
| MVP | 2–3 negocios autorizados, perfiles diferenciados | Una herramienta prioritaria, almacenamiento y respaldos acordes al riesgo, permisos, auditoría, import/export durable | Suite completa, IA generativa necesaria, ERP autónomo | Repetibilidad, consentimiento y al menos una señal de pago real |
| Producto | Clientes según contrato y capacidad | Aislamiento, seguridad, monitorización, soporte, retención y recuperación, accesibilidad, escalabilidad medida | Garantías de ahorro no probadas y automatización irreversible sin revisión | Go/no-go de producción y operación |

Un piloto que usa datos privados no debe ejecutarse contra la API pública o una demo sin control de acceso. Siempre empezar con sintéticos. No subir facturas, saldos, datos personales ni imágenes de terceros al repositorio. Las herramientas pueden operar de forma independiente; transferencia Campo → Guardia es vía CSV mínimo y explícito, no sincronización. No crear una integración Norte → Abasto, Ruta → CRM u otra hasta probar que resuelve una doble captura recurrente.

## 4. Validación empresarial y roadmap

Prioridad editorial, no mercado validado. Ponderación inicial: frecuencia/gravedad del problema 30%, posibilidad de medir valor 25%, acceso a usuarios 20%, viabilidad sin costo 15%, riesgo operativo/privacidad inverso 10%. Puntuar cada variable 1–5 después de evidencia; no asignar una nota falsa ahora.

| Ola | Entregable | Razón y dependencia | Responsable | Evidencia de salida |
|---|---|---|---|---|
| P0 · esta iteración | Estabilizar las nueve demos, contratos, demos y pruebas integradas; documentar límites | Credibilidad y evitar regresiones | Tech lead + QA + Product | Suite verde, sin defectos críticos, ejecución limpia |
| P1 · semanas 1–2 | Discovery en Reconix y CRM; Norte/Abasto como alternativa multisede | Tareas recurrentes medibles y pilotos operables sin API paga | Product + Daniel | 3 entrevistas por segmento, observar al menos un proceso por segmento, comparar sustitutos existentes, matriz de impacto respaldada |
| P2 · semanas 3–4 | Un piloto del problema mejor evidenciado | Evitar construir nueve MVP sin clientes | Product + UX + dev + QA | Baseline, muestras auditadas, 2 usuarios prueban sin instructor y sin pérdida de datos, decisión de continuar |
| P3 · semanas 5–8 (condicional) | MVP de una herramienta y respaldo/roles/auditoría | Sólo si se confirma recurrencia y voluntad de pagar | Tech lead + seguridad + Product | Pruebas reales, permisos, restauración y soporte; un piloto pagado si el cliente decide contratar |
| P4 · después de señales | Evolucionar Campo–Guardia desde piloto técnico a operativo si hay demanda; Norte–Abasto, Conteo u otra integración; Ruta/Órbita según demanda | Validar flujo genuino antes de centralizar | Producto + operaciones | Menos doble digitación, costos unitarios reales y validación de escalar |

**Discovery:** pedir al participante autorización para observar un ciclo representativo y registrar sólo mediciones agregadas; ¿cuándo fue la última vez que sucedió?, ¿cómo lo resuelve hoy?, ¿cuánto tiempo y dinero exige?, ¿qué errores no puede tolerar?, ¿qué tendría que pasar para cambiar? No conducir entrevistas con una solución decidida. Comparar con Excel, ERP actual y funciones ya contratadas; si la herramienta existente resuelve igual, descartar o reenfocar.

**Diseño del experimento:** mínimo dos negocios independientes por piloto, lotes adecuados a su operación; 20 casos sintéticos auditables por flujo financiero o inventario y al menos un lote autorizado desidentificado si es viable. Cronometrar mismo proceso manual y asistido, usar registros de errores, aclarar aprendizaje y diferencias de dificultad. Propuesta de umbral: 30% menos tiempo mediano, cero errores críticos (importes cruzados o datos perdidos), sin deterioro significativo de calidad y al menos un comprador dispuesto a pagar en condiciones reales. Un resultado pequeño no demuestra una mejora generalizable. Si no se alcanza: revisar causa, repetir una vez con ajuste específico o detener.

**Ficha por medición:** proyecto, versión/commit, fecha, negocio seudonimizado, tamaño de lote, método y unidad, tiempo manual, tiempo asistido, errores antes/después, limitaciones, responsable que verificó, decisión. Los informes publican datos sintéticos o agregados con permiso; no muestras privadas.

**Hipótesis de monetización (no tarifas validadas):** piloto de diagnóstico/configuración y entrenamiento (por ejemplo $150.000–$350.000 COP una vez); soporte y mejoras ligeras ($90.000–$300.000 COP/mes por negocio) o tarifa por sede/lote si refleja costo real. No cobrar por funcionalidades ausentes ni prometer resultados; antes confirmar presupuesto, margen después de soporte, costo de alojamiento/licencias, carga fiscal y alternativas. Patrón inicial sin gasto nuevo: Node, navegador/PWA, archivos y entorno existente; depender de ninguna cuenta/API paga. Planes gratuitos no garantizan capacidad comercial ni disponibilidad: verificar condiciones antes de ofrecer servicio y requerir aprobación para cualquier gasto o cambio de plan.

## 5. Equipo y proceso de entrega

- Product lead: mantiene hipótesis, priorización, entrevistas y go/no-go. No confunde compatibilidad técnica con demanda.
- UX y guion: una tarea principal por demo, etiquetas consistentes, estados vacíos, carga, error y éxito; guía accesible con teclado, móviles y exportación.
- Ingeniería: cambios aislados por módulo, validación compartida, contratos versionados, sin secretos; no reescribir estable por moda.
- QA: datos sintéticos/fixtures, pruebas independientes, regresión UI/API y fallos de dispositivo. Reportar qué no se probó y entorno exacto.
- Producción/seguridad: aprobar condiciones de despliegue, revisar licencias, restauración, permisos, aislamiento y observabilidad.
- Daniel: dueño del producto, decide mercado, pilotos, precios, presupuesto y publicación. Un mismo profesional puede cubrir múltiples roles; esta lista no afirma contratación.

Cada entrega tiene historia, criterio verificable, cambio pequeño, revisión cruzada, prueba, evidencia y actualización de [casos](CASOS.md). Las ramas de trabajo se prueban antes de integrar; el equipo no debe publicar datos personales ni credenciales. Un agente puede producir código o documentación, pero otro verifica los resultados; aprobación humana para gastos, contacto comercial y efecto irreversible.

## 6. Escalabilidad y calidad: puertas de producción

**Demo go/no-go:** desde instalación limpia con Node 24, ejecutar `npm ci`, `node --test tests/*.test.mjs`, `npm run build`, `npm start` y `node --test tests/smoke.mjs` (segunda terminal y URL local). Verificar los nueve guiones en navegador, dos tamaños de pantalla y teclado; PWA probar modo avión tras precarga; ver API en límites del contrato y datos de prueba. Registrar versión, plataforma, comandos, resultado, fallos pendientes. No afirmar disponible online sin comprobar la versión exacta publicada.

**Piloto go/no-go:** aprobación de finalidad y tipo de datos, privacidad, proceso de exportación y recuperación practicado, revisión humana en decisiones contables/compras/seguimientos, límites de volumen documentados; todos los casos críticos pasan y no hay fuga de datos ni pérdida silenciosa. Si el proceso exige trabajo compartido, bloqueo hasta permisos y almacenamiento apropiados.

**MVP/producción go/no-go (todos obligatorios antes de clientes):**
1. Autenticación real; autorización en servidor por organización/sede/rol, controles de acceso con pruebas de lectura/escritura cruzada y auditoría. Cifrado en tránsito y en reposo según datos, secretos fuera del repositorio; dependencias y alertas revisadas. No datos sensibles en logs.
2. Persistencia central donde corresponda, transacciones/consistencia, claves de idempotencia ante reintentos, historial inmutable de decisiones y estrategia de migración. Exportación portable, borrado/retención documentados y backup con restauración probada; objetivos a acordar con el negocio (propuesta inicial RPO ≤24 h, RTO ≤4 h, no prometerlos hasta demostrar).
3. Presupuestos de recursos y límites claros. Medir en entorno representativo: p95 de tiempo de respuesta <2 s para CRUD/API habitual (objetivo inicial), 99/100 operaciones ordinarias exitosas; lotes máximos se miden aparte con tiempo/consumo publicado; cargas largas asincrónicas con progreso, cancelación/reintento y límites. Held–Karp es exponencial, mantener máximo 12 destinos o cambiar a método aproximado explicado cuando exista demanda. Probar 1, 5 y 20 usuarios concurrentes antes de vender concurrencia.
4. Pruebas de contrato/importaciones, valores límite, fechas, montos, estados ambiguos, fallos de red/unidad/dispositivo y recuperaciones. Pruebas de regresión de los nueve flujos y accesibilidad por teclado, contraste y etiquetas; ningún defecto de pérdida de datos, acceso indebido o decisión financiera incorrecta abierta. Revisar privacidad y permisos de cualquier integración; integraciones de escritura requieren aprobación y reintentos seguros.
5. Observabilidad sin PII: ID de operación, versión, duración, error, métricas de tasa y alertas con responsable. Plan de recuperación/rollback, responsable de incidentes y horario de soporte comunicado. Registrar que monitoreo existe antes de prometer disponibilidad.
6. Desde negocio: medición repetible, al menos un cliente dispuesto a contratar, costos y condiciones confirmados, límites de soporte y datos acordados, no dependencia inadvertida de cuota gratuita. No activar suscripciones ni infraestructura pagada sin aprobación de Daniel.

**Regla de lanzamiento:** si falla una puerta crítica, continuar con demo sintética; no presentar como listo para producción, no usar datos sensibles ni publicar como garantía comercial. Un lanzamiento técnico no es prueba de producto-mercado. Un portafolio fuerte muestra qué funciona, qué no, cómo se probó y cuál sería el siguiente experimento.
