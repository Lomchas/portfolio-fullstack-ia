#!/usr/bin/env python3
"""Generate tracked, static Spanish documentation from docs/proyectos/*.md.

Run from anywhere with Python 3.12 + Pandoc 3.x (no network or runtime service).
Publishing serves the checked-in HTML; Vercel does not need Pandoc.
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SOURCE = ROOT / "docs" / "proyectos"
OUT = HERE.parent / "public" / "lab" / "documentacion"
REPO = "https://github.com/Lomchas/portfolio-fullstack-ia"
PORTFOLIO = "https://portfolio-daniellosada.vercel.app/web-portfolio"
PROJECTS = (
    ("campo", "Campo", "Inspección y recepción", "Recepción", "/lab/campo/index.html", "Aplicación"),
    ("guardia", "Guardia", "Incidencias y entrega de turno", "Recepción", "/lab/guardia/index.html", "Aplicación"),
    ("conteo", "Conteo", "Inventario físico y diferencias", "Recepción", "/lab/conteo/index.html", "Aplicación"),
    ("norte", "Norte", "Redistribución y ajuste de inventario", "Recepción", "/lab/norte/index.html", "Aplicación"),
    ("abasto", "Abasto", "Reposición y presupuesto de compra", "Recepción", "/lab/abasto/index.html", "Aplicación"),
    ("crm", "CRM", "Ventas, cotizaciones y órdenes", "Venta", "/", "Aplicación"),
    ("reconix", "Reconix", "Conciliación y revisión de obligaciones", "Venta", "/lab/reconix/index.html", "Aplicación"),
    ("caja", "Caja", "Resumen de revisión de cobros", "Venta", "/lab/reconix/index.html", "Módulo de Reconix"),
    ("orbita", "Órbita", "Planificación y preparación de pedidos", "Despacho", "/lab/orbita/index.html", "Aplicación"),
    ("ruta", "Ruta", "Optimización de recorridos y capacidad", "Despacho", "/lab/ruta/index.html", "Aplicación"),
    ("piloto-empresarial", "Piloto empresarial", "Incidencias, inventario y autorización por rol", "Piloto", None, "Solo local"),
)
GROUPS = (
    ("Recepción", "Recepción, calidad e inventario", "Cinco herramientas para inspeccionar, contar y decidir la reposición."),
    ("Venta", "Venta y control de cobros", "Cotizaciones, obligaciones y conciliación revisada. Caja es una vista de Reconix."),
    ("Despacho", "Planificación y despacho", "Preparación de órdenes y rutas con restricciones."),
    ("Piloto", "Arquitectura empresarial local", "Prototipo Python/SQLite separado; no es un servicio público ni un ERP desplegado."),
)
SLUGS = {p[0] for p in PROJECTS}
ESC = lambda s: html.escape(str(s), quote=True)


def pandoc(*args: str, content: str) -> str:
    return subprocess.run(["pandoc", *args], input=content, text=True, encoding="utf-8", check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def inline_text(node) -> str:
    if isinstance(node, list):
        return "".join(inline_text(n) for n in node)
    if isinstance(node, dict):
        kind, c = node.get("t"), node.get("c")
        if kind in {"Str", "Math"}:
            return c if isinstance(c, str) else c[-1]
        if kind in {"Space", "SoftBreak", "LineBreak"}:
            return " "
        if kind == "Code":
            return c[1]
        if kind in {"Link", "Image", "Span"}:
            return inline_text(c[1])
        return inline_text(c)
    return ""


def local_link(target: str, source: Path) -> str | None:
    # Never emit scheme-relative, file, data, javascript or other non-web links.
    parts = urlsplit(target)
    if parts.scheme:
        if parts.scheme.lower() not in {"https", "http"} or not parts.hostname or parts.username or parts.password:
            raise ValueError(f"{source.name}: URL no admitida: {target}")
        if parts.scheme.lower() == "http":
            # Instructions may include a local developer URL; display it as text, not a clickable request.
            if parts.hostname in {"localhost", "127.0.0.1", "::1"}:
                return None
            raise ValueError(f"{source.name}: usa HTTPS para un enlace externo: {target}")
        return target
    if parts.netloc or target.startswith("/") or chr(92) in target:
        raise ValueError(f"{source.name}: enlace absoluto no admitido: {target}")
    if not parts.path:
        if parts.fragment and not parts.query:
            return "#" + quote(unquote(parts.fragment), safe="-_~.")
        raise ValueError(f"{source.name}: enlace vacío o no admitido: {target}")
    dest = (source.parent / unquote(parts.path)).resolve()
    if not dest.is_relative_to(ROOT) or any(part.startswith(".") for part in dest.relative_to(ROOT).parts):
        raise ValueError(f"{source.name}: ruta fuera de fuentes públicas: {target}")
    if not dest.exists():
        raise ValueError(f"{source.name}: destino relativo inexistente: {target}")
    suffix = ("#" + quote(unquote(parts.fragment), safe="-_.~")) if parts.fragment else ""
    if parts.query:
        raise ValueError(f"{source.name}: consulta no admitida en enlace relativo: {target}")
    if dest.parent == SOURCE and dest.stem in SLUGS and dest.suffix == ".md":
        return dest.stem + ".html" + suffix
    kind = "tree" if dest.is_dir() else "blob"
    return f"{REPO}/{kind}/main/{quote(dest.relative_to(ROOT).as_posix(), safe='/')}{suffix}"


def clean_ast(node, source: Path):
    if isinstance(node, list):
        return [clean_ast(n, source) for n in node]
    if not isinstance(node, dict):
        return node
    kind = node.get("t")
    if kind in {"RawBlock", "RawInline", "Image"}:
        raise ValueError(f"{source.name}: HTML crudo e imágenes remotas no se permiten en documentación")
    if kind == "Link":
        c = node["c"]
        url = local_link(c[2][0], source)
        if url is None:
            # Keep local URLs legible without navigation or automatic requests.
            return {"t": "Span", "c": [["", [], []], clean_ast(c[1], source)]}
        return {"t": "Link", "c": [["", [], []], clean_ast(c[1], source), [url, c[2][1]]]}
    if kind == "Header":
        level, attrs, content = node["c"]
        # Heading levels are adjusted after the document H1 is removed.
        return {"t": kind, "c": [level, [attrs[0], [], []], clean_ast(content, source)]}
    return {k: clean_ast(v, source) for k, v in node.items()}


def shell(title: str, description: str, body: str, digest: str = "") -> str:
    source_hash = f'\n<meta name="source-sha256" content="{ESC(digest)}">' if digest else ""
    return f"""<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="description" content="{ESC(description)}">{source_hash}
