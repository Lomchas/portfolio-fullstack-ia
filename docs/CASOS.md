# Guion de aceptación: nueve herramientas y piloto empresarial local

[Resumen](../README.md) · [QA de release](QA_RELEASE.md) · [Producto](PRODUCTO.md) · [Seguridad](RELEASE_SECURITY.md)

Este recorrido usa datos sintéticos. Abre una sesión de navegador nueva, guarda los archivos de ensayo de forma local y usa el checkout integrado en localhost. Los enlaces identifican las demos previas, no prueban que el candidato se haya publicado. Cada paso es un **resultado esperado**, no una certificación de pruebas realizadas. Anota el SHA ejecutado y el resultado siguiendo QA_RELEASE.

## 1. [Norte](https://portfolio-fullstack-ia.vercel.app/lab/norte/index.html) · Cubrir faltantes sin comprar

Una cafetería cuenta con excedente en una tienda y pedidos pendientes en otra.

1. La muestra original tiene 123 faltantes, capacidad de 65 y margen potencial $303.900 COP. Reduce capacidad y comprueba que no se superan las unidades disponibles y que ningún traslado crea faltantes en origen.
2. Confirma el plan una sola vez; revisa Historial y saldo por tienda, recarga y descarga movimientos. Una repetición o plan de revisión desactualizada no debe duplicar movimientos.
3. Usa **Cargar inventario**: descarga la plantilla, configura tres sedes y costos simétricos, margen, stock y demanda diaria. Exporta inventario CSV, vuelve a importarlo y comprueba valores; los duplicados e inconsistencias deben rechazarse.
4. Sustituir inventario reinicia historial con confirmación; exporta antes. Hasta 500 referencias, costos por unidad y tres sedes. Margen recuperable no significa venta ni ganancia real garantizada.

## 2. [Órbita](https://portfolio-fullstack-ia.vercel.app/lab/orbita/index.html) · Resolver cruces de agenda

1. En la muestra cambia el responsable de **Adecuar la red**; los dos conflictos de asignación de Mario pasan a cero.
2. Agrega duración a actividad crítica y compara fecha final/holgura. Marca solo lunes a viernes; ingresa una fecha no laborable dentro del proyecto y compara fechas. No se importan automáticamente festivos nacionales.
3. Intenta dependencia circular o inexistente: se conserva el plan válido. Edita una tarea, usa Deshacer y compara.
4. Exporta CSV y Plan JSON; importa el JSON y recarga para comprobar plan, calendario y configuración. La importación sustituye el escenario y admite deshacer; guarda copia previa. Hasta 80 tareas. El modelo detecta cruces de responsables, no decide automáticamente reasignaciones.

## 3. [Reconix](https://portfolio-fullstack-ia.vercel.app/lab/reconix/index.html) · Investigar un cobro duplicado

1. La muestra concilia tres de cinco movimientos bancarios. B02 por $450.000 tiene dos candidatos L02 y L03: no debe aceptarse automáticamente.
2. Revisa, elige L02 y justifica «Comprobante de caja 247». Cuatro cruces confirmados, L03 pendiente en libro y B04 sin asiento. Si otro movimiento pierde candidatos por asignación anterior, distingue asiento ocupado de ausente; no autoacepta por reducción de candidatos.
3. Deshaz la decisión y comprueba que L02 queda disponible. Contrasta totales firmados: banco y libro por separado deben igualar conciliado más pendiente. Descarga informe y registro JSON.
4. CSV: ID único, fecha AAAA-MM-DD, referencia, pesos enteros con signo. Hasta 1.000 filas por lado; tolerancia 0–7 días. El trabajo de navegador se descarta al recargar. No escribe en Siigo ni mueve dinero. `/api/v1/reconix` POST JSON (bank, ledger, days, decisions); GET metadatos. Ver [contrato backend](../backend_projects/README.md), límite HTTP 192 KiB.

## 4. [Ruta](https://portfolio-fullstack-ia.vercel.app/lab/ruta/index.html) · Preparar despacho

