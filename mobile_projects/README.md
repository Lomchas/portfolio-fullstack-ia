# Móvil

Abre cada aplicación por HTTPS, espera el indicador de disponibilidad y añádela a la pantalla de inicio desde el navegador. Recarga sin red. Cada PWA tiene su propio manifiesto, caché y base IndexedDB. Las fotos y los registros son locales. Borrar los datos del navegador elimina el historial. No hay sincronización en la nube.

## Respaldo y recuperación

Las dos PWA descargan un **JSON privado versionado**, con historial completo y fotos comprimidas de Campo. Guarda el respaldo fuera del dispositivo; no está cifrado. En la misma aplicación, selecciona el archivo, valida y confirma restauración. La sustitución se conserva únicamente si completa una sola transacción de IndexedDB. Un archivo de la otra aplicación, IDs duplicados, operaciones inconsistentes o formato inválido se rechazan antes de escribir. Máximo 32 MB y 10.000 registros por respaldo; exporta regularmente.

Las actualizaciones del service worker instaladas quedan pendientes hasta que cierres las pestañas antiguas; no dependas de la red para abrir el paquete de archivos ya almacenado. Comprueba el indicador de acceso offline, cierra y vuelve a abrir la PWA. No se trata de sincronización con otros dispositivos. Trabaja en una sola pestaña o instalación de cada PWA a la vez: las protecciones contra operaciones simultáneas son locales a esa pestaña. Antes de cambiar de dispositivo o abrir otra pestaña, exporta y cierra la actual. Conteo rechaza un respaldo con eventos que comparten la misma marca temporal o con cierres atribuidos a una sede distinta al catálogo activo. Si aparece un error por colisión, conserva el respaldo original y la base local; revisa los movimientos con el responsable del inventario. Nunca se reordenan empates ni se corrigen sedes automáticamente. No borres datos del sitio para resolver el error.

## Campo

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/campo/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/campo)

Inspecciones de recepción con evidencia. Marca un hallazgo y verifica que se exijan observación, acción y responsable. Guarda una fotografía de prueba. Pasa los pendientes a Guardia por CSV y registra en Campo la evidencia del cierre.

## Conteo

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/conteo/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/conteo)

Inventario físico con cierre y control de diferencias. Prueba los códigos 77001, 77002 y 77003. Registra un cero y una diferencia, desmarca el modo ciego, verifica con un reconteo y cierra el corte. El escáner necesita BarcodeDetector y permiso de cámara. Se admite teclado o lector externo.

<details><summary>Plan original y convenciones anteriores</summary>

# Mobile Projects (Expo / React Native — build con EAS)

> El móvil NO se despliega en Vercel. Se versiona aquí y se compila con `eas build`.

## Reglas:
1. Una carpeta por app: `01-fuerza-ventas-app`
2. Cada app es un proyecto Expo independiente (`npx create-expo-app`).

## Próximo:
- [ ] `01-fuerza-ventas-app` — catálogo offline + pedidos + sync

</details>
