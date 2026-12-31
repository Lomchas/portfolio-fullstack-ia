# Contrato de intercambio local de operaciones v1

El envelope es un archivo JSON **local y sintético**, no sincronización automática, autenticación ni autorización. Cada dominio valida semánticamente sus registros antes de aplicar una propuesta. Ningún archivo ejecuta compras, ajustes, pagos ni tareas por sí mismo. No introducir credenciales, fotos, datos privados o de terceros.

```js
import {createEnvelope,parseEnvelope,mergeById} from "./ops-envelope.mjs";
const transfer=createEnvelope({
  kind:"incidents",source:"campo",id:"turno:1",
  createdAt:"2026-12-31T09:00:00-05:00",
  records:[{id:"hallazgo:1",type:"calidad",priority:"alta",ageMinutes:3,team:"Calidad"}]
});
const decoded=parseEnvelope(JSON.stringify(transfer),{kind:"incidents",source:"campo"});
const {records,added,duplicates}=mergeById([],decoded.records);
```

Formato exacto: schemaVersion (1), kind, source, id, createdAt (ISO 8601 con zona, normalizado a UTC), records. Los identificadores de envelope y record.id admiten caracteres ASCII A–Z, a–z, 0–9, dos puntos, guion bajo, guion y punto, longitud 1–128. Un identificador se mantiene estable para el mismo registro; no usar nombres ni datos privados como ID.

Cada registro es un objeto plano con id obligatorio. Valores anidados sólo JSON (sin funciones, getters, referencias cíclicas, números no finitos, claves __proto__/constructor/prototype, prototipos personalizados). Máximo 2000 registros antes de deduplicar y máximo 2 MiB UTF-8 para entrada textual o representación canónica. Límites adicionales de profundidad 32 y 100000 nodos. JSON debe provenir de un productor autorizado; el contrato no firma archivos ni prueba procedencia. Los campos dentro del registro se ordenan de forma canónica, conservando orden de arrays y primera aparición de cada registro. No se aceptan campos de envelope adicionales ni otras versiones. Se admite lista vacía; cada módulo puede prohibirla según su tarea.

mergeById valida ambos conjuntos, clona y conserva el orden de los existentes, añade nuevos en su orden de entrada. Identificadores con contenido idéntico se deduplican y con contenido distinto se rechaza la operación completa, sin modificar entradas. added y duplicates cuentan únicamente los registros entrantes (las repeticiones idénticas preexistentes se canonicalizan). El resultado respeta límites de tamaño y número. Un consumidor debe validar todas las filas y previsualizar antes de sustituir estado. No aplicar parcialmente un archivo inválido. Reimportar el mismo archivo produce cero registros nuevos si el consumidor guarda los IDs.

Los casos de prueba incluyen incidentes ficticios Campo → Guardia y ajustes propuestos Conteo → inventario; otros kind/source se definen en cada dominio. La estructura común no atribuye autoridad a source ni valida reglas de inventario, SLA o contabilidad. Operaciones reales requieren autorización, transacciones y auditoría server-side.

Prueba desde frontend_projects/01-crm-ventas-ia: `node --test tests/ops-envelope.test.mjs`.