1. En **Cargar paradas y distancias**, importa nombre, latitud y longitud. Primera fila base; hasta 12 destinos. Descarga matriz y completa costos dirigidos, diagonal cero, mismo orden. Dos puntos con ida 8 km y regreso 10 km deben dar 18 km circuito y 8 km abierto.
2. Define hora de salida, velocidad y minutos de servicio. Comprueba orden, atención en destinos y no al regresar a base; un itinerario tarde en la noche puede cruzar medianoche.
3. Descarga Hoja CSV o imprime. **Datos API** exporta JSON reproducible por POST `/api/v1/ruta` (stops, roundTrip, matrixKm, schedule opcional). GET metadatos. Límite HTTP 192 KiB.
4. Held–Karp minimiza la distancia con los datos proporcionados. Sin matriz utiliza geodesia aproximada; no da navegación, tráfico, ventanas reales ni tiempos garantizados.

## 5. [Campo](https://portfolio-fullstack-ia.vercel.app/lab/campo/index.html) · Verificar recepción offline

1. Indica muelle, lote CAFE-037 y receptor ficticio. Evalúa cinco puntos, marca hallazgo en Sellado; registra tres bolsas abiertas, acción de aislar, asignado y prioridad alta. Añade foto JPEG de ensayo (opcional).
2. Guarda; descarga **CSV para Guardia** antes del cierre. Contiene solo ID, categoría, prioridad, antigüedad y estado, sin nombres, fotos ni descripción.
3. Tras simular el reemplazo, abre el caso, registra quién verifica y resultado. No debe cerrarse sin prueba textual válida.
4. En Respaldo completo descarga JSON, que sí contiene fotos e historial. En un perfil de prueba restaura el JSON; confirma sustitución únicamente después de verificar el respaldo. Un archivo de Conteo o datos alterados debe rechazarse conservando el registro local.
5. Espera que se prepare la PWA con conexión, recarga sin red, revisa y registra una inspección. Actualiza service worker cerrando pestañas antiguas. Una sola instancia por dispositivo; no sincroniza con piloto empresarial. No borrar datos del sitio.

## 6. [Conteo](https://portfolio-fullstack-ia.vercel.app/lab/conteo/index.html) · Auditar existencias sin sesgo

1. Registra 77001=15, 77002=12, 77003=24. El modo ciego oculta saldos esperados. Revisar y cerrar muestra una unidad faltante del primero; Recontar a 16 elimina la diferencia.
2. Confirma cierre con responsable y motivo si quedan diferencias. El cierre inicia otro conteo y conserva el historial. Descarga CSV de corte.
3. Para otra sede importa antes de contar un catálogo codigo, producto, esperado (máx. 500). El escáner depende de BarcodeDetector/cámara; también funciona teclado.
4. Descarga respaldo JSON, restaura en otro perfil de prueba y verifica historial. Cambiar sede de un cierre, repetir marcas temporales o alterar totales debe provocar rechazo, sin modificar la copia local. Conservar respaldo original ante conflicto; no corregir silenciosamente ni operar en múltiples pestañas.
5. Tras precarga online, recarga en modo avión y comprueba persistencia. IndexedDB es local, JSON no cifrado y exportaciones CSV no contienen las fotos de Campo. No equivale a sincronización empresarial.

## 7. [Guardia](https://portfolio-fullstack-ia.vercel.app/lab/guardia/index.html) · Entregar turno

1. Muestra inicial: cinco abiertos, dos vencidos y uno preventivo. Cambia minutos por prioridad/hora de aviso y compara clasificación.
2. Importa el CSV de pendientes de Campo, filtra Calidad, asigna responsable y exporta turno. Usa el ID para encontrar el hallazgo original; no sincroniza automáticamente el cierre.
3. Guarda sesión JSON con asignaciones y parámetros. Recarga y retoma la sesión; prueba el JSON en Abasto y verifica rechazo. Los datos siguen siendo fotografía de captura, no reloj vivo.
4. Para otra fuente: ticket, tipo, prioridad, minutos, estado. Identificadores contradictorios invalidan lote; duplicados idénticos se omiten; se excluyen cerrados. Prueba CLI con `--policy 90,240,960` según [guía](../automation_ai_projects/README.md). El resumen guarda hashes y conteos; no envía avisos.

