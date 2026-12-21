# Móvil

Abre cada aplicación por HTTPS, espera el indicador de disponibilidad y añádela a la pantalla de inicio desde el navegador. Recarga sin red. Cada PWA tiene su propio manifiesto, caché y base IndexedDB. Las fotos y los registros son locales. Borrar los datos del navegador elimina el historial. No hay sincronización en la nube.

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
