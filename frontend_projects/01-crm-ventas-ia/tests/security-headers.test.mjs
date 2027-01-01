// GLM-01 · Cabeceras HTTP de seguridad del artefacto Next (CRM, APIs y 8 demos).
//
// 1) Test unitario (siempre corre): next.config.mjs declara exactamente las
//    cabeceras acordadas para toda ruta y no introduce una CSP que rompa los
//    laboratorios (script/estilo inline, Norte en un solo HTML, service workers).
// 2) Humo (sólo con DEMO_ORIGIN, igual que tests/smoke.mjs): un servidor
//    `next start` ya compilado envía esas cabeceras en páginas del CRM, demos,
//    motores ES, manifiestos, service workers, APIs y estáticos de /_next.
//    No usa servicios externos: sólo el servidor local indicado.
import { test } from "node:test";
import assert from "node:assert/strict";

// Claves en minúsculas: Headers de fetch normaliza así los nombres.
const EXPECTED = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
};
const LABS = [
  "norte",
  "orbita",
  "reconix",
  "ruta",
  "guardia",
  "abasto",
  "campo",
  "conteo",
  "operaciones",
];
const PWA = ["campo", "conteo"];

// Un mismo valor repetido (p. ej. si el host también lo añade) sigue siendo válido.
function assertSecurityHeaders(res, label) {
  for (const [key, value] of Object.entries(EXPECTED)) {
    const got = (res.headers.get(key) || "")
      .split(",")
      .map((v) => v.trim());
    assert.ok(
      got.length >= 1 && got.every((v) => v === value),
      `${label}: ${key}="${res.headers.get(key)}" (esperado ${value})`,
    );
  }
}

test("next.config.mjs: security headers on every route, no CSP", async () => {
  const { default: config } = await import("../next.config.mjs");
  assert.equal(typeof config.headers, "function");
  const rules = await config.headers();
  const catchAll = rules.filter((r) => r.source === "/:path*");
  assert.equal(catchAll.length, 1, "exactly one catch-all rule");
  const headers = Object.fromEntries(
    catchAll[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
  );
  assert.deepEqual(headers, EXPECTED);
});

const origin = process.env.DEMO_ORIGIN;
test(
  "published security headers: CRM pages, labs, PWA files, APIs and /_next",
  { skip: origin ? false : "DEMO_ORIGIN not set; run `npm start` and export it" },
  async () => {
    async function get(path) {
      const res = await fetch(new URL(path, origin));
      assert.ok(res.status < 500, `${path} -> ${res.status}`);
      assertSecurityHeaders(res, path);
      return res;
    }
    const home = await get("/");
    const asset = (await home.text()).match(/\/_next\/static\/[^"'\s<>]+/);
    assert.ok(asset, "/ must reference a /_next/static asset");
    await get("/leads");
    await get(asset[0]);
    for (const slug of LABS) {
      await get(`/lab/${slug}/index.html`);
      // Norte se publica como un único HTML compilado, sin app.mjs.
      if (slug !== "norte") await get(`/lab/${slug}/app.mjs`);
      if (PWA.includes(slug)) {
        await get(`/lab/${slug}/manifest.webmanifest`);
        await get(`/lab/${slug}/sw.js`);
      }
    }
    for (const path of ["/lab/documentacion/index.html", "/lab/documentacion/styles.css", "/lab/documentacion/manifest.json"]) {
      assert.equal((await get(path)).status, 200, path);
    }
    const manifest = await (await get("/lab/documentacion/manifest.json")).json();
    for (const project of manifest) {
      assert.equal((await get("/lab/documentacion/" + project.slug + ".html")).status, 200, project.slug);
    }
    for (const id of ["reconix", "ruta"]) {
      const data =
        id === "ruta"
          ? { stops: [{ name: "Base", lat: 0, lon: 0 }, { name: "A", lat: 0, lon: 1 }] }
          : { bank: [], ledger: [] };
      const res = await fetch(new URL("/api/v1/" + id, origin), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      assert.equal(res.status, 200);
      assertSecurityHeaders(res, `/api/v1/${id}`);
      await res.json();
    }
  },
);
