# Norte · Planificación de inventario

[Guía independiente de Norte: instalación, algoritmo, ajustes y pruebas](../../docs/proyectos/norte.md)

[Simulador](https://portfolio-fullstack-ia.vercel.app/lab/norte/index.html)

Cada referencia tiene como máximo un donante o un receptor común entre tres sedes. El algoritmo ordena los excedentes por margen neto unitario, con costos lineales y una capacidad compartida. No extrapolar a más sedes o costos fijos. La plantilla inicial es ficticia. La opción Cargar inventario permite editar sedes, costos y existencias. Las confirmaciones persisten en el navegador. Exporta el CSV antes de sustituir el lote.

Con Node 24 ejecuta `npm ci`, `npm test` y `npm run build`. Copia dist/index.html a ../01-crm-ventas-ia/public/lab/norte/index.html. Se incluye el artefacto porque el despliegue de Vercel tiene una raíz restringida al CRM. Las licencias de distribución están en THIRD_PARTY.txt.