## 8. [Abasto](https://portfolio-fullstack-ia.vercel.app/lab/abasto/index.html) · Reponer con presupuesto limitado

1. Ejemplo propone $1.347.000 con tope $1.200.000: descarga bloqueada por $147.000 de exceso.
2. Prioriza por cobertura y verifica paquetes completos, costos y total ≤ tope. Revisa referencias bajo objetivo y ajusta paquetes; descarga propuestas por proveedor.
3. CSV: SKU, proveedor, stock, tránsito, plazo, empaque, siete ventas diarias antigua→reciente y precio opcional. Guarda sesión JSON y restaura precios, paquetes y presupuesto después de recarga.
4. CLI con `--budget 1200000` necesita CSV con precio. Comprueba salida, resumen y hashes; una entrada inválida no reemplaza la salida anterior. La demanda ponderada usa pesos 1–7; no estima estacionalidad, fletes ni impuestos, supone tránsito puntual. Propuesta para aprobación humana, no orden de compra.

Guardia/Abasto admiten CSV UTF-8 simple con punto y coma, sin comillas, hasta 2.000 filas o 500 KB. Consulta la [guía CLI](../automation_ai_projects/README.md) para opciones y límites.

## 9. [CRM](https://portfolio-fullstack-ia.vercel.app/) · Seguimiento comercial con datos ficticios

1. Crea lead de Empresa Alfa con contacto y valor COP ficticios; mueve entre etapas, busca por nombre/tag y recarga. Comprueba total y etapa correctos.
2. Registra llamada, tarea y fecha de seguimiento próxima. Revisa sugerencia y Reportes; una tarea futura no debe aparecer como vencida solo porque fue creada antes. Fecha de cierre comercial vigente hasta el fin de su día local; leads cerrados no requieren seguimiento.
3. Prueba rol vendedor frente al administrador y muestra el filtro de leads. No es control de acceso real. Revisa cotizaciones, generación PDF y actividades.
4. El asistente usa puntuación heurística local y plantillas; no utiliza servicio generativo externo ni envía correos/WhatsApp. Verifica los archivos exportados con datos inventados antes de compartir.

## 10. Campo → Guardia empresarial · Piloto centralizado, local y separado

No enviar datos de la PWA a este piloto automáticamente: sus modelos y persistencia son separados. Inicia desde `enterprise_platform`:

```sh
python3 server.py seed --db pilot.sqlite
python3 server.py serve --db pilot.sqlite
```

