/** @type {import('next').NextConfig} */

/**
 * Cabeceras HTTP de seguridad (GLM-01).
 *
 * Alcance: una única regla `/:path*`. Next la evalúa antes que el sistema de
 * archivos, así que cubre las páginas del CRM, las rutas /api/v1/*, los archivos
 * de /public (las 8 demos de /lab/*, sus motores ES, manifiestos y service
 * workers) y los estáticos de /_next. Comprueba tests/security-headers.test.mjs.
 *
 * - X-Content-Type-Options: nosniff. El navegador no ejecuta una respuesta como
 *   script o estilo si no declara ese tipo MIME. Los .mjs de /lab ya se sirven
 *   como JavaScript (lo verifica tests/smoke.mjs), así que no cambian de comportamiento.
 * - Referrer-Policy: strict-origin-when-cross-origin. Es el valor por defecto de
 *   los navegadores; fija explícitamente que a otros orígenes sólo viaja el origen.
 * - X-Frame-Options: SAMEORIGIN. Impide que otro origen incruste estas páginas
 *   (clickjacking) y conserva el incrustado desde el mismo origen. El CRM no usa
 *   iframes y el sitio público enlaza las demos con target="_blank".
 *
 * Fuera de alcance a propósito:
 * - Content-Security-Policy: los laboratorios y el propio Next usan script y
 *   estilo inline (Norte es un HTML compilado en un solo archivo) y las PWA
 *   registran service workers; una CSP estricta los rompería. Requiere una
 *   iteración propia en modo reporte (nonces/hashes) y validación manual.
 * - Permissions-Policy: Campo usa la cámara; no se restringe ninguna API.
 * - Strict-Transport-Security: depende de TLS y del dominio real del host.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
];

const nextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
