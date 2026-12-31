import { test } from "node:test";
import assert from "node:assert/strict";
const origin = process.env.DEMO_ORIGIN || "http://localhost:3000";
for (const slug of [
  "norte",
  "orbita",
  "reconix",
  "ruta",
  "guardia",
  "abasto",
  "campo",
  "conteo",
]) {
  test("published /lab/" + slug, async () => {
    const url = new URL("/lab/" + slug + "/index.html", origin);
    const res = await fetch(url);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<title>/);
    if (slug === "norte") {
      assert.ok(html.includes("Norte"));
      return;
    }
    assert.ok(html.includes('data-id="' + slug + '"'));
    const js = await fetch(new URL("./app.mjs", url));
    assert.match(js.headers.get("Content-Type"), /javascript/);
    if (slug === "campo" || slug === "conteo") {
      const manifest = await (
        await fetch(new URL("./manifest.webmanifest", url))
      ).json();
      assert.equal(manifest.display, "standalone");
      for (const icon of manifest.icons)
        assert.ok((await fetch(new URL(icon.src, url))).ok);
      assert.equal((await fetch(new URL("./sw.js", url))).status, 200);
    }
  });
}
for (const id of ["reconix", "ruta"]) {
  test("published POST " + id, async () => {
    const data =
      id === "ruta"
        ? {
            stops: [
              { name: "Base", lat: 0, lon: 0 },
              { name: "A", lat: 0, lon: 1 },
            ],
          }
        : { bank: [], ledger: [] };
    const res = await fetch(new URL("/api/v1/" + id, origin), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    if (id === "ruta") assert.deepEqual(body.path, [0, 1, 0]);
    else assert.equal(body.matched, 0);
  });
}

// Guía conectada: prueba la entrega del HTML y de sus módulos/estilos reales.
test("published guide and its assets", async () => {
  const url = new URL("/lab/operaciones/index.html", origin);
  const page = await fetch(url);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Casos conectados/);
  assert.match(html, /Nueve herramientas/);
  for (const path of ["app.mjs", "manifest.mjs", "styles.css"]) {
    const asset = await fetch(new URL(path, url));
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("Content-Type") || "", path.endsWith(".css") ? /text\/css/ : /javascript/);
  }
});

// Documentation is served from checked-in static artifacts; no runtime API.
test("published documentation index, every independent guide and styles", async()=>{
  const base=new URL("/lab/documentacion/",origin);
  const manifestResponse=await fetch(new URL("manifest.json",base));
  assert.equal(manifestResponse.status,200);
  const projects=await manifestResponse.json();
  assert.equal(projects.length,11);
  const indexResponse=await fetch(new URL("index.html",base));
  assert.equal(indexResponse.status,200);
  const index=await indexResponse.text();
  assert.match(index,/proyecto a proyecto/);
  for(const p of projects){
    assert.ok(index.includes('href="./'+p.slug+'.html"'));
    const page=await fetch(new URL(p.slug+".html",base));
    assert.equal(page.status,200,p.slug);
    assert.match(page.headers.get("Content-Type")||"",/text\/html/);
    assert.ok((await page.text()).includes('name="source-sha256" content="'+p.sha256+'"'),p.slug);
  }
  const styles=await fetch(new URL("styles.css",base));
  assert.equal(styles.status,200);
  assert.match(styles.headers.get("Content-Type")||"",/text\/css/);
});
