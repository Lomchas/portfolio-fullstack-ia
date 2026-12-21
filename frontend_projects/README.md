# Frontend

Norte usa Vue y TypeScript. Órbita utiliza módulos ES y un motor de planificación independiente del DOM.

## Norte

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/norte/index.html) · [Código](../frontend_projects/02-norte)

Simulador de traslados por margen y capacidad. Cambia solo la demanda de Laureles. Verifica que ningún traslado cree un faltante en el origen. El historial persiste en el navegador. Puedes cargar inventario de tres sedes y cambiar los costos por unidad.

## Órbita

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/orbita/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/orbita)

Cronograma y cálculo de ruta crítica. Edita responsables, el calendario laboral o una duración y observa la holgura. Intenta crear una dependencia circular. El plan válido permanece en el navegador. Admite hasta 80 tareas, importación JSON y exportación CSV.

<details><summary>Plan original y convenciones anteriores</summary>

# Frontend Projects (desplegables en Vercel / Netlify)

Cada subcarpeta aquí es **1 app web independiente** con su propio `package.json`.

## Reglas:
1. Nombre `kebab-case`: `01-crm-ventas-ia`, `02-ecommerce-chatbot`, etc.
2. Cada app debe poder correr sola:
   ```bash
   cd frontend_projects/01-crm-ventas-ia
   npm install
   npm run dev
   ```
3. Cada app se conecta a Vercel como proyecto separado (mismo repo, distinto `Root Directory`).

## Próximos proyectos a crear:
- [ ] `01-crm-ventas-ia` — Kanban + scoring + asistente IA
- [ ] `02-ecommerce-chatbot` — Tienda + bot vendedor
- [ ] `03-dashboard-ventas-ia` — KPIs + forecast

</details>
