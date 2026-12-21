# Automatización

Ambas automatizaciones comparten validación de lotes y un ejecutor Node.js. Descarga la plantilla en la demo. Formato UTF-8 separado por punto y coma, sin comillas, máximo 2.000 filas o 500 KB. Desde frontend_projects/01-crm-ventas-ia ejecuta

```sh
node scripts/batch.mjs guardia guardia-ejemplo.csv alertas.csv 1
node scripts/batch.mjs abasto abasto-ejemplo.csv pedidos.csv 2
```

El último valor representa horas de aviso o días de reserva, respectivamente. El CLI valida antes de reemplazar la salida y devuelve un resumen JSON por stdout. No hay tareas programadas activas.

## Guardia

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/guardia/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/guardia)

Clasificación de incidencias por equipo y plazo. Importa la plantilla, cambia el umbral y asigna los casos. Exporta el turno por equipo o estado. La CLI solo exporta alertas con los plazos predeterminados. Los duplicados idénticos se omiten y los contradictorios invalidan el lote. No envía mensajes.

## Abasto

[Demo](https://portfolio-fullstack-ia.vercel.app/lab/abasto/index.html) · [Código](../frontend_projects/01-crm-ventas-ia/public/lab/abasto)

Reposición por proveedor con inventario en tránsito. Ajusta la reserva y observa la cantidad a pedir por empaque. Las ventas se ordenan de la más antigua a la más reciente. La previsión es una media ponderada. La interfaz web permite añadir precios, limitar el presupuesto y exportar propuestas por proveedor. La CLI calcula las cantidades sugeridas antes de aplicar un presupuesto. No coloca órdenes.

<details><summary>Plan original y convenciones anteriores</summary>

# Automation + AI Projects (n8n / scripts / agentes / bots)

Demos de automatización e IA para negocios y ventas. No siempre se "despliegan" como web: se muestran con README + video + diagrama + código.

## Reglas:
1. Una carpeta por automatización: `01-cotizador-auto`, `02-bot-whatsapp-ventas`, etc.
2. Cada una debe tener `README.md` con: problema → solución → diagrama → cómo replicarlo + `workflow.json` (si es n8n) o código.

## Próximos:
- [ ] `01-cotizador-auto` — Form → PDF → WhatsApp/email + CRM
- [ ] `02-bot-whatsapp-ventas` — Bot RAG que responde y agenda
- [ ] `03-lead-scoring-ia` — Scoring automático de leads

</details>
