# CRM de ventas · demostración local

Kanban, actividad comercial, puntuación heurística, cotizaciones PDF y revisión de obligaciones COP/órdenes operativas. Usa React/Next.js, TypeScript y localStorage; no tiene autenticación real ni utiliza IA generativa o mensajería externa.

**[Guía técnica y manual de uso independiente](../../docs/proyectos/crm.md)** · [Demo](https://portfolio-fullstack-ia.vercel.app/) · [Guía de casos conectados](../../docs/CASOS.md).

También sirve las ocho demos públicas como activos web. Los motores de Reconix y Ruta exponen API sin estado con datos sintéticos.

- [Reconix](../../docs/proyectos/reconix.md) · [Caja, componente de Reconix](../../docs/proyectos/caja.md)
- [Órbita](../../docs/proyectos/orbita.md) · [Ruta](../../docs/proyectos/ruta.md)

## Local

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
# abrir http://127.0.0.1:3000/
```

## Validar y desplegar

Requiere Node 24. Usa `npm run lint`, `npm run typecheck`, `node --test tests/*.test.mjs`, `npm run build`, luego `npm start -- --hostname 127.0.0.1 --port 3000` y en otra terminal `DEMO_ORIGIN=http://127.0.0.1:3000 node --test tests/smoke.mjs`. Vercel: Root Directory `frontend_projects/01-crm-ventas-ia`, framework Next.js, build `npm run build`. No publicar datos reales; consultar [QA de release](../../docs/QA_RELEASE.md) antes de promover.

## Pendientes empresariales

Identidad y permisos de servidor, base transaccional, backups cifrados, mediciones de negocio, integración autorizada de comunicaciones y contabilidad; no están implementados en esta demo.