1. En `http://127.0.0.1:8090/` entra con token demo-a/operator emitido por la semilla. Elige dock-1, categoría Calidad, prioridad Alta y hora de detección inventada. Registra hallazgo y comprueba que aparece una única incidencia abierta.
2. Entra con supervisor demo-a y asigna al actor operator, misma sede (`assigned`, versión 2); todavía no se puede verificar. Entra como operator asignado y pulsa **Declarar corrección** tras simular que la realizó (`corrected`, versión 3). El filtro Corregidos · por verificar y su contador deben reflejarlo; muestra `corrector` y `correctedAt` del servidor. Vuelve como supervisor distinto del corrector y pulsa **Verificar corrección** (`closed`, versión 4). No reasignar después de declarar ni verificar la propia corrección, aunque el corrector tenga rol supervisor. Un auditor puede leer el historial, no mutar; un operario no asigna ni verifica. Deben aparecer cuatro eventos, no dos o tres, para un caso nuevo completo.
3. Cambia a demo-b y a other-site de demo-a; comprueba que no se revela ID fuera de ámbito. Usa API con autorización bearer y claves idempotentes para repetir idéntico POST sin duplicar incidencia. Declarar usa POST `/api/v1/findings/{id}/correct` con `{version:2,result:"corrected"}`, verificar usa POST `/api/v1/findings/{id}/verify` con `{version:3,result:"corrected"}`. Clave con cuerpo distinto o revisión anterior genera 409; actor no autorizado 403. En **Ver auditoría** como supervisor o auditor comprueba cada transición con versión, actor, fecha y evento; no mostrar el token. Ver [contratos y pasos HTTP](../enterprise_platform/README.md).
4. Si la respuesta se pierde, la UI permite **Reintentar exactamente**, conservando UUID, cuerpo y clave. Las operaciones pendientes y el token viven en memoria; recargar los elimina. Conflicto exige actualizar listado antes de enviar otra acción. Esto no es una cola offline.
5. Consulta `detectedAt` (hora declarada del cliente) y `receivedAt` (recepción UTC asignada por servidor, inmutable). La bandeja muestra páginas de 50 registros ordenados por activos antes de cerrados, prioridad (crítica→baja), estado, recepción descendente e ID ascendente; un crítico antiguo no queda oculto detrás de casos leves recientes. Filtra estado, sede, prioridad y categoría; el servidor devuelve totales de todo el ámbito autorizado bajo los filtros, no sólo de la página. Usa Página siguiente y Primera página; el cambio de filtro, actualización o comando confirmado reinicia el listado. Para API, `limit` 1–200 (predeterminado 200), `nextCursor` nulo indica fin; un cursor manipulado, de otro ámbito/filtro o ya inválido tras reiniciar recibe 400 y se vuelve a consultar desde el inicio. En datos estáticos el orden evita duplicados; en datos vivos cambios concurrentes pueden omitir/repetir registros entre páginas. No es un snapshot global ni un reporte masivo; si falla actualización, los KPI se muestran desconocidos y nuevas mutaciones permanecen bloqueadas hasta recuperar revisión.
6. Reinicia conservando la base; verifica incidencia y bitácora. Con base activa de prueba, realiza respaldo y recuperación **en archivo nuevo**:

```sh
python3 server.py backup --db pilot.sqlite --output snap.sqlite
python3 server.py restore --db snap.sqlite --output restored.sqlite
python3 server.py serve --db restored.sqlite --port 8091
```

El comando usa SQLite backup para incluir datos confirmados en WAL, valida integridad/esquema/foreign keys y rechaza sobrescribir destino. En puerto 8091 comprueba el mismo registro/auditoría con token de la copia. Guarda bases solo localmente, nunca en Git; backups no cifrados. Los cambios posteriores al snapshot no se recuperan. La versión v3 no inicia ni modifica una base antigua. Detén escrituras y migra explícitamente a otra copia: `python3 server.py migrate --db pilot-v2.sqlite --output pilot-v3.sqlite`; comprueba historial, integridad y roles en la copia antes de servirla. Admite v0/v1 si existe auditoría de reporte para reconstruir receivedAt; si falta, se cancela sin modificar origen. Los cierres históricos quedan con corrector/correctedAt nulos y los replays idempotentes antiguos conservan respuesta original. No afirma hora real de detección, calidad física de corrección ni SLA.

El piloto controla empresa, rol y sede en servidor, revisión e idempotencia, y escribe agregado/bitácora en una transacción. No es prueba de identidad productiva ni inmutabilidad frente al administrador del archivo, no soporta fotos, datos de clientes, colas distribuidas, ni sincronización offline empresarial. PostgreSQL/RLS, OIDC, TLS, revocación, backup externo cifrado y escalamiento son pendientes. No exponer a Internet ni desplegar en Vercel.

## Cierre de aceptación

Ejecuta las suites de [README](../README.md), guarda evidencias de navegación de los nueve módulos, smoke API, CLI y piloto en el SHA exacto. Comprueba especialmente exports, inputs inválidos, aislamientos, integridad y recuperación. No confundir resultados unitarios con aprobación visual o empresarial. Solo promover tras [gates QA](QA_RELEASE.md) y [seguridad](RELEASE_SECURITY.md), con autorización del propietario. Para un piloto comercial real hacen falta condiciones de privacidad, identidad y operación acordadas y resultados medidos contra línea base.
