# Móvil

Abre cada aplicación por HTTPS, espera el indicador de disponibilidad y añádela a la pantalla de inicio desde el navegador. Recarga sin red. Cada PWA tiene su propio manifiesto, caché y base IndexedDB. Las fotos y los registros son locales. Borrar los datos del navegador elimina el historial. No hay sincronización en la nube.

## Respaldo y recuperación

Las dos PWA descargan un **JSON privado versionado**, con historial completo y fotos comprimidas de Campo. Guarda el respaldo fuera del dispositivo; no está cifrado. En la misma aplicación, selecciona el archivo, valida y confirma restauración. La sustitución se conserva únicamente si completa una sola transacción de IndexedDB. Un archivo de la otra aplicación, IDs duplicados, operaciones inconsistentes o formato inválido se rechazan antes de escribir. Máximo 32 MB y 10.000 registros por respaldo; exporta regularmente.

Las actualizaciones del service worker instaladas quedan pendientes hasta que cierres las pestañas antiguas; no dependas de la red para abrir el paquete de archivos ya almacenado. Comprueba el indicador de acceso offline, cierra y vuelve a abrir la PWA. No se trata de sincronización con otros dispositivos. Las mutaciones de ambas PWA comparan el historial leído con el actual dentro de una transacción de escritura IndexedDB. Si otra pestaña ya modificó el estado, se cancela la operación obsoleta y se refresca el historial: vuelve a revisar y confirma manualmente; nunca se reaplica automáticamente. No es sincronización entre dispositivos ni control de acceso. Para que todas las pestañas compartan esta protección, actualiza la PWA, cierra todas las ventanas antiguas y abre de nuevo (caché v5). Antes de cambiar de dispositivo, exporta y cierra la actual. Conteo rechaza un respaldo con eventos que comparten la misma marca temporal o con cierres atribuidos a una sede distinta al catálogo activo. Si aparece un error por colisión, conserva el respaldo original y la base local; revisa los movimientos con el responsable del inventario. Nunca se reordenan empates ni se corrigen sedes automáticamente. No borres datos del sitio para resolver el error.

## Campo

[Guía independiente de Campo: instalación, recorrido, contrato y pruebas](../docs/proyectos/campo.md)


[Demo](https://portfolio-fullstack-ia.vercel.app/lab/campo/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/campo)

Inspecciones de recepción con evidencia. Marca un hallazgo y verifica que se exijan observación, acción y responsable. Guarda una fotografía de prueba. Pasa los pendientes a Guardia por CSV (compatibilidad) o **JSON v1 para Guardia**. El JSON versionado sólo incluye ID de hallazgo abierto, tipo calidad, prioridad, minutos de antigüedad a la fecha de extracción y equipo Calidad. No incluye fotos, sede, lote, observaciones, nombres, acciones ni contenido privado. El archivo se genera con el estado local al exportar y se descarga explícitamente; Guardia debe revisar/importar y no sincroniza automáticamente. Registra en Campo la evidencia del cierre.

## Conteo

[Guía independiente de Conteo: instalación, corte, integración y pruebas](../docs/proyectos/conteo.md)


[Demo](https://portfolio-fullstack-ia.vercel.app/lab/conteo/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/conteo)

Inventario físico con cierre y control de diferencias. Prueba los códigos 77001, 77002 y 77003. Registra un cero y una diferencia, desmarca el modo ciego, verifica con un reconteo y cierra el corte. El escáner necesita BarcodeDetector y permiso de cámara. Se admite teclado o lector externo.

En un corte cerrado con diferencias, usa **Propuesta JSON v1 para Norte**. El archivo versionado incluye sólo discrepancias con ID estable por cierre/fila, ID del cierre, sede exacta, código SKU, nombre exacto, esperado, contado y delta. No envía responsable ni nota. Una reexportación del mismo cierre es idéntica. Ningún corte activo ni fila sin diferencia se exporta. Revisa el mapeo exacto de sede y producto, saldo esperado y cantidades en Norte; no se modifican existencias al descargar. El archivo puede contener nombres comerciales: conservar en ámbito local/autorizado.

## Concurrencia y pruebas

Desde `frontend_projects/01-crm-ventas-ia` ejecuta:

```sh
node --test tests/mobile-backup.test.mjs tests/mobile-concurrency.test.mjs tests/mobile-handoff.test.mjs
```

Las pruebas de concurrencia simulan la serialización de transacciones; no sustituyen IndexedDB en navegador. Con servidor local o HTTPS, abre dos pestañas de la versión v5 en el mismo perfil:

- Campo: crea un caso, refresca ambas pestañas; cierra en A, intenta eliminar o cerrar desde B sin recargar. Debe mostrar el conflicto y conservar el cierre.
- Conteo: en A/B con mismo catálogo, cuenta un SKU en A y luego otro desde B sin recargar. B debe recuperar el historial y exigir que revises y repitas manualmente. No duplicar timestamps ni cantidades. Repite durante un cierre.
- Respaldo: prepara restauración y confirma después de una mutación en la otra pestaña; la copia nueva no debe reemplazar la modificación concurrente. No restaures datos reales durante la prueba.
- Verifica uso offline tras precarga, permiso cámara denegado y teclado, exportación/restore, actualización SW v4→v5 con datos conservados. Ensaya Safari iOS y Chromium Android físicos antes de declarar la PWA aceptada en plataformas móviles.

Pendientes para uso empresarial: identidad y permisos reales por sede, sincronización entre dispositivos con conflicto explícito, custodia de fotografías, política de retención y backup gestionado. El piloto Campo→Guardia centralizado es separado y no sincroniza estas bases. Las pruebas de modelo no acreditan aceptación de navegador físico ni producción.

<details><summary>Plan original y convenciones anteriores</summary>

# Mobile Projects (Expo / React Native — build con EAS)

> El móvil NO se despliega en Vercel. Se versiona aquí y se compila con `eas build`.

## Reglas:
1. Una carpeta por app: `01-fuerza-ventas-app`
2. Cada app es un proyecto Expo independiente (`npx create-expo-app`).

## Próximo:
- [ ] `01-fuerza-ventas-app` — catálogo offline + pedidos + sync

</details>
