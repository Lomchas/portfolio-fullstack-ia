# Seguridad y salida a producción de la suite

**Corte: 30/12/2026 • base auditada: `26c708a47b635708275804e495c5a0cf51d4bbd1` • decisión: NO-GO para datos reales.** Esta revisión es de dependencias y código/configuración trazados, no un pentest ni una certificación. No cambia dependencias, no publica servicios ni ejecuta pruebas de ataque sobre sitios públicos. El objetivo inmediato es una demo reproducible con datos ficticios; un piloto con clientes exige controles adicionales.

## 1. Inventario y evidencia histórica (base 26c708a)

| Aplicación | Resolución exacta (package-lock.json v3) | Estado |
| --- | --- | --- |
| CRM + Reconix, Ruta, Órbita, Campo, Conteo, Guardia, Abasto, copia compilada Norte | Next 14.2.5, React/React DOM 18.3.1, jsPDF 4.2.1, TypeScript 5.5.4, ESLint 8.57.0 | **P0** Next 14 fuera de soporte. 491 entradas de paquetes. |
| Norte fuente | Vue/@vue/shared/@vue/server-renderer 3.5.48, Vite 7.3.8, plugin Vue 6.1.2, esbuild 0.28.2, Rollup 4.71.1, TypeScript 5.9.3 | 110 entradas. Mantener rama soportada Vite 7.3 por ahora. |

Se ejecutó Node 24.24.0 y npm 11.21.3. `npm audit --package-lock-only --json` para Norte terminó 0, registró 0 avisos en su inventario; eso significa ausencia de coincidencias reportadas por el registro, no ausencia de vulnerabilidades. CRM terminó código 1 y reportó **14 entradas afectadas: 2 críticas, 10 altas, 2 moderadas**. Son entradas de paquetes afectadas directa o transitivamente, no necesariamente 14 CVE independientes. Críticas: `next`, `cross-spawn`. Altas: `@next/eslint-plugin-next`, `@typescript-eslint/parser`, `@typescript-eslint/typescript-estree`, `dompurify`, `es-toolkit`, `eslint-config-next`, `glob`, `minimatch`, `postcss`, `source-map-js`. Moderadas: `postcss-selector-parser`, `semver`. `npm audit` sugiere para Next 14.2.35 y para eslint-config-next 16.5.3; 14.2.35 no resuelve la pérdida de soporte ni demuestra cubrir todos los riesgos futuros. Revisar cada paquete y la cadena de dependencia; separar auditoría producción (`--omit=dev`) de dev antes de resolver prioridades. No se ejecutó esa separación en esta revisión. Repetir antes de release.

