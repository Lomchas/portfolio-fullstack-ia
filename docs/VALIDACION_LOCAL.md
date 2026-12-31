# Gate local reproducible de release

Este validador no despliega, no ejecuta GitHub Actions, no llama a modelos de IA ni necesita cuentas o planes nuevos. Usa Node **24.x**, Python **3.12.x** (biblioteca estándar), npm y Git. La instalación limpia de npm usa paquetes públicos del lockfile; requiere red en la primera ejecución salvo que exista una caché completa. `--audit` consulta el registro público de npm; no es una certificación.

Desde una copia limpia del repositorio o la rama candidata:

```sh
node --version
python3.12 --version
node scripts/validate-release.mjs --audit
```

En Windows PowerShell, si Python 3.12 está instalado como `python.exe`:

```powershell
node scripts/validate-release.mjs --python python --audit
```

Opciones: `--cache DIR` conserva/reutiliza la caché fuera del sandbox temporal, `--offline` exige que la caché contenga todas las dependencias (no acepta `--audit`), `--output NUEVO_DIR` guarda evidencia en un directorio nuevo que nunca se sobreescribe, `--allow-dirty` permite modificaciones de archivos **trazados** y registra que el resultado no representa un SHA limpio. Archivos sin trazado no se prueban. El uso recomendado para release es checkout limpio sin esa opción. `--help` enumera opciones. En Windows usar una ruta nueva accesible para la evidencia. La carpeta temporal de trabajo se elimina incluso si una prueba falla; no se cambia `node_modules`, el lockfile, la base de datos ni el HTML de Norte del checkout original.

Etapas:

1. Verificación de SHA y versiones; copia únicamente archivos trazados de ambos frontends, el piloto y `docs/` a directorio temporal para comprobar también los enlaces de evidencia; no exporta `.env` reales.
2. Unit tests CRM/laboratorios/CLI (todos `tests/*.test.mjs`, excepto los casos de seguridad HTTP que requieren servidor); descubrimiento automático Python con `unittest discover -v` del piloto, incluidas las pruebas HTTP, transporte y persistencia SQLite con datos sintéticos y puertos locales dinámicos; enumeración ordenada de todos los `web/*.test.mjs` del piloto, compatible con Windows sin expansión de glob de shell. Los logs informan los casos ejecutados; no se fija una cantidad de pruebas.
3. Instalación desde lockfile con `npm ci --ignore-scripts` (no scripts de instalación, auditoría/fund automáticos ni credenciales de la aplicación), typecheck, lint, build CRM. Servidor de producción local `127.0.0.1`, puerto temporal, comprobación raíz y `/leads`, smoke de las demos y endpoints; si existe `tests/security-headers.test.mjs`, se ejecuta también contra el mismo servidor con `DEMO_ORIGIN`, nunca como prueba unitaria sin servidor. El proceso se cierra al terminar.
4. Instalación limpia Norte, tests, compilación y comparación byte a byte del `dist/index.html` generado con el HTML trazado en CRM. Si difiere, revisar y regenerar el artefacto desde fuente; el script nunca modifica el artefacto por sí solo.
5. Opcional: `npm audit` de ambos árboles completos y producción. Cualquier hallazgo reportado distinto de cero produce un fallo. Revisar URL del aviso y alcance; no rebajar automáticamente el umbral ni usar `--force`. Si no se solicita auditoría, aparece NE (no ejecutada), no un resultado de seguridad positivo.

El directorio de evidencia (temporal persistente por defecto, ruta impresa) incluye un log separado por comando y `summary.json`: SHA, indicador dirty, versión Node, plataforma, cada estado PASS/FAIL/SKIP, duración y código de salida. Los logs no deben publicarse sin revisión; no contienen datos reales en la ejecución prevista. Si usa `--cache` reutilizada, se conserva tras la prueba. El comando devuelve 0 solo con todas las etapas requeridas exitosas, 1 con cualquier fallo/bloqueo y 2 por uso incorrecto, 130 por interrupción manejada. Las etapas independientes se intentan aun tras un fallo de otra área; dependencias fallidas producen SKIP, nunca PASS. Los comandos y servidor tienen tiempos máximos de ejecución. La verificación de Python debe mostrar 3.12, la de Node 24. La salida de `npm ci` puede incluir advertencias de compatibilidad declarada de plugins ESLint; se conservan en el log aunque lint concluya correctamente.

**Qué no valida:** navegación interactiva completa, rendimiento real, PWA instalada/offline, accesibilidad, identidad/TLS/seguridad en producción, despliegue externo, migraciones a PostgreSQL, recuperación de datos reales ni comportamiento del repositorio Portfolio separado. Completar gates manuales de [QA](QA_RELEASE.md) y [seguridad](RELEASE_SECURITY.md) antes de promover; conservar [evidencia previa](EVIDENCIA_2026-12-30.md) como histórica. No habilitar infraestructura facturable para ejecutar este script.

## Evidencia de Sprint 2 (30/12/2026)

Se ejecutó el gate inicial sobre base `965b792` y el gate ampliado sobre `f8e56ca` (PR #1 y #3 integrados), con Node 24.24.0, Python 3.12.16 y npm 11.21.3. La segunda ejecución, en copia local `7615b63`, terminó código 0 y **17/17 etapas**, con 52 pruebas unitarias CRM, 14 pruebas Python descubiertas, 9 pruebas web piloto descubiertas, 10 pruebas smoke HTTP y 6 pruebas Norte (91 en total en esa ejecución, no un objetivo fijo). Builds, typecheck, lint y sincronía byte a byte Norte correctos. Las cuatro auditorías (completo/producción de ambos frontends) reportaron cero avisos: no certifican ausencia de vulnerabilidades. `security-headers.test.mjs` aún no estaba en esa base y su ejecución queda pendiente de integración. La instalación conservó advertencias peer de ESLint; el lint concluyó correctamente. En la primera versión se observó además salida FAIL/SKIP y código 1 ante un conflicto de configuración npm; se corrigió y se repitió. Windows está documentado, no probado aquí.