<title>{ESC(title)} · Documentación Daniel Losada</title>
<link rel="stylesheet" href="../operaciones/styles.css"><link rel="stylesheet" href="./styles.css">
</head>
<body>
<a href="#contenido" class="skip">Saltar al contenido</a>
<header class="top"><a class="brand" href="./index.html"><span class="mark" aria-hidden="true">DL</span><span>Portafolio · Daniel Losada<small>Centro de documentación</small></span></a>
<nav aria-label="Navegación principal"><a href="./index.html">Documentación</a><a href="../operaciones/index.html">Casos conectados</a><a href="{PORTFOLIO}">Portafolio</a></nav></header>
{body}
<footer><span>Daniel Losada · Documentación de prototipos técnicos</span><nav aria-label="Recursos"><a href="{REPO}">Código fuente</a><a href="../operaciones/index.html">Guía de casos</a></nav></footer>
</body>
</html>
"""


def card(project) -> str:
    slug, name, description, _, route, status = project
    demo = f'<a class="card-demo" href="{route}">Abrir demostración</a>' if route else '<span class="small">Sin demo pública</span>'
    return f'''<li class="doc-card"><span class="pill">{ESC(status)}</span><h3>{ESC(name)}</h3><p>{ESC(description)}</p><div class="card-actions"><a class="primary" href="./{slug}.html">Leer guía de {ESC(name)}</a>{demo}</div></li>'''


def index_page() -> str:
    groups = []
    for group, heading, explanation in GROUPS:
        group_id = group.lower()
        cards = "\n".join(card(p) for p in PROJECTS if p[3] == group)
        groups.append(f'<section id="{group_id}" class="doc-group" aria-labelledby="{group_id}-title"><h2 id="{group_id}-title">{ESC(heading)}</h2><p class="small">{ESC(explanation)}</p><ul class="doc-grid">{cards}</ul></section>')
    body = f'''<main id="contenido">
<section class="docs-hero" aria-labelledby="index-title"><p class="eyebrow"><span class="dot" aria-hidden="true"></span> CONOCE LA SUITE POR DENTRO</p><h1 id="index-title">Documentación, <span>proyecto a proyecto.</span></h1><p>Nueve aplicaciones, una vista de cobros integrada y un piloto empresarial local. Cada guía explica el problema, uso, arquitectura, pruebas, límites y próximos pasos de su componente.</p><p class="small">Las demostraciones usan escenarios ficticios. No representan clientes, datos reales ni resultados comerciales medidos.</p>
<nav class="doc-nav" aria-label="Categorías" >{"".join(f'<a class="secondary" href="#{group.lower()}">{ESC(group)}</a>' for group, _, _ in GROUPS)}<a class="secondary" href="../operaciones/index.html">Tres casos conectados</a></nav></section>
{"".join(groups)}
<section class="info"><h2>Fuentes y mantenimiento</h2><p>Las guías individuales se conservan en <a href="{REPO}/tree/main/docs/proyectos">Markdown dentro del repositorio</a>. Las páginas estáticas se generan desde esas fuentes, sin enviar información a ningún servicio. El estado de publicación se verifica por commit y las instrucciones distinguen demostración, código disponible y mejoras futuras.</p></section></main>'''
    return shell("Índice de proyectos", "Guías técnicas independientes de nueve aplicaciones, Caja y un piloto local.", body)


def project_page(project) -> tuple[str, str]:
    slug, name, description, group, route, status = project
    source = SOURCE / (slug + ".md")
    if not source.is_file():
        raise FileNotFoundError(f"Falta la fuente {source.relative_to(ROOT)}")
    raw = source.read_bytes()
    doc = json.loads(pandoc("--from=gfm-raw_html", "--to=json", content=raw.decode("utf-8")))
    doc["meta"] = {}
    blocks = clean_ast(doc["blocks"], source)
    main_title = name
    if blocks and blocks[0].get("t") == "Header" and blocks[0]["c"][0] == 1:
        main_title = inline_text(blocks.pop(0)["c"][2]).strip()
    if not main_title:
        raise ValueError(f"{source.name}: heading vacío")
    headings = []
    seen = set()
    for node in blocks:
        if node.get("t") != "Header":
            continue
        level, attrs, content = node["c"]
        if not attrs[0] or attrs[0] in seen:
            raise ValueError(f"{source.name}: ancla de título duplicada o vacía")
        seen.add(attrs[0])
        node["c"][0] = max(2, level)
        if level <= 3:
            headings.append((max(2, level), attrs[0], inline_text(content)))
    if len(headings) < 3:
        raise ValueError(f"{source.name}: guía incompleta (menos de tres secciones)")
    doc["blocks"] = blocks
    article = pandoc("--from=json", "--to=html5", "--wrap=none", "--no-highlight", content=json.dumps(doc, ensure_ascii=False))
    toc = "".join(f'<li class="toc-level-{level}"><a href="#{ESC(quote(anchor, safe="-_.~"))}">{ESC(label)}</a></li>' for level, anchor, label in headings)
    group_projects = [p for p in PROJECTS if p[3] == group and p[0] != slug]
    related = "".join(f'<a class="secondary" href="./{other[0]}.html">{ESC(other[1])}</a>' for other in group_projects)
    demo = f'<a class="primary" href="{route}">{"Abrir Reconix (Caja)" if slug == "caja" else "Abrir demostración"}</a>' if route else '<strong class="pill">Ejecución exclusivamente local</strong>'
    source_url = f"{REPO}/blob/main/docs/proyectos/{slug}.md"
    body = f'''<main id="contenido">
<nav class="breadcrumb" aria-label="Ruta de navegación"><a href="./index.html">Documentación</a> <span aria-hidden="true">/</span> <a href="./index.html#{group.lower()}">{ESC(group)}</a> <span aria-hidden="true">/</span> <span aria-current="page">{ESC(name)}</span></nav>
<header class="docs-hero project-hero"><p class="eyebrow">{ESC(status)} · GUÍA INDEPENDIENTE</p><h1>{ESC(main_title)}</h1><p>{ESC(description)}.</p><p class="small">Usa datos ficticios y consulta límites, pruebas y requisitos del módulo antes de cualquier uso real.</p><div class="actions">{demo}<a class="secondary" href="{source_url}">Fuente Markdown en GitHub</a></div></header>
<div class="doc-layout"><aside class="doc-toc" aria-label="Contenido de la guía"><h2>En esta guía</h2><ol>{toc}</ol></aside>
<article aria-label="Guía técnica de {ESC(name)}" class="doc-article">{article}</article></div>
<section class="info"><h2>Explora más documentación</h2><div class="actions"><a class="primary" href="./index.html">Todos los proyectos</a>{related}<a class="secondary" href="../operaciones/index.html">Casos conectados</a></div></section></main>'''
    digest = hashlib.sha256(raw).hexdigest()
    return shell(name, description, body, digest), digest


def main():
    # Build everything in memory first: a malformed/incomplete guide cannot leave half a site.
    pages = {"index.html": index_page()}
    manifest = []
    for project in PROJECTS:
        slug, name, description, group, route, status = project
        pages[slug + ".html"], digest = project_page(project)
        manifest.append({"slug": slug, "name": name, "description": description, "group": group,
                         "route": route, "status": status, "source": f"docs/proyectos/{slug}.md",
                         "sha256": digest})
    pages["manifest.json"] = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    OUT.mkdir(parents=True, exist_ok=True)
    for filename, content in pages.items():
        (OUT / filename).write_text(content, encoding="utf-8", newline="\n")
    print(f"Generadas {len(PROJECTS)} guías individuales y el índice: {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
