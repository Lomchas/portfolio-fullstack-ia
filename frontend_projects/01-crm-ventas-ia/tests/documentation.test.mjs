import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync, readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const crm = fileURLToPath(new URL("../", import.meta.url));
const root = resolve(crm, "../..");
const dir = resolve(crm, "public/lab/documentacion");
const read = path => readFileSync(path, "utf8");
const projects = JSON.parse(read(resolve(dir,"manifest.json")));
const expected = ["campo","guardia","conteo","norte","abasto","crm","reconix","caja","orbita","ruta","piloto-empresarial"];
const publicOrigin = "https://portfolio-fullstack-ia.vercel.app";
const index = read(resolve(dir,"index.html"));

test("documentation covers all nine applications, Caja as integrated view, and local-only pilot",()=>{
  assert.deepEqual(projects.map(p=>p.slug),expected);
  assert.equal(projects.filter(p=>p.status==="Aplicación").length,9);
  assert.equal(projects.find(p=>p.slug==="caja").route,"/lab/reconix/index.html");
  assert.equal(projects.find(p=>p.slug==="piloto-empresarial").route,null);
  assert.match(index,/Caja es una vista de Reconix/);
  assert.match(index,/no es un servicio público ni un ERP desplegado/);
  assert.match(index,/no representan clientes, datos reales ni resultados comerciales medidos/i);
  const htmlFiles=readdirSync(dir).filter(f=>f.endsWith(".html")).sort();
  assert.deepEqual(htmlFiles,["index.html",...expected.map(s=>s+".html")].sort());
  for(const project of projects){
    assert.ok(index.includes('href="./'+project.slug+'.html"'),project.slug);
    assert.equal(project.source,"docs/proyectos/"+project.slug+".md");
  }
});

test("every rendered guide matches its committed source digest and offers useful accessible navigation",()=>{
  for(const project of projects){
    const source=readFileSync(resolve(root,project.source));
    const digest=createHash("sha256").update(source).digest("hex");
    assert.equal(digest,project.sha256,project.slug);
    const doc=read(resolve(dir,project.slug+".html"));
    assert.ok(doc.includes('name="source-sha256" content="'+digest+'"'),project.slug);
    assert.match(doc,/<html lang="es">/);
    assert.match(doc,/<main id="contenido">/);
    assert.match(doc,/<nav class="breadcrumb" aria-label="Ruta de navegación">/);
    assert.match(doc,/<aside class="doc-toc" aria-label="Contenido de la guía">/);
    assert.match(doc,/<article aria-label="Guía técnica de /);
    assert.equal([...doc.matchAll(/<h1(?:\s|>)/g)].length,1,project.slug);
    assert.ok([...doc.matchAll(/<h[2-3](?:\s|>)/g)].length>=3,project.slug);
    assert.ok(doc.includes("https://github.com/Lomchas/portfolio-fullstack-ia/blob/main/"+project.source),project.slug);
    assert.match(doc,/datos ficticios/);
    if(project.route) assert.ok(doc.includes('href="'+project.route+'"'));
    else assert.match(doc,/Ejecución exclusivamente local/);
  }
});

test("static pages contain no scripts, remote assets, or unsafe links; local hrefs and fragments resolve",()=>{
  const pages=["index.html",...expected.map(s=>s+".html")];
  for(const file of pages){
    const doc=read(resolve(dir,file));
    assert.doesNotMatch(doc,/<(?:script|iframe|object|embed|img)\b/i,file);
    assert.doesNotMatch(doc,/\s(?:onload|onclick|onerror)=/i,file);
    for(const [,href] of doc.matchAll(/href="([^"]*)"/g)){
      assert.ok(href&&!/^\s*(?:javascript|data|file):/i.test(href)&&!href.startsWith("//"),href);
      if(href.startsWith("https://")) continue;
      const url=new URL(href,publicOrigin+"/lab/documentacion/"+file);
      assert.equal(url.origin,publicOrigin,href);
      if(url.pathname==="/"){
        assert.ok(existsSync(resolve(crm,"app/page.tsx")));
        continue;
      }
      const target=resolve(crm,"public",url.pathname.slice(1));
      assert.ok(existsSync(target),file+" -> "+href);
      if(url.hash&&url.pathname.endsWith(".html")){
        const id=decodeURIComponent(url.hash.slice(1));
        const escaped=id.replaceAll("&","&amp;").replaceAll('"',"&quot;");
        assert.ok(read(target).includes('id="'+escaped+'"'),file+" -> "+href);
      }
    }
  }
  const guide=read(resolve(crm,"public/lab/operaciones/index.html"));
  assert.ok(guide.includes('href="../documentacion/index.html"'));
  assert.ok(read(resolve(crm,"app/components/Sidebar.tsx")).includes('href="/lab/documentacion/index.html"'));
  const css=read(resolve(dir,"styles.css"));
  assert.match(css,/@media\(max-width:800px\)/);
  assert.match(css,/@media\(max-width:500px\)/);
  assert.match(css,/overflow:auto/);
});
