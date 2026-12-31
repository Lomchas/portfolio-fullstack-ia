# Conteo · Inventario físico ciego y ajuste revisable

**Tipo:** PWA móvil · **Versión documentada:** suite V6 · **Estado:** demostración funcional con catálogo ficticio.

[Demo Conteo](https://portfolio-fullstack-ia.vercel.app/lab/conteo/index.html) · [Código fuente](../../frontend_projects/01-crm-ventas-ia/public/lab/conteo/) · [Guion integrado](../CASOS.md)

## 1. Problema empresarial y alcance
El conteo manual en papel hace difícil distinguir una ausencia real de una referencia que todavía no se contó. Ver el saldo esperado antes de contar puede sesgar el resultado. Conteo permite contar por código, ocultar el saldo esperado, corregir cantidades y cerrar un corte con responsable y motivo. Es útil para tiendas y bodegas con cobertura irregular. No ajusta automáticamente un ERP ni reemplaza su contabilidad; las cantidades esperadas continúan hasta cargar un catálogo vigente.

**Actor:** auxiliar de inventario, responsable del cierre. **Entradas:** sede, catálogo de códigos/nombres/saldos, unidades encontradas. **Salidas:** avance, corte CSV, historial local, copia JSON y propuesta de ajuste de diferencias hacia Norte.

## 2. Arranque
Con Node.js 24 y npm desde raíz del repositorio:
```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```
Abre http://127.0.0.1:3000/lab/conteo/index.html o la demo HTTPS. Para offline espera la preparación de recursos en línea; la cámara usa BarcodeDetector y requiere permiso y compatibilidad. La alternativa es teclado/lector que escribe el código. No se exige instalar una aplicación de tienda.

## 3. Recorrido de un corte (30 → 27)
1. En un perfil de prueba, antes de sumar unidades, abre **Configurar sede e importar catálogo**. Escribe Bodega norte, descarga Plantilla CSV para confirmar formato o crea un archivo UTF-8:
```csv
codigo,producto,esperado
77001,Café de origen,30
```
Selecciona archivo y pulsa **Usar catálogo**; acepta la sustitución del catálogo ficticio. El historial de cortes cerrados se conserva. El catálogo tiene 1–500 referencias con código único (máximo 40 caracteres) y esperado entero no negativo (hasta seis dígitos).
2. Deja marcado **Conteo ciego**. Código 77001, Unidades encontradas 27, **Sumar al conteo**. Las cantidades se acumulan; no confundir pendiente con cero: escribir 0 y guardar identifica ausencia. Puedes deshacer la última entrada.
3. Desmarca Conteo ciego para ver esperado 30, real 27 y diferencia −3. Utiliza **Recontar** solo si hay error. **Revisar y cerrar** exige que todas las referencias estén contadas; confirma el responsable «Auditor ficticio» y motivo «30 recibidas, 3 separadas; 27 disponibles».
4. En el historial abre **CSV** del corte para conservar los valores finales y **Propuesta JSON v1 para Norte**. En [Norte](norte.md) importa esa propuesta, valida sede/producto exactos y saldo 30, selecciona la fila y confirma. Norte debe mostrar 27 y nuevo registro de ajuste; una segunda importación no vuelve a descontar. El reporte de Conteo permanece cerrado y no cambia los saldos esperados de un corte nuevo.
5. Descarga **Respaldo completo (JSON)**. Comprueba recuperación en perfil de ensayo con Validar y restaurar. Si el archivo pertenece a Campo o contiene eventos inválidos no debe sustituir el historial.

**Criterios de aceptación:** esconder saldos en modo ciego, cada línea aporta una cantidad registrada (incluido cero), diferencia −3, cierre con justificación y propuesta estable; reexportar el cierre genera el mismo sobre, no una orden de ajuste.

## 4. Modelo técnico e integración
```text
Catálogo CSV → inventario esperado → suma de eventos (ciego)
     → revisión/reconteo → cierre con filas y diferencia
     ├─ historial CSV / respaldo privado IndexedDB
     └─ inventory-adjustments v1 → Norte (solo propuesta)
```
- [app.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/conteo/app.mjs) gestiona eventos de catálogo, nueva referencia, entrada de conteo, deshacer y cierre. Registros `id,kind,time`; catálogo `site,items:[[code,product,expected]]`; conteo `code,qty`; cierre `site,owner,note,rows:[[code,product,expected,counted,delta]]`. El orden temporal reconstruye el saldo contado.
- [offline.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/offline.mjs), [sw.js](../../frontend_projects/01-crm-ventas-ia/public/lab/conteo/sw.js) y [manifest](../../frontend_projects/01-crm-ventas-ia/public/lab/conteo/manifest.webmanifest) proporcionan persistencia IndexedDB `dl-conteo` y acceso offline tras precarga. Los recursos y la base son distintos de Campo.
- [mobile-backup.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/mobile-backup.mjs) comprueba formato, IDs únicos, marcas temporales, pertenencia de cierres a sede, consistencia de filas/totales y reconstrucción de eventos. Si falla conserva la base original. Límite del archivo 32 MiB/10.000 registros.
- [mobile-handoff.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/mobile-handoff.mjs) genera sobre `schemaVersion:1,kind:"inventory-adjustments",source:"conteo"` para corte cerrado. Registro `id=closureId+":"+índice,closureId,siteId,sku,product,expected,counted,delta`. Solo filas con diferencia; excluye responsable y nota. El ID/fecha de sobre son estables para el cierre. No permite exportar corte activo.

## 5. Seguridad y pruebas
El historial reside en navegador local; los nombres de usuario no autentican ni constituyen firma de auditoría. JSON/CSV no cifrados: guárdalos de forma privada. Una transacción IndexedDB compara la versión del historial leído antes de cualquier escritura; otra pestaña que haya cambiado registros genera error. Revisa y confirma manualmente en la pantalla actualizada. No operes dos dispositivos sobre una misma sede esperando sincronización.

Desde CRM:
```sh
node --test tests/mobile-backup.test.mjs tests/mobile-concurrency.test.mjs tests/mobile-handoff.test.mjs tests/v3-vertical.test.mjs
```
La prueba vertical verifica 30→27, ID estable, no mutación del productor, ajuste explícito, conflicto y repetición en Norte. Verificación manual adicional: recuento del fixture inicial 77001=15, 77002=12, 77003=24; al recontar 77001 a 16 la diferencia se elimina. Abre dos pestañas y registra desde A; intenta escribir desde B con historial antiguo; debe recuperar y solicitar revisión. Para restaurar, la UI lee el estado vigente y confirma la cantidad que va a sustituir: solo un cambio concurrente posterior a esa lectura bloquea la transacción. Después prueba offline en teléfono físico; la disponibilidad real Safari/Android y lector no se certifican por tests de contrato. [QA del release](../QA_RELEASE.md).

**Fallos:** código desconocido → revisar catálogo; no permite sustituirlo → terminar/cerrar conteo primero; empate de marcas temporales o sede inconsistente en copia → no editar ni borrar silenciosamente: conserva original y reconcilia con responsable; cámara no disponible → usa teclado.

## 6. Evolución empresarial
Demuestra PWA móvil, eventos locales, cálculos reconciliables, manejo de errores, privacidad, contratos idempotentes y separación de responsabilidades. Para cliente real: identidad, sincronización/colas, lado servidor de control stock/revisión, lector de código probado, aceptación por sede, backup cifrado y reporte de diferencias conciliado con ERP. Medir duración por SKU, porcentaje de referencias sin contar y diferencias encontradas, antes/después de un piloto real. El piloto empresarial independiente existe, pero no es sincronización de esta aplicación.
