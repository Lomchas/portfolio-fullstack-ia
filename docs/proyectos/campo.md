# Campo · Inspección de recepción y evidencia offline

**Tipo:** PWA móvil · **Versión documentada:** suite V6 · **Estado:** demostración funcional con datos ficticios.

[Demo Campo](https://portfolio-fullstack-ia.vercel.app/lab/campo/index.html) · [Código fuente](../../frontend_projects/01-crm-ventas-ia/public/lab/campo/) · [Recorrido integrado](../CASOS.md)

## 1. Problema empresarial y propuesta de valor
Un auxiliar recibe lotes y detecta daños, pero las evidencias quedan repartidas entre fotos, chats y papel. El jefe de calidad necesita saber qué se recibió, qué se aisló, quién lleva la corrección y si se comprobó realmente. Campo convierte la recepción en un registro estructurado, incluso si el muelle pierde conexión. Sirve como ejemplo para distribución, bodegas y control de calidad. No certifica la calidad física ni hace detección visual automática.

**Actor:** receptor/inspector; responsable de la corrección; verificador (nombres declarados, no identidad autenticada). **Entradas:** sede, lote, responsable, cinco controles, observación, acción, asignado, prioridad y fotografía opcional. **Salidas:** inspección local, evidencia, historial, CSV o impresión/PDF, respaldo privado y paquete mínimo para Guardia.

## 2. Ejecutar y usar
Para abrir desde un checkout de este repositorio (Node.js 24 y npm, sin tokens ni API de pago):
```sh
cd frontend_projects/01-crm-ventas-ia
npm ci
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```
Abre http://127.0.0.1:3000/lab/campo/index.html. También puedes usar la demo HTTPS de arriba con datos inventados. Espera el indicador offline y utiliza «Añadir a pantalla de inicio» si tu navegador lo admite. La cámara/instalación depende del navegador; no se requiere fotografía para usar el flujo.

## 3. Ensayo de principio a fin (recepción ficticia)
1. Registra Sede o muelle: Bodega norte; Lote o referencia: LOT-QA-30; Responsable: Inspector ficticio.
2. En Identificación del lote, Integridad del empaque, Sellado, Etiqueta legible y Cantidad recibida elige un estado (Conforme, Hallazgo, No aplica). Marca Hallazgo únicamente en Sellado.
3. Observaciones: «Recibidas 30 unidades; tres con sello roto, separadas». Acción correctiva: «Aislar 3 unidades». Asignada a: Responsable ficticio. Prioridad: Alta. Puedes añadir una foto de prueba sin personas.
4. Pulsa **Guardar inspección**. Comprueba un hallazgo abierto. El filtro **Solo abiertos** ayuda a localizarlo. Abre **JSON v1 para Guardia** antes de cerrarlo y conserva el archivo. En [Guardia](guardia.md), usa «Paquete Campo JSON» y confirma «Agregar casos revisados». Solo comparte la clasificación, no la fotografía.
5. Simula el reemplazo y abre **Verificar y cerrar**. Escribe Quién verifica: Verificador ficticio; Resultado: «Empaques reemplazados y comprobados»; pulsa **Registrar cierre**. Debe desaparecer del filtro de abiertos y conservar la verificación en historial. Una observación insuficiente no permite cerrar.
6. Abre **Respaldo completo (JSON)** y **Descargar respaldo**. En otro perfil de prueba elige Restaurar respaldo, **Validar y restaurar** y confirma sustitución. Debe verse el historial y la miniatura si la añadiste. Guarda el original antes de cualquier restauración. Evita mezclar perfiles con datos reales.

**Resultado esperado:** una recepción, un hallazgo, una entrega ID-only al turno y una verificación local. El resultado de la exportación depende de la hora del equipo; a los 90 minutos con prioridad alta y plazo de 60, Guardia devuelve 30 minutos de retraso. El cierre de Campo no se transmite por sí solo a Guardia.

## 4. Arquitectura y contratos
```text
Formulario → validación → inspección / hallazgo → IndexedDB dl-campo
                              └─ Verificar corrección → fecha + revisor + prueba
           ├─ exportación CSV / PDF / respaldo JSON (privado)
           └─ mobile-handoff → incidents v1 → revisión manual Guardia
```
- [app.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/campo/app.mjs): formulario, métricas, registro, búsqueda, eliminación confirmada, impresión y exportación.
- [offline.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/offline.mjs), [sw.js](../../frontend_projects/01-crm-ventas-ia/public/lab/campo/sw.js) y [manifest](../../frontend_projects/01-crm-ventas-ia/public/lab/campo/manifest.webmanifest): IndexedDB por aplicación, caché de recursos, foto comprimida con canvas JPEG (archivo fuente hasta 12 MB, lado largo máximo 960 px, calidad 0,75). Cerrar las ventanas antiguas para activar la nueva versión.
- [mobile-backup.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/mobile-backup.mjs): valida estructura, identificadores únicos, prioridad, fecha, evidencia y cierre; restaura historial en una transacción. Límite 32 MiB/10.000 registros, sujeto a cuota del navegador.
- [mobile-handoff.mjs](../../frontend_projects/01-crm-ventas-ia/public/lab/mobile-handoff.mjs): sobre versionado `schemaVersion:1, kind:"incidents", source:"campo"`; registros `id,type,priority,ageMinutes,team`. ID UUID, edad entera no negativa, tipo calidad y equipo Calidad. Incluye abiertos únicamente. No lleva sede, lote, nombre, acción, observación o foto.
- El registro local guarda `id,created,site,lot,owner,values,failed,notes,action,assignee,priority,image`; al verificar añade `closed:{reviewer,proof,date}`. Son evidencias declaradas, no auditoría resistente a administradores.

## 5. Seguridad, recuperación y verificación
No hay servidor de identidades ni sincronización multidispositivo. La comparación del estado leído con el actual dentro de la transacción IndexedDB impide sobrescribir silenciosamente cambios de otra pestaña; si aparece conflicto, refresca, revisa y repite manualmente. El respaldo no se cifra. Nunca publiques archivos con fotos/nombres de un proveedor. El **Exportar CSV** general y PDF contienen más detalle que el paquete Guardia; revisa el destino.

Desde la carpeta CRM:
```sh
node --test tests/mobile-backup.test.mjs tests/mobile-concurrency.test.mjs tests/mobile-handoff.test.mjs tests/v3-vertical.test.mjs
```
La prueba vertical fija 90 minutos, verifica un solo ID y ausencia de los campos privados, reenvío sin duplicados y cambio legítimo de antigüedad. Las pruebas de concurrencia simulan el almacenamiento; no acreditan ejecución física iOS/Android. Para QA manual: precarga, recarga con red deshabilitada, guarda un registro sintético y verifica respaldo/restore; abre dos pestañas, cierra en A y trata de actuar desde B sin recargar. La operación obsoleta debe fallar. En caso de fallo de cámara usa foto local u omítela; ante cuota o base inválida conserva respaldo, no borres datos del sitio. El gate V6 y sus límites se documentan en [QA](../QA_RELEASE.md).

## 6. Qué demuestra y cómo escalar
Demuestra captura responsive/PWA, minimización de datos, diseño de contratos JSON, validación, persistencia, transacciones y recuperación, integración por archivos y tratamiento de fallos. Para un piloto comercial: permisos por sede, identificación de usuarios, política de custodia/retención de fotografías, sincronización con conflictos explícitos y métricas de tiempo de recepción y hallazgos resueltos medidas contra una línea base. El [piloto Python/SQLite](../../enterprise_platform/README.md) es una vertical local independiente; no recibe fotos ni las colas de esta PWA.
