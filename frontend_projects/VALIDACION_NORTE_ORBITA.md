# Norte y Órbita — validación de operaciones

## Norte — Vue / TypeScript
- El optimizador recomienda traslados únicamente con ganancia marginal positiva y respeta la demanda local y la capacidad común de las tres sedes.
- Confirmar valida los movimientos exactos y la ganancia contra el inventario actual. Una revisión obsoleta, una confirmación duplicada o movimientos alterados no modifican existencias. Un plan vacío no incrementa la revisión.
- Pruebas: `cd frontend_projects/02-norte && npm ci && npm test` (incluye 527 escenarios, búsqueda exhaustiva pequeña y casos adversariales).
- Reconstruir el artefacto de la demo con `npm run build` y actualizar la versión integrada según el script existente.

### Escenario de aceptación
Revisar un plan con capacidad positiva y confirmar; verificar que disminuye el origen e incrementa el destino por la misma cantidad. El total por SKU no cambia. Confirmar dos veces no debe duplicar la transferencia. Revisar una nueva propuesta tras cambiar estado y verificar que refleja el inventario actualizado.

## Órbita — JavaScript
- La planificación mantiene el calendario de días hábiles y permite introducir días no laborables específicos, separados por coma, en formato ISO AAAA-MM-DD.
- Los días bloqueados desplazan fechas concretas sin alterar la lógica de dependencias, holgura o conflictos de recursos.
- El navegador guarda tareas y configuraciones juntas. Los datos previos se leen como respaldo; una edición o importación inválida no sustituye el plan. JSON exporta configuración y tareas; continúa admitiendo importaciones antiguas de listas de tareas.
- Pruebas: `cd frontend_projects/01-crm-ventas-ia && node --test tests/orbita-holidays.test.mjs`.

### Escenario de aceptación
Seleccionar un lunes inicial, activar solo lunes a viernes y añadir un festivo entre semana. Verificar el desplazamiento de fechas, exportar JSON, volver a cargar y comprobar el mismo resultado. Intentar incorporar una fecha imposible y comprobar que la planificación conserva la configuración anterior.

Ambas aplicaciones funcionan con datos sintéticos y almacenamiento local del navegador. No requieren API paga ni credenciales. No representan una implantación empresarial real verificada.