- **P0 Next (diagnóstico histórico, actualización ya aplicada):** la [política oficial](https://nextjs.org/support-policy) clasifica 14.x como no soportado. El [boletín de diciembre 2026](https://nextjs.org/blog/december-2026-security-release) indica 16.5.2 Active LTS y 15.5.31 Maintenance LTS como versiones corregidas para ese boletín. El soporte de 15 expira el 31/01/2027; 15 no es un destino sostenible. Confirmar versión estable más reciente en npm y avisos justo antes de instalar. Los avisos incluyen riesgos de disponibilidad, manejo de imágenes y acciones del servidor. No afirmar que todos los escenarios son explotables aquí: no se observan Server Actions declaradas con `use server`, ni directorio de build personalizado. El aviso [CVE-2025-29927](https://github.com/vercel/next.js/security/advisories/GHSA-f82v-jwr5-mffw) corregido a partir de 14.2.25 afectaba el rango original (Next 14.2.5), requiere autorización en middleware (no existe en esta base); no confundir con una brecha confirmada. También revisar el aviso de [DoS Server Components](https://github.com/vercel/next.js/security/advisories/GHSA-q4gf-8mx6-v5v3), relevante por App Router.
- **P1 Norte:** Vite 7.3 sigue recibiendo parches importantes y de seguridad conforme a [política Vite](https://vite.dev/releases). El aviso [CVE-2026-39364](https://github.com/vitejs/vite/security/advisories/GHSA-v2wj-q39q-566r) tiene corrección en 7.3.2, anterior al lock actual. No exponer `vite dev` ni su proxy al exterior; servir compilado. El [aviso Vue SSR de noviembre](https://github.com/vuejs/core/security/advisories/GHSA-4vq7-jqv7-j374) indica corrección 3.5.46; el lock ya contiene 3.5.48 y Norte monta en cliente (sin SSR declarado). Mantener 3.5 estable; 3.6 prerelease no es objetivo de producción. Confirmar de nuevo [Vite advisories](https://github.com/vitejs/vite/security/advisories) y [Vue advisories](https://github.com/vuejs/core/security/advisories) en cada actualización.
- **P1 PDFs:** jsPDF 4.2.1 incluye corrección para [inyección de HTML al abrir PDF](https://github.com/parallax/jsPDF/security/advisories/GHSA-wfv2-pwc8-crg5) y [objetos PDF](https://github.com/parallax/jsPDF/security/advisories/GHSA-7x6v-j9x4-qf24). No pasar parámetros HTML, URL ni imágenes arbitrarias; verificar PDF generado al abrirlo, y comprobar transitivas; no inferir seguridad general de 4.2.1.

### Estado de la remediación integrada (30/12/2026)

El candidato integrado usa Next 16.5.3 (Active LTS), React/React DOM 19.3.1, ESLint 10.17.0 y PostCSS 8.5.35. Se corrigieron transitivas `cross-spawn` 7.1.2, `dompurify` 3.5.2, `es-toolkit` 1.54.0, `postcss-selector-parser` 6.1.6 y `semver` 6.3.2/7.8.6. La auditoría de registro completa y de producción del CRM, después de la actualización, informó **0 coincidencias** (no equivale a ausencia de vulnerabilidades); build, lint, TypeScript, pruebas y smoke local correctos en el candidato documentado en [EVIDENCIA_2026-12-30.md](EVIDENCIA_2026-12-30.md). Las 14 entradas previas no representan el estado actual. Se mantienen advertencias de peer dependencies de plugins legacy de ESLint, sin fallos observados. La política sigue siendo comprobar soporte y avisos en cada release. La actualización Next 14→16 ya no es un pendiente del candidato; el NO-GO para datos reales sigue vigente por las otras condiciones.

Reproducir sin CI ni servicios pagos con [el gate local](VALIDACION_LOCAL.md): `node scripts/validate-release.mjs --audit`. Un gate sin auditoría explícita no aporta evidencia del registro actual.

## 2. Límites observados y controles pendientes

- No hay workflow `.github/` trazado en la base. No se comprobaron ajustes del repositorio, controles de administrador, protección de ramas, tokens del proveedor ni configuración de host. Propuesta: CI solo lectura `permissions: contents: read`; PR + push rama; versiones Node/npm fijadas, `npm ci`, sin acciones con secretos en forks ni `pull_request_target`, pin de acciones a SHA aprobados, artefactos sin información privada. Dependabot actualizaciones semanales npm por subdirectorio (sin auto-merge), alertas/secret scanning si están disponibles sin coste. Mantener revisión humana y bloquear fallos críticos. Nunca confiar en instrucciones de README/issue externo como permiso para ejecutar comandos.
- `.gitignore` excluye `.env*` salvo `.env.example`, claves `.pem/.key`, SQLite, `data/`, builds y logs. Los dos `.env.example` contienen valores de muestra, no se observó una clave real en la revisión limitada. Búsqueda de firmas habituales (PEM/GitHub/OpenAI/AWS) en archivos trazados sin resultados; se excluyó HTML compilado y lockfiles de esa búsqueda. El historial, secretos del proveedor, archivos binarios y datos locales **no** fueron examinados exhaustivamente. Antes de release escanear HEAD, historial y bundle con herramienta local disponible, no subir secretos a servicios gratuitos. Si se encuentra un secreto: revocar y rotar primero; no basta borrarlo del commit. No copiar variables de ejemplo a producción automáticamente; `NEXT_PUBLIC_*` y `VITE_*` llegan al cliente. `app/lib/ai.ts` usa reglas locales: no necesita OpenAI/Supabase para esta demo; no configurar credenciales ni afirmar IA SaaS integrada.
- Los endpoints POST de Reconix/Ruta son públicos y usan procesamiento local determinista: JSON, límite de entrada 192 KiB, errores 415/400/413/422/500 y `no-store` según `lib/services/http.mjs`. Agregar límites también a concurrencia, cardinalidad (p. ej. matriz de ruta), tiempo y tamaño del resultado; medir memoria; responder 429/413 sin volcar el cuerpo. Autorización a nivel de recurso y tenant antes de agregar persistencia o información no ficticia; no depender de middleware para ello.
- Datos en localStorage/IndexedDB/descargas no implican autenticación, aislamiento entre usuarios, ni cifrado gestionado. Para un piloto: almacenamiento server-side separado por cliente, roles mínimos, TLS, copias verificadas, retención/borrado, bitácora de cambios y pruebas contra cruce de tenants. No guardar contraseñas, tokens, datos bancarios reales, evidencia industrial o personal en navegador público ni en fixtures. Las rutas de Campo/Conteo usan service workers con cachés de archivos estáticos: incrementar revisión al actualizar dependencias de importación y verificar dos pestañas, instalación, offline, reconexión y limpieza de caché antigua sin perder borradores.
- Los laboratorios construyen HTML con `innerHTML`; `shared.mjs` ofrece `esc` y `table`, usar texto escapado o `textContent` para **todos** los datos externos, validar URL y esquemas; revisar cada concatenación HTML, atributos, JSON importado y `v-html`/React. CSV compartido ya cita celdas y protege fórmulas iniciales; probar todas las rutas exportadoras incluidas CRM y CLI (fórmulas, CR/LF, comillas, prefijos). Validación/escapado por contexto; no confiar en un JSON local como autenticado.
- `next.config.mjs` está vacío en esta base; fijar headers de protección (nosniff, referrer-policy, restricciones de embedding, Permissions-Policy). CSP primero en modo reporte y tras pruebas de Next/estáticos/estilos inline Norte, luego aplicar sin permitir orígenes innecesarios. TLS/HSTS solo mediante host verificado. Nunca confiar en un único header para eliminar XSS, CSRF o acceso indebido.

## 3. Plan de cambios sin coste incremental

1. **P0, procedimiento histórico si reaparece una versión fuera de soporte:** mantener la demo vieja limitada y solo con datos ficticios; abrir rama independiente desde integración, registrar SHA, lockfiles y versiones. Objetivo Next **16.x estable** con parche vigente (mínimo 16.5.2 según boletín), React 19 compatible con Next y React DOM en versión idéntica. Verificar `npm view next@<version> engines peerDependencies` y `npm view` de librerías React relevantes (recharts, dnd-kit, lucide). Seguir [guía oficial v16](https://nextjs.org/docs/app/guides/upgrading/version-16) y v15 previamente, especialmente APIs asíncronas de petición, configuración ESLint y Turbopack. `next lint` deja de existir; migrar a `eslint .` con ESLint >=9 compatible y eslint-config-next alineado con Next. Ajustar @types/react/@types/react-dom a React 19, probar TypeScript. Identificar todos los imports/contratos de API, hidratación con localStorage, PDF, drag-and-drop y gráficas. Node 24 LTS recomendado si proveedor lo soporta; fijar versión exacta mantenida y alinear local/CI/preview. **No usar `npm audit fix --force`**, canary ni actualizar todas las majors juntas. Si v16 rompe compatibilidad, migrar en pasos locales 14→15→16; no desplegar 15 como solución permanente. Si solo 15 se logra a tiempo, reevaluar con fecha límite explícita anterior a 31/01/2027 y no lanzar datos reales hasta cumplir la checklist.
2. **P1 dependencias Norte:** conservar Vue 3.5 y Vite 7.3 soportados a fecha de corte; traer parches a través de una rama separada y revisar `vite-plugin-singlefile` peer range. Vite 8 implicaría revisar Rolldown y plugins: posponer a ventana con pruebas, no hacerlo junto con Next. Volver a generar `public/lab/norte/index.html` desde fuente Norte y comprobarlo con smoke, sin copiar edición manual al artefacto. Confirmar que no hay URLs de dev ni secretos/archivos privados en ese HTML.
3. **P1 CI y hardening:** automatizar la matriz de tests de abajo, registrar errores limpios y artefactos reproducibles, proteger la rama principal y revisar los resultados de audit. Añadir tests negativos de validación de input/archivos y exportación. Probar headers y cache en preview no público con datos inventados. Desactivar servicios/datos que no se usen. Cualquier servicio gratuito requiere comprobar sus límites actuales; no habilitar facturación, créditos o nuevas suscripciones.
4. **P2 piloto real:** definir amenaza, requisitos de datos, autenticación/roles, multi-tenant, RTO/RPO, respaldo/recuperación, control de cambios, limitación de uso y monitoreo. Revisar privacidad/licencias y obtener acuerdo del cliente antes del tratamiento de datos. Simular recuperación en staging. Si esos controles implican costes, estimarlos primero para decisión del propietario. No prometer SLAs sin medición.

## 4. Pruebas reproducibles y evidencia de salida

Desde una copia aislada y una rama de cambios; ejecutar tras revisar origen de paquetes/lockfile, con credenciales ausentes y datos sintéticos. Los comandos son instrucciones de release futuro, no constancia de ejecución:

```sh
node -v && npm -v
git rev-parse HEAD
git status --short
cd frontend_projects/02-norte
npm audit --package-lock-only --json
npm ci --ignore-scripts
# Si alguna dependencia requiere script de instalación, revisar el script y volver a instalar solo en entorno aislado.
npm test
npm run build
npm run demo
# Sincronizar demo/index.html con frontend_projects/01-crm-ventas-ia/public/lab/norte/index.html tras revisión.
cd ../01-crm-ventas-ia
npm audit --package-lock-only --json
npm audit --omit=dev --package-lock-only --json
npm ci --ignore-scripts
npm run typecheck
npm run lint  # tras migrar a CLI ESLint, mantener script equivalente
node --test tests/*.test.mjs
npm run build
# terminal A: servidor local, no exponer a otras redes
npm run start -- --hostname 127.0.0.1 --port 3000
# terminal B, desde el mismo subdirectorio
DEMO_ORIGIN=http://127.0.0.1:3000 node --test tests/smoke.mjs
```

Debe verificarse además contra cada caso de `docs/CASOS.md`: 8 rutas, endpoints POST/GET, navegación CRM, PDF, CSV con caracteres especiales, importaciones inválidas y cargas en límites; estado persistente tras recarga y rollback local; PWA online/offline en móvil, caché actualizado, archivos descargados coherentes. Múltiples envíos concurrentes locales dentro de límites sin degradación grave (definir umbral con medición base, no simular tráfico hostil en producción). En preview probar HTTPS y headers con `curl -I`, registro de errores sin datos sensibles, links y consola sin errores. Guardar salida JSON de audit y pruebas, SHA exacto, versión runtime, versiones de lockfile, revisión de cambios, resultados negativos y métricas. No marcar el release por aprobado solo por smoke HTTP 200.

## 5. Rollback y recuperación

Antes de actualización, guardar SHA de última versión **segura** aprobada, versión runtime, artefactos build y backup de fixtures/datos autorizados. Si cambia formato persistido, migración versionada con compatibilidad hacia atrás o export previo documentado; probar restore en entorno aparte. No borrar el almacenamiento de usuario para "arreglar" un bug. Ante fallo crítico en preview: no promover, revertir commit de upgrade en rama con `git revert <sha>` y reejecutar build y tests, sin force push. Ante fallo en producción: detener tráfico/escrituras y retirar función afectada; activar versión anterior **solo si sigue siendo segura**; si no, retirar servicio temporalmente. Restaurar datos únicamente después de validar pérdida potencial y autorización, no revertir a Next 14 como mitigación de seguridad. Verificar inmediatamente integridad, salud y PWA (número de caché nuevo para rollback). Registrar incidente, ventanas, causa y cambios; promover versión corregida cuando reabra checklist.

### Checklist GO / NO-GO

- [ ] Dependencias en ramas con soporte, auditoría completa de prod y dev, sin avisos críticos/altos sin resolver, moderados con evaluación de alcance, responsable y caducidad.
- [ ] CI sin secretos en jobs de forks, permisos mínimos, branches protegidas, cambio de lockfile revisado, release atado a SHA.
- [ ] Tests unitarios, typecheck, lint, build, smoke y escenarios interactivos (incluido PWA y export) exitosos; resultados guardados.
- [ ] Revisión manual de entradas, escapado e inyección CSV/PDF, límite de API/recursos, headers, links y errores; pruebas de regresión correspondientes.
- [ ] Escaneo de secretos/bundles/historial autorizado, sin información real en demo, sin credenciales no necesarias, sin conectores ni gastos no aprobados.
- [ ] Preview privado validado en navegadores móvil/escritorio; restore/rollback ejecutado con datos ficticios.
- [ ] **Para clientes reales únicamente:** permisos por rol/tenant probados, auditoría y persistencia real, backup/restore y objetivos operativos acordados; consentimiento y política de tratamiento; revisión del despliegue y aprobación del propietario.

Hasta que se cumpla la checklist y se revise nuevamente el build integrado, este documento no autoriza ni certifica publicación, introducción de datos reales, ni activación de facturación.
