# Campo ↔ Guardia · Interfaz del piloto local

Cliente sin dependencias, servido por el mismo proceso que la API en `http://127.0.0.1:8090/`. No abrir a Internet. Sólo datos sintéticos; no es una interfaz de producción.

## Acceso y flujo
1. Arranca el servicio local según sus instrucciones y copia el token generado para el operador de demo-a. Pégalo en la pantalla inicial (no en la URL). El token sólo vive en memoria del cliente; al cerrar sesión o recargar hay que entrar de nuevo.
2. Registra un hallazgo en dock-1 con categoría, prioridad y hora de detección. El registro debe aparecer una vez en Guardia y sumar un abierto.
3. Cierra sesión y entra con supervisor de demo-a. Asigna el hallazgo al actor operator en la misma sede. Verifica la corrección tras autorización humana; el caso debe pasar a verificado.
4. Accede como auditor: puede consultar pero no registra, asigna ni verifica. El actor other-site sólo ve el ámbito autorizado de su sede. Cambiar a demo-b no debe mostrar datos de demo-a.
5. Si una operación queda sin confirmación, usa Reintentar exactamente; conserva UUID, clave de idempotencia y cuerpo. Los conflictos 409/412 recuperan las revisiones; si el listado no se pudo recuperar se bloquea el envío hasta Actualizar. No reaplicar una operación de revisión anterior. Las respuestas del backend son autoridad.
6. Si el servidor limita resultados, los totales reflejan sólo el listado visible y se indica su truncamiento.

## Pruebas
```sh
node --test enterprise_platform/web/client.test.mjs enterprise_platform/web/app.test.mjs
```
Los tests del cliente aíslan el contrato HTTP (fetch simulado); los tests del estado y del DOM mínimo ejercitan los manejadores reales de login, doble envío, reintento idéntico, pérdida de actualización, descarte y logout frente a una respuesta tardía. Un error de actualización deja las mutaciones bloqueadas hasta recuperar el listado. Las regiones de estado y error permanecen en el DOM. No sustituyen las pruebas de servidor, navegador real, lector de pantalla ni E2E. Prueba manual: repetir los pasos previos desde /, probar 2 ventanas supervisoras y revisar el conflicto tras asignar el mismo registro; simular pérdida de conexión y recuperar; probar teclado, foco, lectura de errores y pantalla estrecha. No persiste token, registros ni operaciones pendientes al recargar; esa limitación es intencional para esta fase de piloto y no es una solución offline.

El frontend nunca envía tenantId ni confía en roles para autorizar: los permisos y el aislamiento deben ser impuestos por la API. Sin servicios de pago.
