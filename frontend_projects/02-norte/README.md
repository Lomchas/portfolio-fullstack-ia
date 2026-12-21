# Norte · Planificación de inventario
[Simulador](https://portfolio-fullstack-ia.vercel.app/lab/norte/index.html)

Cada referencia tiene como máximo un donante o un receptor común entre tres sedes. El algoritmo ordena los excedentes por margen neto unitario, con costos lineales y una capacidad compartida. No extrapolar a más sedes o costos fijos. Los datos son ficticios y la sesión se reinicia al recargar.

Con Node 24 ejecuta `npm ci`, `npm test` y `npm run build`. Copia dist/index.html a ../01-crm-ventas-ia/public/lab/norte/index.html. Se incluye el artefacto porque el despliegue de Vercel tiene una raíz restringida al CRM. Las licencias de distribución están en THIRD_PARTY.txt.
