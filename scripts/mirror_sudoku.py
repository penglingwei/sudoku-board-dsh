#!/usr/bin/env python3
"""Mirror the public sudoku.coach play page for puzzle MaEw into a local, same-origin offline copy.

Source (fetched live or reused from the earlier capture when present):
  https://sudoku.coach/zh-cn/s/MaEw
  https://sudoku.coach/css/jCfXtZm-1776367508519.css
  https://sudoku.coach/js/jCfXtZs-1776367508519.js   (app/loader)
  https://sudoku.coach/js/jCfXtZb-1776367508519.js
  https://sudoku.coach/js/jCfXtZbs-1776367508519.js  (worker)
  https://sudoku.coach/js/jCfXtZf-1776367508519.js   (main app)
  plus the fonts/images they reference.

Output: dsh/plugins/sudoku-live/public/sudoku-coach/
  index.html, css/, js/, fonts/, img/, serviceWorker.js (no-op stub), ... 
All root-absolute asset paths are rewritten to the plugin mount prefix
`/sudoku-live/play/` so they resolve under the DSH Host route. App route links
(`/zh-cn/...`, `/beapi/...`, ...) are left untouched; gameplay uses the
inline `mainInitData` embedded in the page and needs none of them.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlparse

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dsh" / "plugins" / "sudoku-live" / "public" / "sudoku-coach"
PREFIX = "/sudoku-live/play/"
PAGE_URL = "https://sudoku.coach/zh-cn/s/MaEw"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"

# fetched files reused from the earlier capture when present, so the mirror is
# reproducible without re-downloading 3.4 MB every time
CACHE = {
    PAGE_URL: ROOT / ".browser" / "mirror" / "page.html",
    "https://sudoku.coach/css/jCfXtZm-1776367508519.css": ROOT / ".browser" / "mirror" / "app.css",
    "https://sudoku.coach/js/jCfXtZs-1776367508519.js": ROOT / ".browser" / "js" / "jCfXtZs-1776367508519.js",
    "https://sudoku.coach/js/jCfXtZb-1776367508519.js": ROOT / ".browser" / "js" / "jCfXtZb-1776367508519.js",
    "https://sudoku.coach/js/jCfXtZbs-1776367508519.js": ROOT / ".browser" / "js" / "jCfXtZbs-1776367508519.js",
    "https://sudoku.coach/js/jCfXtZf-1776367508519.js": ROOT / ".browser" / "js" / "jCfXtZf-1776367508519.js",
}

def fetch(url: str) -> bytes:
    cached = CACHE.get(url)
    if cached is not None and cached.exists():
        return cached.read_bytes()
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=40) as response:
        return response.read()

def save(rel: str, data: bytes) -> None:
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)

GUARDS = {"n": 0}
ROUTE = {"applied": 0}

def rewrite_js(text: str) -> str:
    # The app carries two anti-tamper / anti-embedding IIFEs that only allow
    # origins containing "dok" and "oa" (and ending in "ch"); on any local
    # origin they blank out globals (including Babel helpers) after the 205th
    # window property and the app never boots. Neutralize just those two guards
    # for this local, same-origin personal offline mirror.
    patched = []
    def drop_guard(pattern: str) -> None:
        nonlocal text
        text, n = re.subn(pattern, ";", text, count=1, flags=re.S)
        patched.append(n)
    drop_guard(r'\(function\(\)\{if\(window\[jX3xt\(\)\]\[jX3xu\(\)\]\.indexOf\(jX6u5\)<1-1\|\|window\[jX3xt\(\)\]\[jX3xu\(\)\]\.indexOf\(jX6u6\)<1-1\)\{.*?\}\}\)\(\);')
    drop_guard(r'\(function\(\)\{if\(jX3y0\(\)\.indexOf\("ud"\)<-2\+2\|\|!jX3y0\(\)\.endsWith\("ch"\)\)\{.*?\}\}\)\(\);')
    # two more origin-gated snippets on the same page: one swaps Math.min/Math.max,
    # the other replaces console.log with location.reload and setTimeout with a no-op
    for literal in (
        'if(!location.origin.endsWith("ach")){var jX6uf=Math.min;Math.min=Math.max;Math.max=jX6uf};',
        'if(!location.origin.endsWith("ach")){console.log=location.reload;setTimeout=function setTimeout(){}};',
        'if(!jX5ay.endsWith(jX3xn(jX6ss))&&!jX5ay.endsWith(jX3xn(jX6t7))){Math.floor=function(x){return 1}};',
    ):
        if literal in text:
            text = text.replace(literal, ';', 1)
            patched.append(1)
        else:
            patched.append(0)
    GUARDS["n"] += sum(patched)
    # static asset roots + the few public endpoints the play page calls during
    # boot -> mirror prefix (the Host/test server serves captured fixtures)
    for root in ("/img/", "/js/", "/css/", "/fonts/", "/audio/", "/sounds/",
                 "/beapi/", "/transClient/", "/lessonDefinitions/", "/achievements/"):
        text = text.replace(root, PREFIX + root.lstrip("/"))
    # no-op service worker in the mirror; avoid the original caching worker
    text = text.replace('"/serviceWorker.js"', '"' + PREFIX + 'serviceWorker.js"')
    # The mirror lives under /sudoku-live/play/ (no language/puzzle segments
    # in the URL). Make the app's URL parser (jX47) treat that path as the
    # original puzzle route /zh-cn/s/MaEw, and keep zh-cn as the fallback UI.
    text = text.replace('{jX3.jXr="en"}', '{jX3.jXr="zh-cn"}')
    new_route = ('if(!jX2hp){jX2hp=window.location.pathname;'
                 'if(jX2hp==="/sudoku-live/play/"||jX2hp==="/sudoku-live/play"||jX2hp==="/sudoku-live/play/index.html"){'
                 'jX2hp="/zh-cn/s/MaEw"}}'
                 'if(jX2hp[0]==="/"){jX2hp=jX2hp.substring(1)}')
    route_re = re.compile(r'if\(!jX2hp\)\{jX2hp=window\.location\.pathname\}if\(jX2hp\[0\][^)]*\)\{jX2hp=jX2hp\.substring\(1\)\}')
    text, route_n = route_re.subn(new_route, text, count=1)
    ROUTE["applied"] += route_n
    return text

def rewrite_css(text: str) -> str:
    for root in ("/img/", "/fonts/", "/audio/", "/sounds/"):
        text = text.replace("url(" + root, "url(" + PREFIX + root.lstrip("/"))
    return text

def collect_css_assets(css: str) -> set[str]:
    found = set()
    for m in re.finditer(r"url\(([^)]+)\)", css):
        raw = m.group(1).strip().strip('"\'')
        if raw.startswith("data:") or raw.startswith("http"):
            continue
        found.add(raw)
    return found

def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {"page": PAGE_URL, "files": {}, "fetched": []}

    page = fetch(PAGE_URL).decode("utf-8", "replace")
    # the page references cdnjs for a polyfill bundle; keep the mirror offline by
    # vendoring the same script locally (loaded before the four app bundles)
    polyfill = fetch("https://cdnjs.cloudflare.com/polyfill/v3/polyfill.min.js")
    save("vendor/polyfill.min.js", polyfill)
    manifest["fetched"].append("https://cdnjs.cloudflare.com/polyfill/v3/polyfill.min.js")
    manifest["files"]["vendor/polyfill.min.js"] = hashlib.sha256(polyfill).hexdigest()[:16]
    page = re.sub(r'<script src="https://cdnjs\.cloudflare\.com/polyfill/[^"]*" defer></script>',
                  '<script src="' + PREFIX + 'vendor/polyfill.min.js" defer></script>', page)
    # the web-app manifest is not needed for offline play
    page = re.sub(r'<link rel="manifest" href="/manifest\.json">\s*', "", page)
    # rewrite root-absolute static asset paths
    for root in ("/img/", "/js/", "/css/", "/fonts/", "/audio/", "/sounds/"):
        page = page.replace(root, PREFIX + root.lstrip("/"))
    save("index.html", page.encode("utf-8"))
    manifest["files"]["index.html"] = hashlib.sha256(page.encode()).hexdigest()[:16]

    # CSS
    css_url = "https://sudoku.coach/css/jCfXtZm-1776367508519.css"
    css = fetch(css_url).decode("utf-8", "replace")
    css_rel_assets = collect_css_assets(css)
    css = rewrite_css(css)
    save("css/jCfXtZm-1776367508519.css", css.encode("utf-8"))
    manifest["files"]["css/jCfXtZm-1776367508519.css"] = hashlib.sha256(css.encode()).hexdigest()[:16]

    # JS (four bundles)
    js_names = ["jCfXtZs-1776367508519.js", "jCfXtZb-1776367508519.js", "jCfXtZbs-1776367508519.js", "jCfXtZf-1776367508519.js"]
    for name in js_names:
        raw = fetch("https://sudoku.coach/js/" + name).decode("utf-8", "replace")
        rewritten = rewrite_js(raw)
        save("js/" + name, rewritten.encode("utf-8"))
        manifest["files"]["js/" + name] = hashlib.sha256(rewritten.encode()).hexdigest()[:16]
        manifest["fetched"].append("https://sudoku.coach/js/" + name)
    if GUARDS["n"] != 5:
        raise SystemExit(f"mirror: expected to neutralize 5 anti-tamper guards, got {GUARDS['n']}")
    manifest["guards_neutralized"] = GUARDS["n"]
    manifest["route_shim"] = ROUTE["applied"]
    if ROUTE["applied"] != 1:
        raise SystemExit(f"mirror: expected route shim once, got {ROUTE['applied']}")

    # assets referenced from CSS/HTML/JS
    assets: set[str] = set()
    for rel in css_rel_assets:
        # CSS is at css/<file>; ../img/... resolves to img/...
        norm = rel.replace("../", "")
        if norm.startswith("/"):
            norm = norm.lstrip("/")
        assets.add(norm)
    assets.update({
        "img/favicons/apple-touch-icon.png",
        "img/favicons/favicon-32x32.png",
        "img/favicons/favicon-16x16.png",
        "img/favicons/safari-pinned-tab.svg",
        "img/other/sudokuCoachFavicon.svg",
        "img/other/sudokuCoachLogo.svg",
        "img/other/Discord_logo.svg",
        "img/other/portrait.png",
        "img/other/stripeWordmarkBlurple.svg",
        "img/other/payment/apple_logo_white.svg",
        "img/other/payment/bmc-new-logo.png",
        "img/other/payment/google_g_logo.svg",
        "img/other/payment/mastercard.svg",
        "img/other/payment/visa.svg",
        "img/social-media/bxl-facebook.svg",
        "img/social-media/bxl-instagram-alt.svg",
        "img/social-media/bxl-tiktok.svg",
        "img/social-media/bxl-youtube.svg",
    })
    fonts = [
        "fonts/baloo-paaji-2-latin.woff2",
        "fonts/baloo-paaji-2-latinext.woff2",
        "fonts/comic-neue.woff2",
        "fonts/material-icons-outlined.woff2",
        "fonts/material-icons.woff2",
        "fonts/yrsa-latin.woff2",
        "fonts/yrsa-latinext.woff2",
    ]
    for rel in sorted(assets) + fonts:
        url = "https://sudoku.coach/" + rel
        try:
            data = fetch(url)
        except Exception as error:  # pragma: no cover - optional decorative assets
            print("skip", rel, error, file=sys.stderr)
            continue
        save(rel, data)
        manifest["fetched"].append(url)
        manifest["files"][rel] = hashlib.sha256(data).hexdigest()[:16]

    # public endpoints the play page calls while booting (captured once; the
    # card renders from mainInitData, these are just boot/translation/status)
    api_paths = [
        "beapi/get-version",
        "beapi/get-holiday-collection-data",
        "transClient/zh-cn.json",
        "lessonDefinitions/lessonDefinitions_zh-cn.json",
        "transClient/en.json",
        "lessonDefinitions/lessonDefinitions_en.json",
        "beapi/active-user/basic-info",
        "achievements/achievements_zh-cn.json",
        "beapi/get-global-achievements",
        "beapi/get-sudoku/MaEw",
    ]
    for rel in api_paths:
        url = "https://sudoku.coach/" + rel
        try:
            data = fetch(url)
        except Exception as error:  # pragma: no cover
            print("skip api", rel, error, file=sys.stderr)
            continue
        save("api/" + rel, data)
        manifest["fetched"].append(url)
        manifest["files"]["api/" + rel] = hashlib.sha256(data).hexdigest()[:16]

    # no-op service worker for the mirror scope (never caches or intercepts fetches)
    sw = "// sudoku-live mirror: intentionally inert service worker (no fetch handler, no caches).\nself.addEventListener('install', () => { self.skipWaiting() })\nself.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()) })\n"
    save("serviceWorker.js", sw.encode("utf-8"))
    manifest["files"]["serviceWorker.js"] = hashlib.sha256(sw.encode()).hexdigest()[:16]

    (OUT / "mirror-source.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print("mirrored", len(manifest["files"]), "files,", round(total / 1024 / 1024, 2), "MiB ->", OUT)

if __name__ == "__main__":
    main()
