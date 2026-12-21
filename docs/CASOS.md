# Ocho casos para probar con datos propios

[Ver el portafolio](https://portfolio-daniellosada.vercel.app/web-portfolio) · [Código y pruebas](../README.md)

Las cifras de los ejemplos son ficticias. Para una prueba rápida abre cada aplicación con un perfil de navegador nuevo. Para ensayar con archivos, usa CSV en UTF-8. Descarga tus resultados antes de sustituir un lote. Haz la primera prueba con datos sintéticos.

## 1. [Norte](https://portfolio-fullstack-ia.vercel.app/lab/norte/index.html) · Cubrir faltantes sin comprar

Una cafetería tiene producto disponible en una tienda y pedidos pendientes en otra. ¿Qué conviene mover si caben 65 unidades en el vehículo?

1. En el ejemplo inicial verás 123 unidades faltantes. El plan cubre 65 y estima $303.900 COP de margen recuperable si se vende lo trasladado.
2. Reduce la capacidad y revisa qué productos se conservan en el plan. Se prioriza el margen unitario menos el costo del trayecto, respetando el excedente de origen.
3. Confirma el plan y abre Historial después de recargar. Revisa el saldo por tienda y descarga los movimientos.
4. Para otro negocio elige **Cargar inventario**. Descarga la plantilla, configura tres sedes y tres costos de traslado simétricos. Ingresa margen, stock y demanda de un día para cada producto. Hasta 500 productos.

Los movimientos afectan el inventario local. El modelo asume costos por unidad y demanda de un día. Reemplazar el inventario inicia un historial nuevo.

## 2. [Órbita](https://portfolio-fullstack-ia.vercel.app/lab/orbita/index.html) · Evitar una doble asignación

Una tienda necesita instalar mobiliario y red antes de abrir. Mario está asignado a ambas tareas en fechas que se cruzan.

1. Abre **Adecuar la red** y cambia el responsable a otra persona disponible. Al guardar, el contador de tareas en conflicto baja de dos a cero.
2. Aumenta la duración de una actividad crítica. Compara la fecha de entrega y los días de margen frente al plazo. Activa o desactiva los fines de semana.
3. Exporta el cronograma CSV para el equipo y el JSON para continuar editando. Para comenzar desde cero usa **Nuevo plan**.

La ruta crítica considera las dependencias y duraciones. La disponibilidad se comprueba aparte. El responsable decide cómo resolver un cruce. El calendario semanal no descuenta festivos. Máximo 80 tareas.

## 3. [Reconix](https://portfolio-fullstack-ia.vercel.app/lab/reconix/index.html) · Investigar un cobro duplicado

En un cierre de caja, B02 por $450.000 tiene dos posibles asientos en el libro. Aceptar el primero ocultaría una posible duplicidad.

1. La muestra confirma automáticamente tres de cinco movimientos bancarios. En B02 pulsa **Revisar** y compara L02 con L03.
2. Para el ejercicio elige L02 y escribe «Comprobante de caja 247». Se confirman cuatro cruces. L03 sigue pendiente en el libro y B04 sigue sin asiento.
3. Descarga el informe y el registro JSON. Deshaz la selección para comprobar que el asiento queda disponible.
4. Para tus CSV asigna identificador único, fecha AAAA-MM-DD, referencia y valor en pesos enteros con signo. Hasta 1.000 filas por lado. Ajusta la tolerancia entre cero y siete días.

Se cruza uno a uno por referencia normalizada, importe exacto y fecha. No se contabilizan pagos ni se escribe en Siigo. Los archivos y decisiones en pantalla se descartan al recargar. La [API de conciliación](https://portfolio-fullstack-ia.vercel.app/api/v1/reconix) acepta JSON con bank, ledger, days y decisions.

## 4. [Ruta](https://portfolio-fullstack-ia.vercel.app/lab/ruta/index.html) · Entregar una hoja de despacho

Un conductor sale de bodega y debe terminar en la última entrega o regresar a la base. Una calle de un solo sentido puede hacer que el camino de regreso sea más largo.

1. Abre **Cargar paradas y distancias**. Importa nombre, latitud y longitud en ese orden. La primera parada es la base, seguida de hasta 12 destinos.
2. Descarga la matriz y completa los kilómetros desde cada fila hacia cada columna, con cero en la diagonal. Conserva el orden y los nombres. Con dos puntos, 8 km de ida y 10 de vuelta, el circuito debe sumar 18 km.
3. Define hora de salida, velocidad y minutos de atención. Calcula el recorrido, compara con el orden de entrada y exporta la hoja CSV o imprime.

El algoritmo Held–Karp minimiza la distancia para un vehículo bajo los costos proporcionados. Sin matriz usa línea recta. El esquema no da indicaciones de giro y las horas son estimaciones sin tráfico. La [API de rutas](https://portfolio-fullstack-ia.vercel.app/api/v1/ruta) admite stops, roundTrip y matrixKm.

## 5. [Campo](https://portfolio-fullstack-ia.vercel.app/lab/campo/index.html) · Verificar una corrección en recepción

1. Indica el muelle, el lote CAFE-037 y el nombre de quien recibe. Evalúa los cinco puntos y marca **Hallazgo** en Sellado.
2. Describe tres bolsas abiertas, indica que deben aislarse y asigna la corrección a una persona. Elige la prioridad alta y, si quieres, añade una foto de prueba.
3. Guarda y descarga **CSV para Guardia** antes del cierre. El archivo comparte el ID y la clasificación del pendiente. Omite fotos, nombres y descripción.
4. Tras recibir el reemplazo, abre la verificación. Registra quién comprobó las bolsas y el resultado. El caso pasa a corregido y sale de los pendientes.

## 6. [Conteo](https://portfolio-fullstack-ia.vercel.app/lab/conteo/index.html) · Auditar existencias sin sesgar el conteo

1. Prueba los códigos 77001, 77002 y 77003 con 15, 12 y 24 unidades. El modo ciego oculta los saldos esperados.
2. Pulsa **Revisar y cerrar**. El primer producto muestra una unidad faltante. Usa **Recontar** y escribe el total verificado. Si era 16, la diferencia desaparece.
3. Confirma el cierre con responsable y, si quedan diferencias, explica el motivo. Descarga la copia histórica antes de limpiar el dispositivo.
4. Para otra sede carga un catálogo con codigo, producto y esperado antes del primer movimiento. Máximo 500 filas por importación. La cámara requiere permiso y BarcodeDetector. También funciona con teclado.

Campo y Conteo son aplicaciones web instalables. Primero espera el aviso de disponibilidad con conexión. Luego prueba una recarga en modo avión. Los registros se guardan en IndexedDB por navegador y dispositivo. Borrar los datos del sitio elimina la copia local. La exportación CSV no incluye los archivos de imagen.

## 7. [Guardia](https://portfolio-fullstack-ia.vercel.app/lab/guardia/index.html) · Entregar un turno sin duplicar incidentes

1. La muestra deja cinco casos abiertos, dos vencidos y uno en aviso preventivo. Cambia los minutos de respuesta por prioridad y las horas de aviso.
2. Importa el CSV de pendientes de Campo. Filtra por **Calidad**, asigna un responsable y descarga el turno. El ID sirve para buscar el hallazgo en Campo.
3. Para otra fuente usa ticket, tipo, prioridad, minutos y estado. Los minutos expresan antigüedad en el momento de extracción. Los registros cerrados se excluyen y los identificadores con valores contradictorios detienen el lote.

La cola es una fotografía del archivo importado. Exporta antes de recargar. La asignación se hace en la sesión y el cierre se registra en Campo. No hay sincronización automática ni envío de mensajes.

## 8. [Abasto](https://portfolio-fullstack-ia.vercel.app/lab/abasto/index.html) · Comprar con presupuesto limitado

1. El ejemplo propone $1.347.000 COP frente a un presupuesto de $1.200.000. La descarga se bloquea por el exceso de $147.000.
2. Pulsa **Priorizar por cobertura**. Se asignan paquetes enteros, comenzando por las referencias con menos días de inventario. Revisa los productos bajo objetivo, ajusta paquetes y descarga un CSV por proveedor.
3. Para tus datos usa la plantilla con SKU, proveedor, stock, tránsito, plazo en días, empaque y siete ventas diarias separadas por comas de la más antigua a la reciente. Puedes añadir la columna precio al final o introducir el costo unitario en la tabla.

La demanda usa pesos de 1 a 7. Se proyecta durante el plazo más la reserva y se descuenta el stock y el tránsito. La regla de prioridad supone que el tránsito llega a tiempo. El tope considera mercancía, sin fletes ni impuestos adicionales. Cada archivo es una propuesta para aprobación humana.

## Alcance del piloto

Guardia y Abasto admiten hasta 2.000 filas en CSV simple separado por punto y coma, sin comillas. El [ejecutor de lotes](../automation_ai_projects/README.md) permite automatizar el cálculo inicial desde Node.js. Los controles interactivos se aplican en la web.

Las herramientas permiten ensayos individuales. Para operar entre equipos con información sensible hacen falta autenticación, permisos por sede, persistencia central, copias de seguridad y una política de retención. Las API públicas son independientes de la importación local. Utiliza datos sintéticos al probarlas.
