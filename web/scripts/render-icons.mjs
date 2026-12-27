#!/usr/bin/env node
/**
 * Regenerate the app-icon PNG exports from the SVG sources in web/icons/.
 *
 *   node web/scripts/render-icons.mjs          # needs Chrome + macOS `sips`
 *   CHROME_PATH=/path/to/chrome node web/scripts/render-icons.mjs
 *
 * Sources (edit these, then rerun):
 *   web/icons/icon.svg            full-bleed 1024 master (「卡通棋盘 / Playful Board」 v6) → apple-touch-icon-{180,167,152,120}-v8.png (+ legacy apple-touch-icon.png), icon-192/512 (-v8 + legacy), icon-maskable-512 (-v8 + legacy), artifacts/icon/icon-1024.png
 *   web/icons/icon-maskable.svg   safe-zone variant (content scaled 0.80) → icon-maskable-512
 *   web/icons/favicon.svg         rounded transparent-corner tab icon → favicon-32, favicon-16
 *
 * The PNGs are checked in (the build copies them verbatim); this script only makes
 * re-rendering reproducible. Chrome is used for exact SVG/font rendering ("数" in
 * Songti SC); `sips` downscales. On non-macOS hosts, render the 1024 masters with
 * Chrome and downscale with any image tool to the sizes listed above.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const WEB = resolve(HERE, '..')
const ICONS = join(WEB, 'icons')
const ART = resolve(WEB, '..', 'artifacts', 'icon')

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean)
  for (const c of candidates) if (existsSync(c)) return c
  try {
    const base = join(homedir(), '.cache', 'ms-playwright')
    for (const d of readdirSync(base)) {
      if (!/^chromium_headless_shell-/.test(d)) continue
      const p = join(base, d, 'chrome-headless-shell')
      if (existsSync(p)) return p
    }
  } catch { /* ignore */ }
  return null
}

const chrome = findChrome()
if (!chrome) {
  console.error('render-icons: no Chrome found — set CHROME_PATH to a Chrome/Chromium binary.')
  process.exit(1)
}
const sips = spawnSync('which', ['sips'], { encoding: 'utf8' })
const hasSips = sips.status === 0
if (!hasSips) console.warn('render-icons: sips not found — rendering 1024 masters only (downscale manually).')

const tmp = mkdtempSync(join(tmpdir(), 'sudoku-icons-'))
const page = (svg, transparent) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:${transparent ? 'transparent' : '#000'};overflow:hidden}svg{display:block;width:1024px;height:1024px}</style></head><body>${svg}</body></html>`
function render(svgFile, outPng, transparent) {
  const html = join(tmp, 'render.html')
  writeFileSync(html, page(readFileSync(join(ICONS, svgFile), 'utf8'), transparent))
  const args = ['--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1024,1024', '--screenshot=' + outPng]
  if (transparent) args.push('--default-background-color=00000000')
  args.push('file://' + html)
  const r = spawnSync(chrome, args, { encoding: 'utf8' })
  if (r.status !== 0 || !existsSync(outPng)) throw new Error('chrome render failed for ' + svgFile + ': ' + (r.stderr || '').slice(0, 300))
}
function resize(src, size, out) {
  if (!hasSips) return
  execFileSync('sips', ['-z', String(size), String(size), src, '--out', out], { stdio: 'ignore' })
}

mkdirSync(ART, { recursive: true })
const master = join(tmp, 'master.png')
const maskable = join(tmp, 'maskable.png')
const favicon = join(tmp, 'favicon.png')
render('icon.svg', master, false)
render('icon-maskable.svg', maskable, false)
render('favicon.svg', favicon, true)

const targets = [
  // iOS picks the apple-touch-icon matching the device: iPhone 180, iPad Pro 167, iPad 152, small 120.
  // New `-v7` filenames for the v6 「卡通棋盘 / Playful Board」 design (2026-12-27 daytime) bust
  // iOS's home-screen icon cache again — the -v5 URLs were already cached from the v4 mascot
  // icon; the legacy apple-touch-icon.png (and the site-root fallback) are updated too.
  [master, 180, join(ICONS, 'apple-touch-icon-180-v8.png')],
  [master, 167, join(ICONS, 'apple-touch-icon-167-v8.png')],
  [master, 152, join(ICONS, 'apple-touch-icon-152-v8.png')],
  [master, 120, join(ICONS, 'apple-touch-icon-120-v8.png')],
  // legacy / root fallbacks iOS probes when links are cached or missed (all kept on v6 art)
  [master, 180, join(ICONS, 'apple-touch-icon.png')],
  [master, 180, join(ICONS, 'apple-touch-icon-180x180.png')],
  [master, 180, join(ICONS, 'apple-touch-icon-precomposed.png')],
  // manifest icons: fresh `-v8` filenames (Android/Chrome home-screen uses manifest src URLs,
  // so renaming is what actually busts an old cached v5 icon) + legacy names kept updated
  [master, 192, join(ICONS, 'icon-192-v8.png')],
  [master, 512, join(ICONS, 'icon-512-v8.png')],
  [maskable, 512, join(ICONS, 'icon-maskable-512-v8.png')],
  [master, 192, join(ICONS, 'icon-192.png')],
  [master, 512, join(ICONS, 'icon-512.png')],
  [maskable, 512, join(ICONS, 'icon-maskable-512.png')],
  // tab icon / top-left brand mark: the SIMPLIFIED small-size design (thick ink grid + big blue 5)
  [favicon, 32, join(ICONS, 'favicon-32.png')],
  [favicon, 16, join(ICONS, 'favicon-16.png')],
]
for (const [src, size, out] of targets) resize(src, size, out)
for (const [src, out] of [[master, join(ART, 'icon-1024.png')], [maskable, join(ART, 'icon-maskable-1024.png')], [favicon, join(ART, 'favicon-1024.png')]]) {
  if (hasSips) execFileSync('sips', ['-z', '1024', '1024', src, '--out', out], { stdio: 'ignore' })
  else writeFileSync(out, readFileSync(src))
}
rmSync(tmp, { recursive: true, force: true })
console.log('render-icons: wrote', targets.map((t) => t[2].replace(WEB + '/', '')).join(', '), '+ artifacts/icon masters')
