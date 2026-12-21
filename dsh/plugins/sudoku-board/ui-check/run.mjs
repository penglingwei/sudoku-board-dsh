#!/usr/bin/env node
/**
 * sudoku-board real-browser UI detector.
 *
 * Renders the REAL `BoardFence` from `client.js` with real React 19 in
 * headless Chrome, then checks layout, fills, grid/outline, borders (orientation
 * derived from the drawn lines), frames, digits/candidates/clues, the metadata
 * tag row and its click/feedback modes, and console/page errors.
 *
 * Usage:
 *   node dsh/plugins/sudoku-board/ui-check/run.mjs [--spec <file>]... [--width <px>]...
 *        [--out <dir>] [--json] [--keep] [--self-test] [--chrome <path>]
 *
 * Dependencies (react@19, react-dom@19, esbuild@0.28.2) are auto-installed into
 * ~/.cache/sudoku-board-ui (override: SUDOKU_UI_DEPS=<dir>).
 */
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expectedFromRaw, checkAll, checkPin, checkPinDesktop, checkSidebar, runSelfTests, DARK_THEME, darkFillFor } from './checks.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PLUGIN_ROOT = path.resolve(__dirname, '..')
const WORKSPACE_ROOT = path.resolve(PLUGIN_ROOT, '..', '..', '..')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const JSON_OUT = process.argv.includes('--json')

function log(line) {
  if (!JSON_OUT) console.log(line)
}
function logErr(line) {
  process.stderr.write(line + '\n')
}

/* ------------------------------------------------------------------- args */

function usage() {
  return [
    'Usage: node dsh/plugins/sudoku-board/ui-check/run.mjs [options]',
    '',
    'Options:',
    '  --spec <file>      Render + check this fence JSON file (repeatable).',
    '                     Default: examples/hint-H.json + ui-check/fixtures/*.json',
    '  --width <px>       Chat column width(s) to test (repeatable / comma list). Default: 760,420',
    '  --out <dir>        Screenshot directory. Default: <workspace>/artifacts/ui-card',
    '  --json             Print a single JSON report to stdout (no PASS/FAIL lines).',
    '  --keep             Keep the temporary harness dir + Chrome profile for debugging.',
    '  --self-test        Run only the pure border-checker self-tests (no browser).',
    '  --classic          Run classic-Sudoku checks on seed/Mefr.json (givens, 3×3 boxes,',
    '                     hidden colour/border tools, card + sidebar + pinned) instead of specs.',
    '  --chrome <path>    Chrome/Chromium binary (also: CHROME_PATH env).',
    '  --help             Show this help.',
  ].join('\n')
}

function parseArgs(argv) {
  const opts = {
    specs: [], widths: [], out: null, json: false, keep: false, selfTest: false, classic: false, chrome: null, help: false,
  }
  let widthGiven = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error('missing value for ' + arg)
      i += 1
      return argv[i]
    }
    if (arg === '--spec') opts.specs.push(next())
    else if (arg === '--width') {
      widthGiven = true
      for (const part of next().split(',')) {
        const n = Number(part.trim())
        if (!Number.isFinite(n) || n < 280 || n > 1400) throw new Error('--width must be 280..1400, got ' + JSON.stringify(part))
        opts.widths.push(Math.round(n))
      }
    } else if (arg === '--out') opts.out = next()
    else if (arg === '--json') opts.json = true
    else if (arg === '--keep') opts.keep = true
    else if (arg === '--self-test' || arg === '--self-test-borders') opts.selfTest = true
    else if (arg === '--classic') opts.classic = true
    else if (arg === '--chrome') opts.chrome = next()
    else if (arg === '--help' || arg === '-h') opts.help = true
    else throw new Error('unknown option ' + JSON.stringify(arg))
  }
  if (!widthGiven) opts.widths = [760, 420]
  if (opts.widths.length === 0) opts.widths = [760, 420]
  return opts
}

/* ------------------------------------------------------------------- deps */

function ensureDeps() {
  const depsRoot = process.env.SUDOKU_UI_DEPS
    ? path.resolve(process.env.SUDOKU_UI_DEPS)
    : path.join(os.homedir(), '.cache', 'sudoku-board-ui')
  const nodeModules = path.join(depsRoot, 'node_modules')
  const missing = ['react', 'react-dom', 'esbuild'].filter((pkg) => !fs.existsSync(path.join(nodeModules, pkg, 'package.json')))
  if (missing.length > 0) {
    logErr('[deps] installing react@19 react-dom@19 esbuild@0.28.2 into ' + depsRoot + ' …')
    fs.mkdirSync(depsRoot, { recursive: true })
    const pkgPath = path.join(depsRoot, 'package.json')
    if (!fs.existsSync(pkgPath)) {
      fs.writeFileSync(pkgPath, JSON.stringify({ name: 'sudoku-board-ui-deps', private: true, version: '1.0.0' }, null, 2) + '\n')
    }
    const res = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--no-save', 'react@19', 'react-dom@19', 'esbuild@0.28.2'], {
      cwd: depsRoot, encoding: 'utf8', timeout: 240000,
    })
    if (res.error) throw new Error('npm install failed to start: ' + res.error.message)
    if (res.status !== 0) throw new Error('npm install exited ' + String(res.status) + ': ' + String(res.stderr || res.stdout || '').slice(-800))
    const stillMissing = ['react', 'react-dom', 'esbuild'].filter((pkg) => !fs.existsSync(path.join(nodeModules, pkg, 'package.json')))
    if (stillMissing.length > 0) throw new Error('npm install did not provide: ' + stillMissing.join(', '))
  }
  return { depsRoot, nodeModules }
}

/* ----------------------------------------------------------------- chrome */

function whichSync(name) {
  const res = spawnSync('which', [name], { encoding: 'utf8' })
  if (res.status === 0 && res.stdout.trim() !== '') return res.stdout.trim()
  return null
}

function findChrome(explicit) {
  const candidates = []
  if (explicit) candidates.push(explicit)
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH)
  if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium')
    candidates.push('/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary')
    candidates.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')
  }
  const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright')
  try {
    for (const entry of fs.readdirSync(pwCache).sort()) {
      if (entry.startsWith('chromium_headless_shell-')) {
        candidates.push(path.join(pwCache, entry, 'chrome-headless-shell'))
        candidates.push(path.join(pwCache, entry, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'))
        candidates.push(path.join(pwCache, entry, 'chrome-headless-shell-mac-x64', 'chrome-headless-shell'))
        candidates.push(path.join(pwCache, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'))
      }
      if (entry.startsWith('chromium-')) {
        candidates.push(path.join(pwCache, entry, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'))
        candidates.push(path.join(pwCache, entry, 'chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'))
        candidates.push(path.join(pwCache, entry, 'chrome-linux', 'chrome'))
        candidates.push(path.join(pwCache, entry, 'chrome-linux64', 'chrome'))
      }
    }
  } catch {}
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']) {
    const found = whichSync(name)
    if (found) candidates.push(found)
  }
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c) && fs.statSync(c).isFile()) return c
    } catch {}
  }
  throw new Error('No Chrome/Chromium binary found. Set CHROME_PATH or pass --chrome <path>. Tried: ' + candidates.join(', '))
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    let attempts = 0
    const tryOnce = () => {
      attempts += 1
      const srv = net.createServer()
      srv.unref()
      srv.once('error', (err) => {
        if (attempts < 12) tryOnce()
        else reject(err)
      })
      srv.listen(0, '127.0.0.1', () => {
        const port = srv.address().port
        srv.close(() => {
          // Never touch the ports other agents use (9350: lead's browser, 9222: scripts/browser.mjs).
          if (port === 9350 || port === 9222) tryOnce()
          else resolve(port)
        })
      })
    }
    tryOnce()
  })
}

function parsePng(buf) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  const validPng = buf.length > 24 && sig.every((b, i) => buf[i] === b)
  let pngWidth = 0
  let pngHeight = 0
  if (validPng) {
    pngWidth = buf.readUInt32BE(16)
    pngHeight = buf.readUInt32BE(20)
  }
  return { validPng, pngWidth, pngHeight, bytes: buf.length }
}

/* -------------------------------------------------------------------- CDP */

class CDP {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    this.errorEvents = []
    ws.addEventListener('message', (ev) => {
      let msg
      try {
        msg = JSON.parse(ev.data)
      } catch {
        return
      }
      if (msg.id) {
        const p = this.pending.get(msg.id)
        if (!p) return
        this.pending.delete(msg.id)
        if (msg.error) p.reject(new Error(String(msg.error.code) + ': ' + String(msg.error.message)))
        else p.resolve(msg.result)
        return
      }
      this.onEvent(msg.method, msg.params || {})
    })
    ws.addEventListener('close', () => {
      for (const p of this.pending.values()) p.reject(new Error('CDP websocket closed'))
      this.pending.clear()
    })
  }
  pushError(source, text) {
    this.errorEvents.push({ source, text: String(text || '').slice(0, 1200) })
  }
  onEvent(method, params) {
    if (method === 'Runtime.exceptionThrown') {
      const d = params.exceptionDetails || {}
      const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown exception'
      this.pushError('exception', String(desc))
    } else if (method === 'Runtime.consoleAPICalled') {
      if (params.type === 'error' || params.type === 'assert') {
        const text = (params.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type || ''))).join(' ')
        this.pushError('console.' + params.type, text)
      }
    } else if (method === 'Log.entryAdded') {
      const entry = params.entry || {}
      if (entry.level === 'error') {
        const text = String(entry.text || '') + (entry.url ? ' (' + entry.url + ')' : '')
        if (!/favicon\.ico/i.test(text)) this.pushError('log', text)
      }
    }
  }
  send(method, params = {}) {
    const id = this.nextId
    this.nextId += 1
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      try {
        this.ws.send(JSON.stringify({ id, method, params }))
      } catch (err) {
        this.pending.delete(id)
        reject(err)
      }
    })
  }
}

async function evalAsync(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  })
  if (res.exceptionDetails) {
    const d = res.exceptionDetails
    const detail = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown'
    throw new Error('page JS exception: ' + String(detail).split('\n').slice(0, 4).join(' | '))
  }
  return res.result ? res.result.value : undefined
}

/* ------------------------------------------------------------------ harness */

function buildHarness({ deps, tmpRoot, clientPath, uiDir }) {
  const entryPath = path.join(tmpRoot, 'entry.js')
  const template = fs.readFileSync(path.join(uiDir, 'harness-entry.js'), 'utf8')
  const entry = template.replace("'__SUDOKU_CLIENT_MODULE__'", JSON.stringify(clientPath))
  if (entry === template) throw new Error('harness-entry.js placeholder not found')
  fs.writeFileSync(entryPath, entry)

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>sudoku-board ui-check harness</title>
<style>
  :root {
    --dsw-alias-bg-base: #ffffff;
    --dsw-alias-card-fill: #ffffff;
    --dsw-alias-border-l3: rgba(127,127,127,.28);
    --dsw-alias-label-primary: #1b2230;
    --dsw-alias-label-secondary: #5f6b7c;
    --dsw-alias-bg-module-platform: #ffffff;
    --dsw-alias-border-l2: rgba(0,0,0,.12);
  }
  body[data-ds-dark-theme] {
    --dsw-alias-bg-base: #151517;
    --dsw-alias-card-fill: #19212c;
    --dsw-alias-border-l3: rgba(190,205,225,.24);
    --dsw-alias-label-primary: #eef3f9;
    --dsw-alias-label-secondary: #aebacb;
    --dsw-alias-bg-module-platform: #202a37;
    --dsw-alias-border-l2: rgba(190,205,225,.24);
    background: #151517;
    color: #eef3f9;
  }
  body[data-ds-dark-theme] .chat { background: #0f151d; box-shadow: 0 0 0 1px #26303d; }
  html, body { margin: 0; padding: 0; }
  body {
    background: #f4f5f7;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #page { padding: 20px 0 28px; }
  .chat {
    margin: 0 auto;
    background: #ffffff;
    box-sizing: border-box;
    padding: 16px;
    border-radius: 14px;
    box-shadow: 0 0 0 1px #e2e6eb;
  }
</style>
<script>
  window.__errors = [];
  window.addEventListener('error', function (e) {
    window.__errors.push('error: ' + (e.message || (e.error && e.error.message) || String(e.error || 'unknown')) + (e.filename ? ' @ ' + e.filename + ':' + e.lineno : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    window.__errors.push('unhandledrejection: ' + (e.reason && e.reason.message ? e.reason.message : String(e.reason)));
  });
  window.__ModuleLoader__ = { load: function (def) { window.__sudokuDef = def; } };
</script>
</head>
<body>
<div id="page"><div id="root"></div></div>
<script src="bundle.js"></script>
</body>
</html>
`
  fs.writeFileSync(path.join(tmpRoot, 'index.html'), html)

  const requireDeps = createRequire(path.join(deps.depsRoot, 'package.json'))
  const esbuild = requireDeps('esbuild')
  return esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome100'],
    outfile: path.join(tmpRoot, 'bundle.js'),
    nodePaths: [deps.nodeModules],
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
    absWorkingDir: tmpRoot,
  }).then(() => ({ htmlPath: path.join(tmpRoot, 'index.html'), bundleBytes: fs.statSync(path.join(tmpRoot, 'bundle.js')).size }))
}

async function launchChrome(chromePath, port, profileDir, extraArgs) {
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--disable-default-apps',
    '--mute-audio',
    '--hide-crash-restore-bubble',
    '--window-size=1000,1300',
    '--force-device-scale-factor=1',
    '--remote-debugging-port=' + String(port),
    '--remote-allow-origins=*',
    '--user-data-dir=' + profileDir,
  ]
  if (typeof process.getuid === 'function' && process.getuid() === 0) args.push('--no-sandbox')
  if (extraArgs && extraArgs.length) args.push(...extraArgs)
  args.push('about:blank')
  const child = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: true })
  let stderr = ''
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + String(chunk)).slice(-4000)
  })
  child.on('error', () => {})
  return { child, getStderr: () => stderr }
}

async function waitForCdp(port, child, getStderr, timeoutMs = 20000) {
  const start = Date.now()
  let last = ''
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) throw new Error('Chrome exited before CDP was ready (code ' + String(child.exitCode) + '): ' + getStderr().slice(-600))
    try {
      const res = await fetch('http://127.0.0.1:' + String(port) + '/json/version')
      if (res.ok) return await res.json()
    } catch (err) {
      last = err && err.message ? err.message : String(err)
    }
    await sleep(100)
  }
  throw new Error('Chrome did not expose CDP on port ' + String(port) + ' within ' + String(timeoutMs) + 'ms (' + last + '): ' + getStderr().slice(-600))
}

async function findPageTarget(port) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + String(port) + '/json/list')).json()
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page
    } catch {}
    await sleep(100)
  }
  try {
    const res = await fetch('http://127.0.0.1:' + String(port) + '/json/new?about:blank', { method: 'PUT' })
    if (res.ok) return await res.json()
  } catch {}
  throw new Error('Chrome exposed no page target on port ' + String(port))
}

async function waitForHarness(cdp, timeoutMs = 15000) {
  const start = Date.now()
  let lastErr = null
  while (Date.now() - start < timeoutMs) {
    try {
      const ready = await evalAsync(cdp, 'typeof window.__renderCard === "function" && window.__cardReady === true')
      if (ready === true) return
    } catch (err) {
      lastErr = err
    }
    await sleep(80)
  }
  throw new Error('harness did not become ready within ' + String(timeoutMs) + 'ms' + (lastErr ? ' (' + lastErr.message + ')' : ''))
}

/* ---------------------------------------------------------------- run page */

async function renderAndCheck({ cdp, probeSrc, spec, expected, width, outPath, doReset, clientPath }) {
  const errMark = cdp.errorEvents.length
  const renderRes = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(spec.text) + ', ' + String(width) + ')')
  if (!renderRes || !renderRes.ok) throw new Error('__renderCard failed: ' + JSON.stringify(renderRes))
  if (!renderRes.hasFigure) {
    throw new Error('no <figure> card rendered (alert: ' + JSON.stringify(renderRes.alert) + ')')
  }
  const snapshot = await evalAsync(cdp, probeSrc)
  const shotRes = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.max(1000, Math.ceil((await pageContentSize(cdp)).width)), height: Math.max(400, Math.ceil((await pageContentSize(cdp)).height)), scale: 1 },
  })
  const png = Buffer.from(shotRes.data, 'base64')
  fs.writeFileSync(outPath, png)
  const screenshot = { path: outPath, ...parsePng(png) }

  const clicks = await runClicks(cdp, { expected, doReset })
  const editCell = !expected.values.has('r5c1') ? 'r5c1' : 'r1c1'
  const interaction = await runEditFlow(cdp, { expected, editCell })
  // give any async page error a tick to land
  await sleep(60)
  const cdpErrors = cdp.errorEvents.slice(errMark).map((e) => e.source + ': ' + e.text)
  const results = checkAll({ expected, snapshot, screenshot, clicks, cdpErrors, interaction })
  return { results, renderRes, screenshot, snapshot }
}

async function pageContentSize(cdp) {
  const metrics = await cdp.send('Page.getLayoutMetrics')
  return metrics.cssContentSize || metrics.contentSize || { width: 1000, height: 1300 }
}

async function runClicks(cdp, { expected, doReset }) {
  const clickJs = (tagMode, action, snapshotMode) => `(async () => {
    const btn = document.querySelector('[data-sb-tag-action="' + ${JSON.stringify(action)} + '"]');
    if (!btn) return { error: 'no [data-sb-tag-action="' + ${JSON.stringify(action)} + '"]' };
    window.__insertedTags.length = 0;
    window.__snapshots.length = 0;
    window.__tagMode = ${JSON.stringify(tagMode)};
    window.__snapshotMode = ${JSON.stringify(snapshotMode)};
    btn.scrollIntoView({ block: 'center', inline: 'center' });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const r = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const hitInside = !!(hit && (hit === btn || btn.contains(hit)));
    const hitTag = hit ? String(hit.tagName) : null;
    btn.click();
    await new Promise((resolve) => setTimeout(resolve, 120));
    const fb = document.querySelector('[data-sb-tag-feedback]');
    return {
      action: ${JSON.stringify(action)},
      hitInside,
      hitTag,
      inserted: window.__insertedTags.map((x) => ({ ...x })),
      snapshots: window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))),
      feedback: fb ? fb.textContent : null,
      feedbackColor: fb ? getComputedStyle(fb).color : null,
      mode: window.__tagMode,
      snapshotMode: window.__snapshotMode,
    };
  })()`

  const ok = await evalAsync(cdp, clickJs('ok', 'record', 'ok'))
  const tags = []
  for (const purpose of ['analyze', 'hint']) {
    tags.push(await evalAsync(cdp, clickJs('ok', purpose, 'ok')))
  }
  const fallback = await evalAsync(cdp, clickJs('fallback', 'record', 'ok'))
  const fail = await evalAsync(cdp, clickJs('fail', 'hint', 'ok'))
  const snapshotFail = await evalAsync(cdp, clickJs('ok', 'analyze', 'fail'))
  let reset = null
  if (doReset) {
    const waitMs = 3300
    const before = await evalAsync(cdp, clickJs('ok', 'record', 'ok'))
    await sleep(waitMs)
    const after = await evalAsync(cdp, `(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const fb = document.querySelector('[data-sb-tag-feedback]');
      return { feedback: fb ? fb.textContent : null, inserted: window.__insertedTags.map((x) => ({ ...x })) };
    })()`)
    reset = { waitMs, feedback: before.feedback, feedbackAfter: after.feedback, inserted: after.inserted }
  }
  await evalAsync(cdp, `window.__tagMode = 'ok'; window.__snapshotMode = 'ok'; window.__insertedTags.length = 0; window.__snapshots.length = 0; true`)
  return { ok, tags, fallback, fail, snapshotFail, reset }
}

async function runEditFlow(cdp, { expected, editCell }) {
  const script = `(async () => {
    const cell = ${JSON.stringify(editCell)};
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const fig = () => document.querySelector('figure');
    const txt = (sel) => { const el = document.querySelector(sel); return el ? el.textContent : null; };
    const press = async (key) => {
      const code = /^[0-9]$/.test(key) ? 'Digit' + key : key;
      window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
      await sleep(90);
    };
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left * 100) / 100, top: Math.round(r.top * 100) / 100, right: Math.round(r.right * 100) / 100, bottom: Math.round(r.bottom * 100) / 100, width: Math.round(r.width * 1000) / 1000, height: Math.round(r.height * 1000) / 1000 };
    };
    try {
      const f0 = fig();
      if (!f0) return { error: 'no figure' };
      const baseline = {
        toolbarCount: f0.querySelectorAll('[data-sb-toolbar]').length,
        selectionCount: f0.querySelectorAll('[data-sb-selection]').length,
        cellCount: f0.querySelectorAll('[data-cell]').length,
        tagValue: txt('[data-sb-tag-value]'),
      };
      const cellEl = f0.querySelector('[data-cell="' + cell + '"]');
      if (!cellEl) return { error: 'no cell ' + cell };
      cellEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      await sleep(90);
      let f = fig();
      let tb = f.querySelector('[data-sb-toolbar]');
      const selectedEl = tb ? tb.querySelector('[data-sb-selected]') : null;
      const select = {
        toolbar: tb ? {
          rect: rect(tb),
          style: (() => { const cs = getComputedStyle(tb); return { display: cs.display, visibility: cs.visibility, opacity: cs.opacity }; })(),
          scrollWidth: tb.scrollWidth, clientWidth: tb.clientWidth,
          tabs: Array.from(tb.querySelectorAll('[data-sb-tool]')).map((el) => ({ key: el.getAttribute('data-sb-tool'), pressed: el.getAttribute('aria-pressed') })),
        } : null,
        figure: { rect: rect(f) },
        board: { rect: rect(f.querySelector('[data-sb-board]')) },
        viewport: { width: window.innerWidth },
        selected: selectedEl ? selectedEl.getAttribute('data-sb-selected') : null,
        selectedText: selectedEl ? selectedEl.textContent : null,
        selectionCount: f.querySelectorAll('[data-sb-selection]').length,
        defaultOptions: tb ? tb.querySelectorAll('[data-sb-option]').length : 0,
        optionsRect: tb && tb.querySelector('[data-sb-options]') ? rect(tb.querySelector('[data-sb-options]')) : null,
        tabsRect: tb && tb.querySelector('[data-sb-tabs]') ? rect(tb.querySelector('[data-sb-tabs]')) : null,
        feedbackBefore: txt('[data-sb-tag-feedback]'),
      };

      // --- Q/W/E/R switch the four tool tabs (same as clicking them) ---
      const readTool = () => {
        const ff = fig();
        const tbx = ff.querySelector('[data-sb-toolbar]');
        const tabEls = tbx ? Array.from(tbx.querySelectorAll('[data-sb-tool]')) : [];
        const active = tabEls.find((el) => el.getAttribute('aria-pressed') === 'true');
        return {
          active: active ? active.getAttribute('data-sb-tool') : null,
          options: tbx ? tbx.querySelectorAll('[data-sb-option]').length : 0,
          tabs: tabEls.length,
          tag: txt('[data-sb-tag-value]'),
          selectionCount: ff.querySelectorAll('[data-sb-selection]').length,
        };
      };
      const keyTabHints = Array.from(fig().querySelectorAll('[data-sb-tool]')).map((el) => ({
        key: el.getAttribute('data-sb-tool'),
        keyshortcuts: el.getAttribute('aria-keyshortcuts'),
        title: el.getAttribute('title'),
        text: el.textContent,
      }));
      const tagBeforeModeKeys = txt('[data-sb-tag-value]');
      await press('q');
      const modeKeyQ = readTool();
      await press('e');
      const modeKeyE = readTool();
      await press('r');
      const modeKeyR = readTool();
      await press('h');
      const modeKeyH = readTool();
      await press('l');
      const modeKeyL = readTool();
      await press('k');
      const modeKeyK = readTool();
      await press('t');
      const modeKeyT = readTool();
      await press('w');
      const modeKeyW = readTool();
      const modeKeysKeptState = { tagUnchanged: txt('[data-sb-tag-value]') === tagBeforeModeKeys, selectionCount: readTool().selectionCount };
      // A focused text input must keep its q/e/r/w keys (never switch tools).
      const probeInput = document.createElement('input');
      probeInput.type = 'text';
      document.body.appendChild(probeInput);
      probeInput.focus();
      probeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', bubbles: true, cancelable: true }));
      await sleep(70);
      const modeKeyInInput = readTool();
      probeInput.remove();
      // Re-focus/select the cell after the temporary input stole focus.
      const cellAgain = fig().querySelector('[data-cell="' + cell + '"]');
      if (cellAgain) cellAgain.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      await sleep(100);

      // --- keyboard parity: digits act like clicking the matching digit option ---
      // default tool = candidate: pressing 3 adds candidate 3, pressing 3 again removes it
      await press('3');
      const kcOnFig = fig();
      const keyboardCandidateOn = {
        toolbar: Boolean(kcOnFig.querySelector('[data-sb-toolbar]')),
        candidateShown: Boolean(kcOnFig.querySelector('[data-sb-candidate="' + cell + ':3"]')),
        tag: txt('[data-sb-tag-value]'),
        tagChanged: txt('[data-sb-tag-value]') !== baseline.tagValue,
        editedBadge: kcOnFig.querySelectorAll('[data-sb-edited]').length,
        selectionCount: kcOnFig.querySelectorAll('[data-sb-selection]').length,
      };
      await press('3');
      const kcOffFig = fig();
      const keyboardCandidateOff = {
        candidateShown: Boolean(kcOffFig.querySelector('[data-sb-candidate="' + cell + ':3"]')),
        tag: txt('[data-sb-tag-value]'),
        tagRestored: txt('[data-sb-tag-value]') === baseline.tagValue,
        editedBadge: kcOffFig.querySelectorAll('[data-sb-edited]').length,
        toolbar: Boolean(kcOffFig.querySelector('[data-sb-toolbar]')),
      };

      // candidate toggle on the empty cell
      tb = f.querySelector('[data-sb-toolbar]');
      const candTab = tb ? tb.querySelector('[data-sb-tool="candidate"]') : null;
      if (candTab) candTab.click();
      await sleep(60);
      tb = f.querySelector('[data-sb-toolbar]');
      const candOptions = tb ? tb.querySelectorAll('[data-sb-option]').length : 0;
      let candBtn = tb ? tb.querySelector('[data-sb-option="candidate:3"]') : null;
      let candShown = false;
      if (candBtn) { candBtn.click(); await sleep(70); }
      candShown = Boolean(f.querySelector('[data-sb-candidate="' + cell + ':3"]'));
      const candidate = { options: candOptions, shown: candShown, candidateBeforeFill: candShown };

      // fill digit 5 (clears candidate in the same cell)
      tb = f.querySelector('[data-sb-toolbar]');
      const digitTab = tb ? tb.querySelector('[data-sb-tool="digit"]') : null;
      if (digitTab) digitTab.click();
      await sleep(60);
      tb = f.querySelector('[data-sb-toolbar]');
      const tagBefore = txt('[data-sb-tag-value]');
      const summaryBefore = txt('[data-sb-state]');
      // keyboard parity in 填数 mode: pressing 4 fills 4 (same as clicking digit:4)
      await press('4');
      const kfFig = fig();
      const keyboardFill = {
        value: txt('[data-sb-value="' + cell + '"]'),
        valueElText: kfFig.querySelector('[data-sb-value="' + cell + '"]') ? kfFig.querySelector('[data-sb-value="' + cell + '"]').textContent : null,
        candidateAfter: Boolean(kfFig.querySelector('[data-sb-candidate="' + cell + ':3"]')),
        tagChanged: txt('[data-sb-tag-value]') !== tagBefore,
        editedBadge: kfFig.querySelectorAll('[data-sb-edited]').length,
      };
      const fillBtn = tb ? tb.querySelector('[data-sb-option="digit:5"]') : null;
      if (fillBtn) { fillBtn.click(); await sleep(80); }
      const valEl = f.querySelector('[data-sb-value="' + cell + '"]');
      const fill = {
        value: valEl ? valEl.textContent : null,
        candidateAfterFill: Boolean(f.querySelector('[data-sb-candidate="' + cell + ':3"]')),
        tag: txt('[data-sb-tag-value]'),
        summary: txt('[data-sb-state]'),
        tagChanged: txt('[data-sb-tag-value]') !== tagBefore,
        summaryChanged: txt('[data-sb-state]') !== summaryBefore,
        editedBadge: f.querySelectorAll('[data-sb-edited]').length,
      };

      // colour paint
      tb = f.querySelector('[data-sb-toolbar]');
      const colorTab = tb ? tb.querySelector('[data-sb-tool="color"]') : null;
      if (colorTab) colorTab.click();
      await sleep(60);
      tb = f.querySelector('[data-sb-toolbar]');
      const colorOptions = tb ? tb.querySelectorAll('[data-sb-option]').length : 0;
      const tagBeforeColorDigit = txt('[data-sb-tag-value]');
      await press('2');
      const colorDigitIgnored = {
        valueStill: txt('[data-sb-value="' + cell + '"]'),
        tagUnchanged: txt('[data-sb-tag-value]') === tagBeforeColorDigit,
        candidateAbsent: !f.querySelector('[data-sb-candidate="' + cell + ':2"]'),
      };
      const fillRectBefore = f.querySelector('[data-cell="' + cell + '"]');
      const beforeFill = fillRectBefore ? fillRectBefore.getAttribute('fill') : null;
      const beforeComputed = fillRectBefore ? getComputedStyle(fillRectBefore).fill : null;
      const swatches = tb ? Array.from(tb.querySelectorAll('[data-sb-option]')).filter((el) => {
        const key = el.getAttribute('data-sb-option') || '';
        return key.indexOf('color:') === 0 && key !== 'color:clear';
      }) : [];
      let swatch = null;
      for (const candidateSwatch of swatches) {
        if (getComputedStyle(candidateSwatch).backgroundColor !== beforeComputed) { swatch = candidateSwatch; break; }
      }
      if (!swatch && swatches.length > 0) swatch = swatches[swatches.length - 1];
      if (swatch) { swatch.click(); await sleep(70); }
      const fillRectAfter = f.querySelector('[data-cell="' + cell + '"]');
      const color = {
        options: colorOptions,
        swatches: swatches.length,
        swatch: swatch ? swatch.getAttribute('data-sb-option') : null,
        beforeFill,
        afterFill: fillRectAfter ? fillRectAfter.getAttribute('fill') : null,
        changed: Boolean(fillRectAfter && beforeFill !== fillRectAfter.getAttribute('fill')),
      };

      // border toggle (right of the selected cell; falls back to the first enabled side)
      tb = f.querySelector('[data-sb-toolbar]');
      const borderTab = tb ? tb.querySelector('[data-sb-tool="border"]') : null;
      if (borderTab) borderTab.click();
      await sleep(60);
      tb = f.querySelector('[data-sb-toolbar]');
      const bordersBefore = f.querySelectorAll('[data-sb-border]').length;
      const rightBtn = tb ? tb.querySelector('[data-sb-option="border:right"]') : null;
      let borderBtn = rightBtn && !rightBtn.disabled ? rightBtn : null;
      if (!borderBtn && tb) borderBtn = Array.from(tb.querySelectorAll('[data-sb-option]')).find((el) => !el.disabled) || null;
      const side = borderBtn ? (borderBtn.getAttribute('data-sb-option') || '').replace('border:', '') : null;
      if (borderBtn) { borderBtn.click(); await sleep(70); }
      const border = {
        side,
        before: bordersBefore,
        after: f.querySelectorAll('[data-sb-border]').length,
        summary: txt('[data-sb-state]'),
      };

      // candidate mode on a filled cell: buttons stay visible (no hint); 清空 deletes the 填数 digit;
      // a candidate digit converts the fill into that candidate; Backspace clears candidates.
      const cell2 = 'r6c4';
      const cell2El = f.querySelector('[data-cell="' + cell2 + '"]');
      if (cell2El) cell2El.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      await sleep(100);
      await press('q');
      await press('6');
      const candOnFilledBefore = (() => {
        const t2 = f.querySelector('[data-sb-toolbar]');
        const clearBtn = t2 ? t2.querySelector('[data-sb-option="candidate:clear"]') : null;
        return {
          value: txt('[data-sb-value="' + cell2 + '"]'),
          hint: t2 && t2.querySelector('[data-sb-tool-hint]') ? t2.querySelector('[data-sb-tool-hint]').textContent : null,
        };
      })();
      await press('w');
      await sleep(80);
      const candFilledState = (() => {
        const t2 = f.querySelector('[data-sb-toolbar]');
        const clearBtn = t2 ? t2.querySelector('[data-sb-option="candidate:clear"]') : null;
        return {
          options: t2 ? t2.querySelectorAll('[data-sb-option]').length : 0,
          hint: t2 && t2.querySelector('[data-sb-tool-hint]') ? t2.querySelector('[data-sb-tool-hint]').textContent : null,
          clearDisabled: clearBtn ? Boolean(clearBtn.disabled) : null,
        };
      })();
      const candClearBtn = f.querySelector('[data-sb-option="candidate:clear"]');
      if (candClearBtn) { candClearBtn.click(); await sleep(100); }
      const candClearFilled = {
        valueGone: !f.querySelector('[data-sb-value="' + cell2 + '"]'),
        candidateAbsent: !f.querySelector('[data-sb-candidate="' + cell2 + ':6"]'),
        clearDisabled: (() => { const b = f.querySelector('[data-sb-option="candidate:clear"]'); return b ? Boolean(b.disabled) : null })(),
        options: (() => { const t2 = f.querySelector('[data-sb-toolbar]'); return t2 ? t2.querySelectorAll('[data-sb-option]').length : 0 })(),
      };
      // refill, then candidate digit on the filled cell converts it to a candidate
      await press('q');
      await press('6');
      await press('w');
      await sleep(80);
      const cand5 = f.querySelector('[data-sb-option="candidate:5"]');
      if (cand5) { cand5.click(); await sleep(100); }
      const candDigitOnFilled = {
        valueGone: !f.querySelector('[data-sb-value="' + cell2 + '"]'),
        candidate5: Boolean(f.querySelector('[data-sb-candidate="' + cell2 + ':5"]')),
        options: (() => { const t2 = f.querySelector('[data-sb-toolbar]'); return t2 ? t2.querySelectorAll('[data-sb-option]').length : 0 })(),
      };
      await press('Backspace');
      const candClearKey = {
        candidateGone: !f.querySelector('[data-sb-candidate="' + cell2 + ':5"]'),
        valueGone: !f.querySelector('[data-sb-value="' + cell2 + '"]'),
      };

      // record tag: the snapshot must carry the edited marks
      window.__insertedTags.length = 0;
      window.__snapshots.length = 0;
      window.__tagMode = 'ok';
      window.__snapshotMode = 'ok';
      const recordBtn = f.querySelector('[data-sb-tag-action="record"]');
      if (recordBtn) recordBtn.click();
      await sleep(160);
      const tag = {
        tagValue: txt('[data-sb-tag-value]'),
        summary: txt('[data-sb-state]'),
        inserted: window.__insertedTags.map((x) => ({ ...x })),
        snapshots: window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))),
        feedback: txt('[data-sb-tag-feedback]'),
      };

      // two-step reset restores the card
      const resetBtn = f.querySelector('[data-sb-reset]');
      let armedText = null;
      if (resetBtn) {
        resetBtn.click();
        await sleep(70);
        const armed = f.querySelector('[data-sb-reset]');
        armedText = armed ? armed.textContent : null;
        if (armed) { armed.click(); await sleep(120); }
      }
      f = fig();
      let draftCleared = false;
      try { draftCleared = !Object.keys(window.localStorage).some((key) => key.indexOf('sudoku-board:edit:') === 0); } catch (e) { draftCleared = false; }
      const reset = {
        armedText,
        tagValue: txt('[data-sb-tag-value]'),
        summary: txt('[data-sb-state]'),
        valuePresent: Boolean(f.querySelector('[data-sb-value="' + cell + '"]')),
        editedBadge: f.querySelectorAll('[data-sb-edited]').length,
        selectionCount: f.querySelectorAll('[data-sb-selection]').length,
        draftCleared,
      };

      // --- multi-select (desktop): Ctrl/Cmd+click toggle, Shift+click rectangle,
      // mouse long press → multi mode, plain clicks toggle, batch candidate/color,
      // Escape clears. Runs after reset so earlier expectations are untouched.
      const selInfo = () => {
        const el = f.querySelector('[data-sb-selected]');
        return {
          cells: Array.from(f.querySelectorAll('[data-sb-selection]')).map((e) => e.getAttribute('data-sb-selection-cell')).filter(Boolean),
          count: f.querySelectorAll('[data-sb-selection]').length,
          attr: el ? el.getAttribute('data-sb-selected') : null,
          text: el ? el.textContent : null,
          countAttr: el ? el.getAttribute('data-sb-selected-count') : null,
          multi: el ? el.getAttribute('data-sb-multi-selection') : null,
          figureMulti: (() => { const c = fig(); return c ? c.getAttribute('data-sb-multi-selection') : null })(),
        };
      };
      const clickCell = async (name, opts) => {
        const c = f.querySelector('[data-cell="' + name + '"]');
        if (!c) return false;
        c.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, ctrlKey: Boolean(opts && opts.ctrl), metaKey: Boolean(opts && opts.meta), shiftKey: Boolean(opts && opts.shift) }));
        await sleep(85);
        return true;
      };
      const multi = {};
      await clickCell('r1c1');
      multi.single = selInfo();
      await clickCell('r4c6');
      await clickCell('r4c7', { ctrl: true });
      await clickCell('r4c8', { ctrl: true });
      multi.ctrl = selInfo();
      multi.ctrlOptions = f.querySelector('[data-sb-toolbar]') ? f.querySelector('[data-sb-toolbar]').querySelectorAll('[data-sb-option]').length : 0;
      const tagBeforeMulti = txt('[data-sb-tag-value]');
      await press('4');
      f = fig();
      multi.candidates = ['r4c6', 'r4c7', 'r4c8'].map((name) => Boolean(f.querySelector('[data-sb-candidate="' + name + ':4"]')));
      multi.candidateTagChanged = txt('[data-sb-tag-value]') !== tagBeforeMulti;
      await press('4');
      f = fig();
      multi.candidatesOff = ['r4c6', 'r4c7', 'r4c8'].map((name) => Boolean(f.querySelector('[data-sb-candidate="' + name + ':4"]')));
      multi.candidateTagRestored = txt('[data-sb-tag-value]') === tagBeforeMulti;
      await clickCell('r4c6', { shift: true });
      multi.shift = selInfo();
      await press('Escape');
      multi.afterEscape = selInfo();
      // Mouse long press on r4c6 → multi mode; the trailing click must be suppressed.
      const lpCell = f.querySelector('[data-cell="r4c6"]');
      if (lpCell) {
        const b = lpCell.getBoundingClientRect();
        const x = b.left + b.width / 2, y = b.top + b.height / 2;
        lpCell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 61, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y }));
        await sleep(640);
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 61, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0, clientX: x, clientY: y }));
        await sleep(40);
        lpCell.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        await sleep(85);
      }
      multi.longPress = selInfo();
      await clickCell('r4c7');
      multi.afterAdd = selInfo();
      await clickCell('r4c7');
      multi.afterToggleOff = selInfo();
      await clickCell('r4c7');
      multi.afterAddBack = selInfo();
      const colorTabM = f.querySelector('[data-sb-tool="color"]');
      if (colorTabM) { colorTabM.click(); await sleep(70); }
      const swatchesM = Array.from(f.querySelectorAll('[data-sb-option]')).filter((el) => {
        const k = el.getAttribute('data-sb-option') || '';
        return k.indexOf('color:') === 0 && k !== 'color:clear';
      });
      const curM = f.querySelector('[data-cell="r4c6"]');
      const curBg = curM ? getComputedStyle(curM).backgroundColor : '';
      const pickM = swatchesM.find((el) => getComputedStyle(el).backgroundColor !== curBg) || swatchesM[0] || null;
      const pickedColor = pickM ? pickM.getAttribute('data-sb-option') : null;
      if (pickM) { pickM.click(); await sleep(90); }
      f = fig();
      multi.batchColorKey = pickedColor;
      multi.batchColors = ['r4c6', 'r4c7'].map((name) => { const c = f.querySelector('[data-cell="' + name + '"]'); return c ? getComputedStyle(c).fill : null; });
      await press('Escape');
      multi.afterEscape2 = selInfo();

      return { cell, baseline, select, keyTabHints, modeKeyQ, modeKeyE, modeKeyR, modeKeyH, modeKeyL, modeKeyK, modeKeyT, modeKeyW, modeKeysKeptState, modeKeyInInput, keyboardCandidateOn, keyboardCandidateOff, candidate, keyboardFill, fill, color, colorDigitIgnored, border, candOnFilledBefore, candFilledState, candClearFilled, candDigitOnFilled, candClearKey, tag, reset, multi };
    } catch (e) {
      return { error: String(e && e.stack ? e.stack : e) };
    }
  })()`
  return evalAsync(cdp, script)
}

async function captureShowcase(cdp, { spec, width, outPath, cell }) {
  const rr = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(spec.text) + ', ' + String(width) + ')')
  if (!rr || !rr.ok || !rr.hasFigure) throw new Error('showcase render failed: ' + JSON.stringify(rr))
  const info = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const cellEl = document.querySelector('[data-cell="' + ${JSON.stringify(cell)} + '"]');
    if (!cellEl) return { error: 'no cell' };
    cellEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(90);
    const cand = document.querySelector('[data-sb-option="candidate:4"]');
    if (cand) { cand.click(); await sleep(90); }
    const toolbar = document.querySelector('[data-sb-toolbar]');
    const selected = document.querySelector('[data-sb-selected]');
    const activeTab = Array.from(document.querySelectorAll('[data-sb-tool]')).filter((el) => el.getAttribute('aria-pressed') === 'true').map((el) => el.getAttribute('data-sb-tool'));
    const swatches = document.querySelectorAll('[data-sb-option^="color:"]').length;
    return {
      toolbar: Boolean(toolbar),
      selected: selected ? selected.textContent : null,
      tag: (document.querySelector('[data-sb-tag-value]') || {}).textContent || null,
      summary: (document.querySelector('[data-sb-state]') || {}).textContent || null,
      activeTab,
      colorSwatches: swatches,
    };
  })()`)
  const shotRes = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.max(1000, Math.ceil((await pageContentSize(cdp)).width)), height: Math.max(400, Math.ceil((await pageContentSize(cdp)).height)), scale: 1 },
  })
  const png = Buffer.from(shotRes.data, 'base64')
  fs.writeFileSync(outPath, png)
  return { path: outPath, bytes: png.length, info }
}

/**
 * Sticky pin flow: two cards in a 620px scrollable transcript under a fake
 * 56px topbar/whale layer (z-index 2147482999). Scroll past the latest board →
 * one fixed editable board overlay (latest only) in a body portal at z-index
 * 2147483000, with the DSH whale-style 34×34 Sudoku button pinned to its exact
 * top-right corner. Collapse → the identical floating button appears at that
 * exact same spot (no jump); drag it to (64,8) over the topbar → stays
 * topmost and persisted; click → board expands with the button still at
 * (64,8) (no jump); drag the board (+120,+140); zoom in/out by buttons and
 * wheel (button stays put); edit in place (cell → toolbar → candidate 4 →
 * single Tag button → 记录 in menu) without scrolling/jumping; scroll back →
 * card keeps edits; scroll past → re-pins at the dragged spot; drag the
 * expanded panel by its top-right button (moved, and the post-drag click does
 * not collapse it); collapse → floating button at the same spot again; expand;
 * scroll back → unpins. Returns measurements for checks.checkPin.
 */
async function runPinTest(cdp, { spec, width }) {
  const mark = cdp.errorEvents.length
  const rendered = await evalAsync(cdp, 'window.__renderPinnedCard(' + JSON.stringify(spec.text) + ', ' + String(width) + ', { cards: 2, topbar: true })')
  if (!rendered || !rendered.ok) return { error: 'pin render failed: ' + JSON.stringify(rendered), width, cards: rendered && rendered.cards }
  await sleep(180)
  const out = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top * 100) / 100, bottom: Math.round(b.bottom * 100) / 100, left: Math.round(b.left * 100) / 100, right: Math.round(b.right * 100) / 100, width: Math.round(b.width * 100) / 100, height: Math.round(b.height * 100) / 100 }; };
    const styleOf = (el) => { const cs = getComputedStyle(el); return { borderRadius: cs.borderRadius, backgroundColor: cs.backgroundColor, borderTopColor: cs.borderTopColor, borderTopWidth: cs.borderTopWidth, boxShadow: cs.boxShadow, color: cs.color, zIndex: cs.zIndex }; };
    const hitInfo = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { tag: hit ? hit.tagName : null, inside: Boolean(hit && (hit === el || el.contains(hit))) }; };
    const dragPointer = async (startEl, dx, dy, pid) => {
      const b = startEl.getBoundingClientRect();
      const x0 = b.left + b.width / 2, y0 = b.top + b.height / 2;
      const mk = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y });
      startEl.dispatchEvent(mk('pointerdown', x0, y0));
      window.dispatchEvent(mk('pointermove', x0 + dx, y0 + dy));
      await sleep(60);
      window.dispatchEvent(mk('pointerup', x0 + dx, y0 + dy));
      await sleep(60);
    };
    const wheelOn = async (deltaY) => {
      const pin = document.querySelector('[data-sb-pin]');
      const target = pin ? (pin.querySelector('[data-sb-pin-board]') || pin) : null;
      if (target) target.dispatchEvent(new WheelEvent('wheel', { deltaY, ctrlKey: true, bubbles: true, cancelable: true }));
      await sleep(260);
    };
    const sc = document.getElementById('pin-scroller');
    if (!sc) return { error: 'no #pin-scroller' };
    const topbarEl = document.querySelector('[data-sb-test-topbar]');
    const topbarRect = topbarEl ? r(topbarEl) : null;
    const cardEls = Array.from(sc.querySelectorAll('[data-sb-card]'));
    const boards = cardEls.map((c) => c.querySelector('[data-sb-board]'));
    const latest = cardEls[cardEls.length - 1];
    const older = cardEls[0];
    const latestBoard = boards[boards.length - 1];
    const olderBoard = boards[0];
    if (!latest || !latestBoard || !olderBoard) return { error: 'missing cards/boards' };
    const cardTag = () => { const el = latest.querySelector('[data-sb-tag-value]'); return el ? el.textContent : null; };
    const zoomInfo = () => {
      const pin = document.querySelector('[data-sb-pin]');
      return {
        rect: pin ? r(pin) : null,
        toggleRect: pin && pin.querySelector('[data-sb-pin-toggle]') ? r(pin.querySelector('[data-sb-pin-toggle]')) : null,
        percent: pin && pin.querySelector('[data-sb-pin-zoom]') ? pin.querySelector('[data-sb-pin-zoom]').textContent : null,
        stored: (() => { try { return window.localStorage.getItem('sudoku-board:pin-zoom:v1') } catch { return null } })(),
      };
    };
    const baseline = {
      pins: document.querySelectorAll('[data-sb-pin]').length,
      minis: document.querySelectorAll('[data-sb-pin-mini]').length,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      olderVisibility: getComputedStyle(olderBoard).visibility,
      topbar: Boolean(topbarEl),
      topbarZ: topbarEl ? Number(getComputedStyle(topbarEl).zIndex) : null,
    };
    const scRect0 = sc.getBoundingClientRect();
    const boardTopInContent = latestBoard.getBoundingClientRect().top - scRect0.top + sc.scrollTop;
    const boardHeight = latestBoard.getBoundingClientRect().height || 400;
    // The overlay only appears once 80%+ of the board is hidden above the scrollport top;
    // scroll well past that (90%) so later toolbar/meta height changes cannot drop it below 80%.
    const scrollPast = () => { sc.scrollTop = boardTopInContent + Math.ceil(boardHeight * 0.9) };
    scrollPast();
    await sleep(240);
    const scrollAtPast = sc.scrollTop;
    const pinEls = Array.from(document.querySelectorAll('[data-sb-pin]'));
    const pinEl = pinEls[0] || null;
    const scRect = sc.getBoundingClientRect();
    const pinRect = pinEl ? r(pinEl) : null;
    const toggleEl = pinEl ? pinEl.querySelector('[data-sb-pin-toggle]') : null;
    const toggleSvg = toggleEl ? toggleEl.querySelector('svg') : null;
    const pinBoardEl = pinEl ? pinEl.querySelector('[data-sb-pin-board]') : null;
    const pinned = {
      count: pinEls.length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: pinRect,
      scroller: r(sc),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      topbar: topbarRect,
      overlapsTopbar: Boolean(pinRect && topbarRect && pinRect.top < topbarRect.bottom && pinRect.bottom > topbarRect.top),
      ariaLabel: pinEl ? pinEl.getAttribute('aria-label') : null,
      text: pinEl ? pinEl.textContent : null,
      svgCount: pinBoardEl ? pinBoardEl.querySelectorAll('svg').length : 0,
      hasUnpin: Boolean(pinEl && pinEl.querySelector('[data-sb-unpin]')),
      parentTag: pinEl && pinEl.parentElement ? pinEl.parentElement.tagName : null,
      parentIsBody: Boolean(pinEl && pinEl.parentElement === document.body),
      zIndex: pinEl ? Number(getComputedStyle(pinEl).zIndex) : null,
      hasToggle: Boolean(toggleEl),
      toggleLabel: toggleEl ? (toggleEl.getAttribute('aria-label') || toggleEl.getAttribute('title') || '') : null,
      toggleText: toggleEl ? toggleEl.textContent : null,
      toggleIconSvgCount: toggleEl ? toggleEl.querySelectorAll('svg').length : 0,
      toggleRect: toggleEl ? r(toggleEl) : null,
      toggleStyle: toggleEl ? styleOf(toggleEl) : null,
      toggleIconRect: toggleSvg ? r(toggleSvg) : null,
      boardRect: pinBoardEl ? r(pinBoardEl) : null,
      headCount: pinEl ? pinEl.querySelectorAll('[data-sb-pin-head]').length : 0,
      headTitle: pinEl && pinEl.querySelector('[data-sb-pin-title]') ? pinEl.querySelector('[data-sb-pin-title]').textContent : null,
      toggleOverlapsCells: (() => {
        if (!toggleEl || !pinEl) return null;
        const tr = toggleEl.getBoundingClientRect();
        return [...pinEl.querySelectorAll('[data-cell]')].some((el) => {
          const cr = el.getBoundingClientRect();
          return cr.left < tr.right - 0.5 && cr.right > tr.left + 0.5 && cr.top < tr.bottom - 0.5 && cr.bottom > tr.top + 0.5;
        });
      })(),
      actions: pinEl ? pinEl.querySelectorAll('[data-sb-pin-action]').length : 0,
      zoomControls: pinEl ? pinEl.querySelectorAll('[data-sb-pin-zoom-in], [data-sb-pin-zoom-out]').length : 0,
      zoomPercent: pinEl && pinEl.querySelector('[data-sb-pin-zoom]') ? pinEl.querySelector('[data-sb-pin-zoom]').textContent : null,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      olderVisibility: getComputedStyle(olderBoard).visibility,
      toolbarCount: latest.querySelectorAll('[data-sb-toolbar]').length,
      pinInCards: cardEls.some((c) => c.contains(pinEl)),
    };
    // collapse: click the top-right icon → floating button at the exact same rect
    if (toggleEl) toggleEl.click();
    await sleep(240);
    const miniEls = Array.from(document.querySelectorAll('[data-sb-pin-mini]'));
    const miniEl = miniEls[0] || null;
    const miniBtn = miniEl ? miniEl.querySelector('[data-sb-pin-toggle]') : null;
    const miniSvg = miniBtn ? miniBtn.querySelector('svg') : null;
    const collapsed = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: miniEls.length,
      rect: miniEl ? r(miniEl) : null,
      toggleRectBefore: pinned.toggleRect,
      buttonRect: miniBtn ? r(miniBtn) : null,
      ariaLabel: miniEl ? miniEl.getAttribute('aria-label') : null,
      text: miniEl ? miniEl.textContent : null,
      buttonLabel: miniBtn ? (miniBtn.getAttribute('aria-label') || miniBtn.getAttribute('title') || '') : null,
      iconSvgCount: miniBtn ? miniBtn.querySelectorAll('svg').length : 0,
      buttonStyle: miniBtn ? styleOf(miniBtn) : null,
      iconRect: miniSvg ? r(miniSvg) : null,
      parentIsBody: Boolean(miniBtn && miniEl && miniEl.parentElement === document.body),
      zIndex: miniEl ? Number(getComputedStyle(miniEl).zIndex) : null,
      hit: hitInfo(miniBtn),
      latestVisibility: getComputedStyle(latestBoard).visibility,
      olderVisibility: getComputedStyle(olderBoard).visibility,
      toolbarCount: latest.querySelectorAll('[data-sb-toolbar]').length,
      miniInCards: cardEls.some((c) => c.contains(miniEl)),
    };
    // free drag: move the floating button over the fake topbar to (64, 8)
    const targetLeft = 64, targetTop = 8;
    const miniStart = miniEl ? miniEl.getBoundingClientRect() : null;
    if (miniBtn && miniStart) await dragPointer(miniBtn, targetLeft - miniStart.left, targetTop - miniStart.top, 41);
    await sleep(360);
    const miniAfter = document.querySelector('[data-sb-pin-mini]');
    const miniAfterBtn = miniAfter ? miniAfter.querySelector('[data-sb-pin-toggle]') : null;
    let savedAfterMini = null;
    try { savedAfterMini = JSON.parse(window.localStorage.getItem('sudoku-board:float-anchor:v1') || 'null'); } catch { savedAfterMini = null; }
    const dragMini = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: miniAfter ? r(miniAfter) : null,
      buttonRect: miniAfterBtn ? r(miniAfterBtn) : null,
      topbar: topbarRect,
      overlapsTopbar: Boolean(miniAfter && topbarRect && miniAfter.getBoundingClientRect().top < topbarRect.bottom),
      hit: hitInfo(miniAfterBtn),
      parentIsBody: Boolean(miniAfter && miniAfter.parentElement === document.body),
      zIndex: miniAfter ? Number(getComputedStyle(miniAfter).zIndex) : null,
      savedAnchor: savedAfterMini,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      olderVisibility: getComputedStyle(olderBoard).visibility,
    };
    // click the dragged button → board expands with the button still at (64, 8)
    if (miniAfterBtn) miniAfterBtn.click();
    await sleep(260);
    const pinFromMini = document.querySelector('[data-sb-pin]');
    const toggleFromMini = pinFromMini ? pinFromMini.querySelector('[data-sb-pin-toggle]') : null;
    const expandedFromMini = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: pinFromMini ? r(pinFromMini) : null,
      toggleRect: toggleFromMini ? r(toggleFromMini) : null,
      topbar: topbarRect,
      overlapsTopbar: Boolean(pinFromMini && topbarRect && pinFromMini.getBoundingClientRect().top < topbarRect.bottom),
      hitAtToggle: hitInfo(toggleFromMini),
      parentIsBody: Boolean(pinFromMini && pinFromMini.parentElement === document.body),
      zIndex: pinFromMini ? Number(getComputedStyle(pinFromMini).zIndex) : null,
      latestVisibility: getComputedStyle(latestBoard).visibility,
    };
    // drag the expanded board by its surface: +120 x, +140 y
    const boardFromMini = pinFromMini ? pinFromMini.querySelector('[data-sb-pin-board]') : null;
    const panelStart = pinFromMini ? r(pinFromMini) : null;
    const dragDx = 120, dragDy = 140;
    if (boardFromMini) await dragPointer(boardFromMini, dragDx, dragDy, 42);
    await sleep(360);
    const panelAfter = document.querySelector('[data-sb-pin]');
    const boardAfter = panelAfter ? panelAfter.querySelector('[data-sb-pin-board]') : null;
    let savedAfterPanel = null;
    try { savedAfterPanel = JSON.parse(window.localStorage.getItem('sudoku-board:float-anchor:v1') || 'null'); } catch { savedAfterPanel = null; }
    const panelDragged = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      startRect: panelStart,
      expected: panelStart ? { left: panelStart.left + dragDx, top: panelStart.top + dragDy } : null,
      rect: panelAfter ? r(panelAfter) : null,
      hitAtCenter: hitInfo(boardAfter),
      parentIsBody: Boolean(panelAfter && panelAfter.parentElement === document.body),
      zIndex: panelAfter ? Number(getComputedStyle(panelAfter).zIndex) : null,
      savedAnchor: savedAfterPanel,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      olderVisibility: getComputedStyle(olderBoard).visibility,
    };
    // --- zoom: buttons and wheel (button stays at the same top-right spot) ---
    const zoomBefore = zoomInfo();
    const zin = panelAfter ? panelAfter.querySelector('[data-sb-pin-zoom-in]') : null;
    if (zin) zin.click();
    await sleep(260);
    const zoomIn = { before: zoomBefore, ...zoomInfo(), scrollStayed: sc.scrollTop === scrollAtPast };
    const zout = document.querySelector('[data-sb-pin] [data-sb-pin-zoom-out]');
    if (zout) zout.click();
    await sleep(260);
    const zoomOut = zoomInfo();
    await wheelOn(-100);
    const zoomWheelIn = zoomInfo();
    await wheelOn(100);
    const zoomWheelOut = zoomInfo();
    // --- edit INSIDE the floating board (no jump / no scroll) -----------------
    const scrollBeforeEdit = sc.scrollTop;
    const editPin0 = document.querySelector('[data-sb-pin]');
    const editBoard0 = editPin0 ? editPin0.querySelector('[data-sb-pin-board]') : null;
    const tagBeforeEdit = cardTag();
    const cellEl = editBoard0 ? editBoard0.querySelector('[data-cell="r5c1"]') : null;
    if (cellEl) cellEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(170);
    const editPin1 = document.querySelector('[data-sb-pin]');
    const tb = editPin1 ? editPin1.querySelector('[data-sb-toolbar]') : null;
    const optsRow = tb ? tb.querySelector('[data-sb-options]') : null;
    const tabsRow = tb ? tb.querySelector('[data-sb-tabs]') : null;
    const tabEls = tb ? Array.from(tb.querySelectorAll('[data-sb-tool]')).map((el) => ({ key: el.getAttribute('data-sb-tool'), pressed: el.getAttribute('aria-pressed') })) : [];
    const selEl = tb ? tb.querySelector('[data-sb-selected]') : null;
    const editStart = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      scrollStayed: sc.scrollTop === scrollBeforeEdit,
      samePin: Boolean(editPin1 && editPin0),
      toolbar: Boolean(tb),
      options: tb ? tb.querySelectorAll('[data-sb-option]').length : 0,
      candidateActive: tabEls.some((t) => t.key === 'candidate' && t.pressed === 'true'),
      optionsBeforeTabs: optsRow && tabsRow ? r(optsRow).bottom <= r(tabsRow).top + 1.5 : false,
      selectedText: selEl ? selEl.textContent : null,
      selectionCount: editPin1 ? editPin1.querySelectorAll('[data-sb-selection]').length : 0,
      actions: editPin1 ? editPin1.querySelectorAll('[data-sb-pin-action]').length : 0,
      zoomPercent: editPin1 && editPin1.querySelector('[data-sb-pin-zoom]') ? editPin1.querySelector('[data-sb-pin-zoom]').textContent : null,
      cardTag: tagBeforeEdit,
      inCards: cardEls.some((c) => editPin1 && c.contains(editPin1)),
    };
    // toggle candidate 4 in the floating editor
    const candBtn = editPin1 ? editPin1.querySelector('[data-sb-option="candidate:4"]') : null;
    if (candBtn) candBtn.click();
    await sleep(240);
    const editPin2 = document.querySelector('[data-sb-pin]');
    const tagAfterCand = cardTag();
    const editCandidate = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      scrollStayed: sc.scrollTop === scrollBeforeEdit,
      candidateShown: Boolean(editPin2 && editPin2.querySelector('[data-sb-candidate="r5c1:4"]')),
      editedBadge: editPin2 ? editPin2.querySelectorAll('[data-sb-pin-edited]').length : 0,
      cardTag: tagAfterCand,
      tagChanged: tagAfterCand !== tagBeforeEdit,
      selectedText: editPin2 && editPin2.querySelector('[data-sb-selected]') ? editPin2.querySelector('[data-sb-selected]').textContent : null,
      latestVisibility: getComputedStyle(latestBoard).visibility,
    };
    // 记录 tag directly from the overlay's three buttons → snapshot + reference
    const recordBtn = editPin2 ? editPin2.querySelector('[data-sb-pin-action="record"]') : null;
    if (recordBtn) recordBtn.click();
    await sleep(320);
    const editPin3 = document.querySelector('[data-sb-pin]');
    const tagAfterRecord = cardTag();
    const editRecord = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      scrollStayed: sc.scrollTop === scrollBeforeEdit,
      feedback: editPin3 && editPin3.querySelector('[data-sb-pin-feedback]') ? editPin3.querySelector('[data-sb-pin-feedback]').textContent : null,
      cardTag: tagAfterRecord,
      inserted: window.__insertedTags.map((x) => ({ ...x })),
      snapshots: window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))),
      toolbarStillOpen: Boolean(editPin3 && editPin3.querySelector('[data-sb-toolbar]')),
      actions: editPin3 ? editPin3.querySelectorAll('[data-sb-pin-action]').length : 0,
      latestVisibility: getComputedStyle(latestBoard).visibility,
    };
    // scroll back to the card: pin disappears, the card shows the edits
    sc.scrollTop = 0;
    await sleep(240);
    const afterUp = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      cardTag: cardTag(),
      cardCandidate: Boolean(latest.querySelector('[data-sb-candidate="r5c1:4"]')),
      cardEditedBadge: latest.querySelectorAll('[data-sb-edited]').length,
    };
    // scroll past again: re-pins at the dragged spot, edits/tag kept, toolbar closed
    scrollPast();
    await sleep(240);
    const repin = document.querySelector('[data-sb-pin]');
    const afterRepin = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: repin ? r(repin) : null,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      cardTag: cardTag(),
      pinEdited: Boolean(repin && repin.querySelector('[data-sb-pin-edited]')),
      pinCandidate: Boolean(repin && repin.querySelector('[data-sb-candidate="r5c1:4"]')),
      toolbarCount: repin ? repin.querySelectorAll('[data-sb-toolbar]').length : 0,
      actions: repin ? repin.querySelectorAll('[data-sb-pin-action]').length : 0,
    };
    // --- drag the expanded panel by its top-right button ---------------------
    const dragStartPin = document.querySelector('[data-sb-pin]');
    const dragStartToggle = dragStartPin ? dragStartPin.querySelector('[data-sb-pin-toggle]') : null;
    const dragStartRect = dragStartPin ? r(dragStartPin) : null;
    if (dragStartToggle) await dragPointer(dragStartToggle, -60, 40, 43);
    // The browser fires click right after pointerup; it must be suppressed.
    const postDragToggle = document.querySelector('[data-sb-pin] [data-sb-pin-toggle]');
    if (postDragToggle) postDragToggle.click();
    await sleep(50);
    const suppressedPin = document.querySelectorAll('[data-sb-pin]').length;
    const suppressedMini = document.querySelectorAll('[data-sb-pin-mini]').length;
    await sleep(380);
    const movedPin = document.querySelector('[data-sb-pin]');
    const movedToggle = movedPin ? movedPin.querySelector('[data-sb-pin-toggle]') : null;
    const afterButtonDrag = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      suppressedPinCount: suppressedPin,
      suppressedMiniCount: suppressedMini,
      startRect: dragStartRect,
      expected: dragStartRect ? { left: dragStartRect.left - 60, top: dragStartRect.top + 40 } : null,
      rect: movedPin ? r(movedPin) : null,
      toggleRect: movedToggle ? r(movedToggle) : null,
      parentIsBody: Boolean(movedPin && movedPin.parentElement === document.body),
      zIndex: movedPin ? Number(getComputedStyle(movedPin).zIndex) : null,
      actions: movedPin ? movedPin.querySelectorAll('[data-sb-pin-action]').length : 0,
      latestVisibility: getComputedStyle(latestBoard).visibility,
    };
    // real click on the button (after suppression) collapses → same spot
    if (movedToggle) movedToggle.click();
    await sleep(280);
    const miniAfterCollapse = document.querySelector('[data-sb-pin-mini]');
    const collapsedAfterDrag = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: miniAfterCollapse ? r(miniAfterCollapse) : null,
      toggleRectBefore: afterButtonDrag.toggleRect,
      buttonLabel: miniAfterCollapse && miniAfterCollapse.querySelector('button') ? miniAfterCollapse.querySelector('button').getAttribute('aria-label') : null,
      hit: hitInfo(miniAfterCollapse ? miniAfterCollapse.querySelector('button') : null),
    };
    const miniBtnAfter2 = miniAfterCollapse ? miniAfterCollapse.querySelector('button') : null;
    if (miniBtnAfter2) miniBtnAfter2.click();
    await sleep(280);
    const expandedAfterDragPin = document.querySelector('[data-sb-pin]');
    const expandedAfterDrag = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: expandedAfterDragPin ? r(expandedAfterDragPin) : null,
      toggleRect: expandedAfterDragPin && expandedAfterDragPin.querySelector('[data-sb-pin-toggle]') ? r(expandedAfterDragPin.querySelector('[data-sb-pin-toggle]')) : null,
      toolbarCount: expandedAfterDragPin ? expandedAfterDragPin.querySelectorAll('[data-sb-toolbar]').length : 0,
      edited: Boolean(expandedAfterDragPin && expandedAfterDragPin.querySelector('[data-sb-pin-edited]')),
      candidate: Boolean(expandedAfterDragPin && expandedAfterDragPin.querySelector('[data-sb-candidate="r5c1:4"]')),
      actions: expandedAfterDragPin ? expandedAfterDragPin.querySelectorAll('[data-sb-pin-action]').length : 0,
      latestVisibility: getComputedStyle(latestBoard).visibility,
    };
    // --- pinned 多选: a real click focuses the overlay button (body portal, outside the card
    // figure); the card's blur handler must NOT clear the selection / hide the pinned toolbar. ---
    const pinMultiProbe = await (async () => {
      const pinEl = document.querySelector('[data-sb-pin]');
      if (!pinEl) return { error: 'no pinned overlay' };
      const cellBtn = pinEl.querySelector('[data-cell="r5c1"]');
      if (cellBtn) cellBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      await sleep(190);
      const focusInfo = () => ({
        inPin: Boolean(document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-sb-pin]')),
        inCard: Boolean(document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-sb-card]')),
        tag: document.activeElement ? String(document.activeElement.tagName || '') : '',
      });
      const before = {
        toolbar: pinEl.querySelectorAll('[data-sb-toolbar]').length,
        selected: pinEl.querySelectorAll('[data-sb-selection]').length,
        focus: focusInfo(),
      };
      const multiBtn = pinEl.querySelector('[data-sb-multi-toggle]');
      if (!multiBtn) return { error: 'no pinned 多选 toggle', before };
      // Real browsers focus a clicked button: moving focus from the card figure to this
      // portal button fires blur(relatedTarget=button) on the figure.
      multiBtn.focus();
      await sleep(90);
      const afterFocusMove = { toolbar: pinEl.querySelectorAll('[data-sb-toolbar]').length, selected: pinEl.querySelectorAll('[data-sb-selection]').length, focus: focusInfo() };
      multiBtn.click();
      await sleep(220);
      const selEl = pinEl.querySelector('[data-sb-selected]');
      const afterToggle = {
        pressed: multiBtn.getAttribute('aria-pressed'),
        multi: selEl ? selEl.getAttribute('data-sb-multi-selection') : null,
        toolbar: pinEl.querySelectorAll('[data-sb-toolbar]').length,
        selected: pinEl.querySelectorAll('[data-sb-selection]').length,
        selectedText: selEl ? selEl.textContent : '',
        selectedAttr: selEl ? selEl.getAttribute('data-sb-selected') : null,
        pinCount: document.querySelectorAll('[data-sb-pin]').length,
        focus: focusInfo(),
        pinFeedback: (pinEl.querySelector('[data-sb-pin-feedback]') || {}).textContent || '',
        cardToolbar: latest.querySelectorAll('[data-sb-toolbar]').length,
      };
      // Still in multi mode: clicking a second cell adds it; toolbar must stay.
      const cell2 = pinEl.querySelector('[data-cell="r1c2"]');
      if (cell2) cell2.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      await sleep(220);
      const afterSecond = {
        toolbar: pinEl.querySelectorAll('[data-sb-toolbar]').length,
        selected: pinEl.querySelectorAll('[data-sb-selection]').length,
        selectedCells: [...pinEl.querySelectorAll('[data-sb-selection]')].map((el) => el.getAttribute('data-sb-selection-cell')).sort(),
        pressed: (pinEl.querySelector('[data-sb-multi-toggle]') || {}).getAttribute ? pinEl.querySelector('[data-sb-multi-toggle]').getAttribute('aria-pressed') : null,
        pinCount: document.querySelectorAll('[data-sb-pin]').length,
        focus: focusInfo(),
      };
      // Escape exits multi + selection and closes the pinned toolbar (handler behavior intact).
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      await sleep(220);
      const afterEscape = {
        toolbar: pinEl.querySelectorAll('[data-sb-toolbar]').length,
        selected: pinEl.querySelectorAll('[data-sb-selection]').length,
        pinCount: document.querySelectorAll('[data-sb-pin]').length,
      };
      return { before, afterFocusMove, afterToggle, afterSecond, afterEscape };
    })();
    // scroll back once more: final unpin; the card keeps the edits
    sc.scrollTop = 0;
    await sleep(240);
    const afterBack = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      cardTag: cardTag(),
      cardCandidate: Boolean(latest.querySelector('[data-sb-candidate="r5c1:4"]')),
      cardEditedBadge: latest.querySelectorAll('[data-sb-edited]').length,
    };
    // --- 80% coverage trigger + hysteresis: below 80% no pin; pinned persists until hidden < 60% --
    const coveredNow = () => {
      const sr = sc.getBoundingClientRect();
      const br = latestBoard.getBoundingClientRect();
      return Math.round(((sr.top - br.top) / Math.max(1, br.height || 1)) * 1000) / 1000;
    };
    // Measure the board's current content offset every time (meta rows can grow after edits).
    const topInContentNow = () => {
      const sr = sc.getBoundingClientRect();
      const br = latestBoard.getBoundingClientRect();
      return br.top - sr.top + sc.scrollTop;
    };
    const setCovered = async (ratio) => {
      sc.scrollTop = Math.max(0, topInContentNow() + Math.round(boardHeight * ratio));
      await sleep(280);
      return { pins: document.querySelectorAll('[data-sb-pin]').length, covered: coveredNow() };
    };
    const belowTrigger = await setCovered(0.74);       // 74% hidden: must NOT pin
    const entered = await setCovered(0.88);            // 88% hidden: pin
    const bandSamples = [];
    for (const ratio of [0.78, 0.7, 0.66, 0.62]) {    // 60–80% hidden while pinned: stay pinned, no flicker
      bandSamples.push(await setCovered(ratio));
    }
    await sleep(160);
    const bandPins = document.querySelectorAll('[data-sb-pin]').length;
    const bandCovered = coveredNow();
    const released = await setCovered(0.52);           // 52% hidden (< 60%): release
    const deadband = await setCovered(0.7);            // 70% hidden after release: stays unpinned (no re-pin below 80%)
    const repinCoverage = await setCovered(0.9);       // 90% hidden: pin again
    sc.scrollTop = 0;
    await sleep(240);
    const releasedPins = document.querySelectorAll('[data-sb-pin]').length;
    const releaseCovered = coveredNow();
    const pinBoundary = {
      belowTriggerPins: belowTrigger.pins, belowTriggerCovered: belowTrigger.covered,
      enterPins: entered.pins, enterCovered: entered.covered,
      bandPins, bandCovered, bandSamples,
      releasePins: released.pins, releaseCovered: released.covered,
      deadbandPins: deadband.pins, deadbandCovered: deadband.covered,
      repinPins: repinCoverage.pins, repinCovered: repinCoverage.covered,
      releasedPins, finalUpCovered: releaseCovered,
    };
    sc.scrollTop = 0;
    await sleep(160);
    // --- right-sidebar open → chat floating overlay is suppressed by default ---
    try { window.localStorage.setItem('sudoku-board:sidebar-active', String(Date.now())); } catch { /* ignore */ }
    window.dispatchEvent(new Event('sudoku-board:sidebar-open-changed'));
    scrollPast();
    await sleep(300);
    const sidebarSuppressed = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      markerFresh: (() => { try { const ts = Number(window.localStorage.getItem('sudoku-board:sidebar-active') || 0); return ts > 0 && Date.now() - ts < 3500 } catch { return false } })(),
    };
    try { window.localStorage.removeItem('sudoku-board:sidebar-active'); } catch { /* ignore */ }
    window.dispatchEvent(new Event('sudoku-board:sidebar-open-changed'));
    await sleep(300);
    const resumedPin = document.querySelector('[data-sb-pin]');
    const sidebarResumed = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: resumedPin ? r(resumedPin) : null,
      latestVisibility: getComputedStyle(latestBoard).visibility,
    };
    sc.scrollTop = 0;
    await sleep(140);
    return { cards: cardEls.length, baseline, pinned, collapsed, dragMini, expandedFromMini, panelDragged, zoomIn, zoomOut, zoomWheelIn, zoomWheelOut, editStart, editCandidate, editRecord, afterUp, afterRepin, afterButtonDrag, collapsedAfterDrag, expandedAfterDrag, pinMultiProbe, afterBack, pinBoundary, sidebarSuppressed, sidebarResumed, width: window.innerWidth, height: window.innerHeight, errors: Array.isArray(window.__errors) ? window.__errors.slice() : [] };
  })()`)
  const cdpErrors = cdp.errorEvents.slice(mark).map((e) => e.source + ': ' + e.text)
  const outWidth = out && out.width
  const outHeight = out && out.height
  return { ...out, width, viewport: { width: outWidth, height: outHeight }, cdpErrors }
}

/**
 * Desktop pin flow (emulated 1400×900 viewport): the pinned overlay defaults
 * larger (board >= 520px, bounded to the viewport), stays topmost over the
 * fake topbar/whale layer, and can be dragged by its top-right button too;
 * collapsing keeps the floating button at the exact same spot; zoom −/+ works
 * while the button stays fixed; editing in place works with the keyboard (4
 * toggles candidate 4 like clicking candidate:4) and the three direct tag
 * buttons (记录 saves/inserts without scrolling).
 */
async function runPinDesktopTest(cdp, { spec, width }) {
  const mark = cdp.errorEvents.length
  const rendered = await evalAsync(cdp, 'window.__renderPinnedCard(' + JSON.stringify(spec.text) + ', ' + String(width) + ', { cards: 2, topbar: true })')
  if (!rendered || !rendered.ok) return { error: 'desktop pin render failed: ' + JSON.stringify(rendered), width, cdpErrors: [] }
  await sleep(200)
  const out = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top * 100) / 100, bottom: Math.round(b.bottom * 100) / 100, left: Math.round(b.left * 100) / 100, right: Math.round(b.right * 100) / 100, width: Math.round(b.width * 100) / 100, height: Math.round(b.height * 100) / 100 }; };
    const hitInfo = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { tag: hit ? hit.tagName : null, inside: Boolean(hit && (hit === el || el.contains(hit))) }; };
    const dragPointer = async (startEl, dx, dy, pid) => {
      const b = startEl.getBoundingClientRect();
      const x0 = b.left + b.width / 2, y0 = b.top + b.height / 2;
      const mk = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y });
      startEl.dispatchEvent(mk('pointerdown', x0, y0));
      window.dispatchEvent(mk('pointermove', x0 + dx, y0 + dy));
      await sleep(60);
      window.dispatchEvent(mk('pointerup', x0 + dx, y0 + dy));
      await sleep(60);
    };
    const sc = document.getElementById('pin-scroller');
    if (!sc) return { error: 'no #pin-scroller' };
    const topbarEl = document.querySelector('[data-sb-test-topbar]');
    const topbarRect = topbarEl ? r(topbarEl) : null;
    const cardEls = Array.from(sc.querySelectorAll('[data-sb-card]'));
    const latest = cardEls[cardEls.length - 1];
    const boards = cardEls.map((c) => c.querySelector('[data-sb-board]'));
    const latestBoard = boards[boards.length - 1];
    const cardTag = () => { const el = latest.querySelector('[data-sb-tag-value]'); return el ? el.textContent : null; };
    const zoomInfo = () => {
      const pin = document.querySelector('[data-sb-pin]');
      const toggle = pin ? pin.querySelector('[data-sb-pin-toggle]') : null;
      return {
        rect: pin ? r(pin) : null,
        toggleRect: toggle ? r(toggle) : null,
        percent: pin && pin.querySelector('[data-sb-pin-zoom]') ? pin.querySelector('[data-sb-pin-zoom]').textContent : null,
        stored: (() => { try { return window.localStorage.getItem('sudoku-board:pin-zoom:v1') } catch { return null } })(),
      };
    };
    const baseline = {
      pins: document.querySelectorAll('[data-sb-pin]').length,
      minis: document.querySelectorAll('[data-sb-pin-mini]').length,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      desktop: window.innerWidth >= 1024,
      latestVisibility: getComputedStyle(latestBoard).visibility,
    };
    const scRect0 = sc.getBoundingClientRect();
    const boardTopInContent = latestBoard.getBoundingClientRect().top - scRect0.top + sc.scrollTop;
    const boardHeight = latestBoard.getBoundingClientRect().height || 400;
    const scrollPast = () => { sc.scrollTop = boardTopInContent + Math.ceil(boardHeight * 0.9) };
    scrollPast();
    await sleep(260);
    const pinEl = document.querySelector('[data-sb-pin]');
    const pinRect = pinEl ? r(pinEl) : null;
    const toggleEl = pinEl ? pinEl.querySelector('[data-sb-pin-toggle]') : null;
    const pinned = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: pinRect,
      width: pinRect ? pinRect.width : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      topbarRect,
      overlapsTopbar: Boolean(pinRect && topbarRect && pinRect.top < topbarRect.bottom && pinRect.bottom > topbarRect.top),
      parentIsBody: Boolean(pinEl && pinEl.parentElement === document.body),
      zIndex: pinEl ? Number(getComputedStyle(pinEl).zIndex) : null,
      actions: pinEl ? pinEl.querySelectorAll('[data-sb-pin-action]').length : 0,
      actionLabels: pinEl ? Array.from(pinEl.querySelectorAll('[data-sb-pin-action]')).map((el) => el.textContent) : [],
      toggleRect: toggleEl ? r(toggleEl) : null,
      toggleText: toggleEl ? toggleEl.textContent : null,
      boardRect: pinEl && pinEl.querySelector('[data-sb-pin-board]') ? r(pinEl.querySelector('[data-sb-pin-board]')) : null,
      headCount: pinEl ? pinEl.querySelectorAll('[data-sb-pin-head]').length : 0,
      toggleOverlapsCells: (() => {
        if (!toggleEl || !pinEl) return null;
        const tr = toggleEl.getBoundingClientRect();
        return [...pinEl.querySelectorAll('[data-cell]')].some((el) => {
          const cr = el.getBoundingClientRect();
          return cr.left < tr.right - 0.5 && cr.right > tr.left + 0.5 && cr.top < tr.bottom - 0.5 && cr.bottom > tr.top + 0.5;
        });
      })(),
      latestVisibility: getComputedStyle(latestBoard).visibility,
      scroller: r(sc),
    };
    // drag the expanded panel by its top-right button (-90, +60)
    const dragStartPin = document.querySelector('[data-sb-pin]');
    const dragStartToggle = dragStartPin ? dragStartPin.querySelector('[data-sb-pin-toggle]') : null;
    const dragStartRect = dragStartPin ? r(dragStartPin) : null;
    const dragStartToggleRect = dragStartToggle ? r(dragStartToggle) : null;
    if (dragStartToggle) await dragPointer(dragStartToggle, -90, 60, 51);
    const postDragToggle = document.querySelector('[data-sb-pin] [data-sb-pin-toggle]');
    if (postDragToggle) postDragToggle.click();
    await sleep(50);
    const suppressed = { pinCount: document.querySelectorAll('[data-sb-pin]').length, miniCount: document.querySelectorAll('[data-sb-pin-mini]').length };
    await sleep(380);
    const movedPin = document.querySelector('[data-sb-pin]');
    const movedToggle = movedPin ? movedPin.querySelector('[data-sb-pin-toggle]') : null;
    const afterDrag = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      suppressedPinCount: suppressed.pinCount,
      suppressedMiniCount: suppressed.miniCount,
      startRect: dragStartRect,
      startToggleRect: dragStartToggleRect,
      expected: dragStartRect ? { left: dragStartRect.left - 90, top: dragStartRect.top + 60 } : null,
      rect: movedPin ? r(movedPin) : null,
      toggleRect: movedToggle ? r(movedToggle) : null,
      parentIsBody: Boolean(movedPin && movedPin.parentElement === document.body),
      zIndex: movedPin ? Number(getComputedStyle(movedPin).zIndex) : null,
      actions: movedPin ? movedPin.querySelectorAll('[data-sb-pin-action]').length : 0,
      hitAtToggle: hitInfo(movedToggle),
      latestVisibility: getComputedStyle(latestBoard).visibility,
    };
    // collapse → floating button at the exact same spot; expand → button back at that spot
    const toggleBeforeCollapse = document.querySelector('[data-sb-pin] [data-sb-pin-toggle]');
    const toggleRectBefore = toggleBeforeCollapse ? r(toggleBeforeCollapse) : null;
    if (toggleBeforeCollapse) toggleBeforeCollapse.click();
    await sleep(280);
    const miniEl = document.querySelector('[data-sb-pin-mini]');
    const miniBtn = miniEl ? miniEl.querySelector('button') : null;
    const collapsed = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: miniEl ? r(miniEl) : null,
      toggleRectBefore,
      buttonRect: miniBtn ? r(miniBtn) : null,
      hit: hitInfo(miniBtn),
      label: miniBtn ? miniBtn.getAttribute('aria-label') : null,
    };
    if (miniBtn) miniBtn.click();
    await sleep(280);
    const expandedPin = document.querySelector('[data-sb-pin]');
    const expandedToggle = expandedPin ? expandedPin.querySelector('[data-sb-pin-toggle]') : null;
    const expanded = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      rect: expandedPin ? r(expandedPin) : null,
      toggleRect: expandedToggle ? r(expandedToggle) : null,
      actions: expandedPin ? expandedPin.querySelectorAll('[data-sb-pin-action]').length : 0,
      toolbarCount: expandedPin ? expandedPin.querySelectorAll('[data-sb-toolbar]').length : 0,
    };
    // zoom −/+: board grows left/down, button stays at the anchor
    const zBefore = zoomInfo();
    const zin = expandedPin ? expandedPin.querySelector('[data-sb-pin-zoom-in]') : null;
    if (zin) zin.click();
    await sleep(260);
    const zoomIn = { before: zBefore, ...zoomInfo() };
    const zout = document.querySelector('[data-sb-pin] [data-sb-pin-zoom-out]');
    if (zout) zout.click();
    await sleep(260);
    const zoomOut = zoomInfo();
    // edit in place: click r5c1 → toolbar inside overlay; keyboard 4 toggles candidate 4
    const scrollBeforeEdit = sc.scrollTop;
    const editPin = document.querySelector('[data-sb-pin]');
    const cell = editPin ? editPin.querySelector('[data-cell="r5c1"]') : null;
    const tagBeforeEdit = cardTag();
    if (cell) cell.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(190);
    const editPin1 = document.querySelector('[data-sb-pin]');
    const tb = editPin1 ? editPin1.querySelector('[data-sb-toolbar]') : null;
    const optsRow = tb ? tb.querySelector('[data-sb-options]') : null;
    const tabsRow = tb ? tb.querySelector('[data-sb-tabs]') : null;
    const editStart = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      scrollStayed: sc.scrollTop === scrollBeforeEdit,
      toolbar: Boolean(tb),
      options: tb ? tb.querySelectorAll('[data-sb-option]').length : 0,
      candidateActive: Boolean(tb && tb.querySelector('[data-sb-tool="candidate"][aria-pressed="true"]')),
      optionsBeforeTabs: optsRow && tabsRow ? r(optsRow).bottom <= r(tabsRow).top + 1.5 : false,
      actions: editPin1 ? editPin1.querySelectorAll('[data-sb-pin-action]').length : 0,
      selectionCount: editPin1 ? editPin1.querySelectorAll('[data-sb-selection]').length : 0,
    };
    const overlayMode = () => {
      const pin = document.querySelector('[data-sb-pin]');
      const tbx = pin ? pin.querySelector('[data-sb-toolbar]') : null;
      const tabs = tbx ? Array.from(tbx.querySelectorAll('[data-sb-tool]')) : [];
      const act = tabs.find((el) => el.getAttribute('aria-pressed') === 'true');
      return {
        active: act ? act.getAttribute('data-sb-tool') : null,
        options: tbx ? tbx.querySelectorAll('[data-sb-option]').length : 0,
        scrollStayed: sc.scrollTop === scrollBeforeEdit,
        selectionCount: pin ? pin.querySelectorAll('[data-sb-selection]').length : 0,
      };
    };
    const pressKey = async (k) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'Key' + k.toUpperCase(), bubbles: true, cancelable: true }));
      await sleep(120);
    };
    await pressKey('q');
    const keyQ = overlayMode();
    await pressKey('e');
    const keyE = overlayMode();
    await pressKey('r');
    const keyR = overlayMode();
    await pressKey('w');
    const keyW = overlayMode();
    const editModeKeys = { q: keyQ, e: keyE, r: keyR, w: keyW };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '4', code: 'Digit4', bubbles: true, cancelable: true }));
    await sleep(230);
    const editPin2 = document.querySelector('[data-sb-pin]');
    const tagAfterCand = cardTag();
    const editCandidate = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      scrollStayed: sc.scrollTop === scrollBeforeEdit,
      candidateShown: Boolean(editPin2 && editPin2.querySelector('[data-sb-candidate="r5c1:4"]')),
      editedBadge: editPin2 ? editPin2.querySelectorAll('[data-sb-pin-edited]').length : 0,
      tagChanged: tagAfterCand !== tagBeforeEdit,
      cardTag: tagAfterCand,
      actions: editPin2 ? editPin2.querySelectorAll('[data-sb-pin-action]').length : 0,
    };
    const recordBtn = editPin2 ? editPin2.querySelector('[data-sb-pin-action="record"]') : null;
    if (recordBtn) recordBtn.click();
    await sleep(320);
    const editPin3 = document.querySelector('[data-sb-pin]');
    const editRecord = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      scrollStayed: sc.scrollTop === scrollBeforeEdit,
      feedback: editPin3 && editPin3.querySelector('[data-sb-pin-feedback]') ? editPin3.querySelector('[data-sb-pin-feedback]').textContent : null,
      actions: editPin3 ? editPin3.querySelectorAll('[data-sb-pin-action]').length : 0,
      cardTag: cardTag(),
      inserted: window.__insertedTags.map((x) => ({ ...x })),
      snapshots: window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))),
      toolbarStillOpen: Boolean(editPin3 && editPin3.querySelector('[data-sb-toolbar]')),
    };
    sc.scrollTop = 0;
    await sleep(240);
    const afterBack = {
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
      latestVisibility: getComputedStyle(latestBoard).visibility,
      cardTag: cardTag(),
      cardCandidate: Boolean(latest.querySelector('[data-sb-candidate="r5c1:4"]')),
      cardEditedBadge: latest.querySelectorAll('[data-sb-edited]').length,
    };
    return { baseline, pinned, afterDrag, collapsed, expanded, zoomIn, zoomOut, editStart, editModeKeys, editCandidate, editRecord, afterBack, errors: Array.isArray(window.__errors) ? window.__errors.slice() : [] };
  })()`)
  const cdpErrors = cdp.errorEvents.slice(mark).map((e) => e.source + ': ' + e.text)
  return { width, desktop: true, ...out, cdpErrors }
}

async function capturePinShowcase(cdp, { spec, width, outPath }) {
  const rendered = await evalAsync(cdp, 'window.__renderPinnedCard(' + JSON.stringify(spec.text) + ', ' + String(width) + ', { cards: 2 })')
  if (!rendered || !rendered.ok) throw new Error('pin showcase render failed: ' + JSON.stringify(rendered))
  await sleep(200)
  const info = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const sc = document.getElementById('pin-scroller');
    const cards = Array.from(sc.querySelectorAll('[data-sb-card]'));
    const board = cards[cards.length - 1].querySelector('[data-sb-board]');
    const scRect = sc.getBoundingClientRect();
    sc.scrollTop = board.getBoundingClientRect().top - scRect.top + sc.scrollTop + 90;
    await sleep(240);
    const pin = document.querySelector('[data-sb-pin]');
    return { pinned: Boolean(pin), text: pin ? pin.innerText : null };
  })()`)
  const shotRes = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.max(1000, Math.ceil((await pageContentSize(cdp)).width)), height: Math.max(400, Math.ceil((await pageContentSize(cdp)).height)), scale: 1 },
  })
  const png = Buffer.from(shotRes.data, 'base64')
  fs.writeFileSync(outPath, png)
  return { path: outPath, bytes: png.length, info }
}

/**
 * Right-sidebar flow: render SidebarBoard in a fixed-width pane with a stubbed
 * /sudoku-board/current-card + /sudoku-board/sidebar, verify default candidate
 * tool/options order/nine colours, candidate + purple edits pushing live state,
 * 记录 tag inserting + saving an edited snapshot, pin disabled, and the
 * error→retry recovery.
 */
async function runSidebarTest(cdp, { card, width }) {
  const mark = cdp.errorEvents.length
  const rendered = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(card) + ', ' + JSON.stringify({ width, height: 760 }) + ')')
  if (!rendered || !rendered.ok) return { error: 'sidebar render failed: ' + JSON.stringify(rendered), width, cdpErrors: [] }
  const out = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top * 100) / 100, bottom: Math.round(b.bottom * 100) / 100, left: Math.round(b.left * 100) / 100, right: Math.round(b.right * 100) / 100, width: Math.round(b.width * 100) / 100, height: Math.round(b.height * 100) / 100 }; };
    const txt = (sel) => { const el = document.querySelector(sel); return el ? el.textContent : null; };
    const pickPost = (p) => p ? { sessionId: p.sessionId, state: p.state } : null;
    const shell = document.getElementById('sidebar-shell');
    const fig = document.querySelector('[data-sb-card]');
    const wrap = document.querySelector('[data-sb-sidebar]');
    if (!shell || !fig || !wrap) return { error: 'missing sidebar shell/card/wrapper', body: document.body.innerText.slice(0, 240) };
    const boardEl = fig.querySelector('[data-sb-board]');
    const fitInfo = () => {
      if (!boardEl) return null;
      const svg = boardEl.querySelector('[data-sb-svg]');
      const br = boardEl.getBoundingClientRect();
      const sr = svg ? svg.getBoundingClientRect() : null;
      // board wrapper: 1px border + 2px padding each side → content box = rect - 6
      const content = { width: Math.round((br.width - 6) * 100) / 100, height: Math.round((br.height - 6) * 100) / 100 };
      // Draw a board svg in a 0..740 x 0..730 viewBox with preserveAspectRatio meet.
      const scale = Math.min(content.width / 740, content.height / 730);
      const drawn = { width: Math.round(740 * scale * 100) / 100, height: Math.round(730 * scale * 100) / 100 };
      // Generic UI layout audit: visible empty leaf blocks inside the topbar row
      // or the toolbar note row are "blank lines" — flag them. (Color swatch
      // option buttons are intentionally textless but live in the options row.)
      const blankBlocks = [];
      for (const sel of ['[data-sb-meta]', '[data-sb-toolbar-note]']) {
        const rootEl = fig.querySelector(sel);
        if (!rootEl) continue;
        rootEl.querySelectorAll('*').forEach((el) => {
          if (el.children.length > 0) return;
          if (el.matches('svg, img, input, textarea')) return;
          const cs = getComputedStyle(el);
          const b = el.getBoundingClientRect();
          if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return;
          if (b.width < 2 || b.height < 6) return;
          if (String(el.textContent || '').trim() === '') {
            blankBlocks.push({ parent: sel, tag: el.tagName, data: Array.from(el.attributes).filter((a) => a.name.indexOf('data-') === 0).map((a) => a.name).join(','), height: Math.round(b.height * 100) / 100 });
          }
        });
      }
      const noteEl = fig.querySelector('[data-sb-toolbar-note]');
      return {
        blankBlocks,
        metaFeedbackInside: Boolean(fig.querySelector('[data-sb-meta] [data-sb-tag-feedback]')),
        noteText: noteEl ? noteEl.textContent : null,
        overflowX: wrap.scrollWidth > wrap.clientWidth + 1,
        overflowY: wrap.scrollHeight > wrap.clientHeight + 1,
        figureRect: r(fig),
        shellRect: r(shell),
        metaRect: r(fig.querySelector('[data-sb-meta]')),
        boardRect: r(boardEl),
        svgRect: sr ? { ...r(svg), width: Math.round(sr.width * 100) / 100, height: Math.round(sr.height * 100) / 100 } : null,
        content,
        drawn,
        fillsWidth: Math.abs(drawn.width - content.width) <= 1.5,
        fillsHeight: Math.abs(drawn.height - content.height) <= 1.5,
        inside: drawn.width <= content.width + 1 && drawn.height <= content.height + 1,
      };
    };
    const readOptions = (tb) => {
      const area = tb ? tb.querySelector('[data-sb-options]') : null;
      if (!area) return null;
      const items = Array.from(area.querySelectorAll('[data-sb-option]')).map((el) => {
        const b = r(el);
        return { key: el.getAttribute('data-sb-option'), text: el.textContent, top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height };
      });
      const rowTops = Array.from(new Set(items.map((it) => Math.round(it.top))));
      return {
        cols: area.getAttribute('data-sb-options-cols'),
        area: r(area),
        count: items.length,
        rows: rowTops.length,
        rowTops,
        items,
        minWidth: items.length ? Math.min(...items.map((it) => it.width)) : 0,
        maxWidth: items.length ? Math.max(...items.map((it) => it.width)) : 0,
        minHeight: items.length ? Math.min(...items.map((it) => it.height)) : 0,
        maxHeight: items.length ? Math.max(...items.map((it) => it.height)) : 0,
      };
    };
    const posts0 = window.__sidebarState.posts.slice();
    const ready = {
      status: wrap.getAttribute('data-sb-sidebar'),
      gets: window.__sidebarState.gets,
      hasFigure: true,
      pinEligible: fig.getAttribute('data-sb-pin-eligible'),
      title: fig.getAttribute('aria-label'),
      tagVisible: Boolean(fig.querySelector('[data-sb-tag-value]')),
      metaText: (() => { const m = fig.querySelector('[data-sb-meta]'); return m ? m.textContent : null })(),
      metaHasTag: (() => { const m = fig.querySelector('[data-sb-meta]'); return Boolean(m && /@MaEw#/.test(m.textContent)) })(),
      metaButtons: Array.from(fig.querySelectorAll('[data-sb-tag-action]')).map((el) => r(el)),
      metaRect: r(fig.querySelector('[data-sb-meta]')),
      state: txt('[data-sb-state]'),
      toolbarCount: fig.querySelectorAll('[data-sb-toolbar]').length,
      restToolbar: (() => {
        const tb = fig.querySelector('[data-sb-toolbar]');
        if (!tb) return null;
        const hint = tb.querySelector('[data-sb-tool-hint]');
        const tabs = Array.from(tb.querySelectorAll('[data-sb-tool]')).map((el) => ({ key: el.getAttribute('data-sb-tool'), pressed: el.getAttribute('aria-pressed') }));
        return {
          exists: true,
          hint: hint ? hint.textContent : null,
          options: tb.querySelectorAll('[data-sb-option]').length,
          optionsGrid: readOptions(tb),
          tabs: tabs.length,
          candidateActive: tabs.some((t) => t.key === 'candidate' && t.pressed === 'true'),
          inside: tb.getBoundingClientRect().width > 0 && tb.getBoundingClientRect().height > 0,
          size: tb.getAttribute('data-sb-toolbar-size'),
          height: Math.round(tb.getBoundingClientRect().height * 100) / 100,
        };
      })(),
      pinCount: document.querySelectorAll('[data-sb-pin]').length,
      sidebarActiveMarker: (() => { try { const ts = Number(window.localStorage.getItem('sudoku-board:sidebar-active') || 0); return ts > 0 && Date.now() - ts < 3500 } catch { return false } })(),
      shellRect: r(shell),
      figureRect: r(fig),
      boardOverflow: boardEl ? boardEl.scrollWidth > boardEl.clientWidth + 1 : null,
      sidebarOverflow: wrap.scrollWidth > wrap.clientWidth + 1,
      fit: fitInfo(),
      posts: posts0.map(pickPost),
    };
    // Q/W/E/R switch the sidebar tool tabs even before any cell is selected
    const pressKey = async (k) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'Key' + k.toUpperCase(), bubbles: true, cancelable: true }));
      await sleep(90);
    };
    const toolNow = () => {
      const tbx = fig.querySelector('[data-sb-toolbar]');
      const tabs = tbx ? Array.from(tbx.querySelectorAll('[data-sb-tool]')) : [];
      const act = tabs.find((el) => el.getAttribute('aria-pressed') === 'true');
      return {
        active: act ? act.getAttribute('data-sb-tool') : null,
        options: tbx ? tbx.querySelectorAll('[data-sb-option]').length : 0,
        optionsGrid: readOptions(tbx),
        hint: tbx && tbx.querySelector('[data-sb-tool-hint]') ? tbx.querySelector('[data-sb-tool-hint]').textContent : null,
        toolbarHeight: tbx ? Math.round(tbx.getBoundingClientRect().height * 100) / 100 : null,
        selectedCount: fig.querySelectorAll('[data-sb-selection]').length,
      };
    };
    await pressKey('e');
    const keyE = toolNow();
    await pressKey('q');
    const keyQ = toolNow();
    await pressKey('w');
    const keyW = toolNow();
    const keyboardModes = { e: keyE, q: keyQ, w: keyW };
    // click a cell → toolbar appears with default candidate tool; options above tabs
    const cell = fig.querySelector('[data-cell="r5c1"]');
    if (cell) cell.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(110);
    const tb = fig.querySelector('[data-sb-toolbar]');
    const optsRow = tb ? tb.querySelector('[data-sb-options]') : null;
    const tabsRow = tb ? tb.querySelector('[data-sb-tabs]') : null;
    const tabEls = tb ? Array.from(tb.querySelectorAll('[data-sb-tool]')).map((el) => ({ key: el.getAttribute('data-sb-tool'), pressed: el.getAttribute('aria-pressed') })) : [];
    const selEl = tb ? tb.querySelector('[data-sb-selected]') : null;
    const select = {
      toolbar: Boolean(tb),
      defaultOptions: tb ? tb.querySelectorAll('[data-sb-option]').length : 0,
      candidateActive: tabEls.some((t) => t.key === 'candidate' && t.pressed === 'true'),
      optionsBeforeTabs: optsRow && tabsRow ? r(optsRow).bottom <= r(tabsRow).top + 1.5 : false,
      selectedText: selEl ? selEl.textContent : null,
      fit: fitInfo(),
      figureRect: r(fig),
      toolbarSize: tb ? tb.getAttribute('data-sb-toolbar-size') : null,
      toolbarHeight: tb ? Math.round(tb.getBoundingClientRect().height * 100) / 100 : null,
      optionRect: tb && tb.querySelector('[data-sb-option]') ? r(tb.querySelector('[data-sb-option]')) : null,
      optionsGrid: readOptions(tb),
      tabRect: tb && tb.querySelector('[data-sb-tool]') ? r(tb.querySelector('[data-sb-tool]')) : null,
      resetRect: tb && tb.querySelector('[data-sb-reset]') ? r(tb.querySelector('[data-sb-reset]')) : null,
      infoRect: tb && tb.querySelector('[data-sb-toolbar-info]') ? r(tb.querySelector('[data-sb-toolbar-info]')) : null,
    };
    // Switching tools (and no selection vs selection) must NOT resize the board:
    // the sidebar toolbar has fixed-height rows, so every mode keeps the same
    // toolbar height and the same drawn board size.
    const modeSwitch = [];
    for (const m of ['digit', 'color', 'border', 'candidate']) {
      const tab = fig.querySelector('[data-sb-tool="' + m + '"]');
      if (tab) tab.click();
      await sleep(85);
      const tbm = fig.querySelector('[data-sb-toolbar]');
      modeSwitch.push({
        mode: m,
        fit: fitInfo(),
        toolbarHeight: tbm ? Math.round(tbm.getBoundingClientRect().height * 100) / 100 : null,
        options: tbm ? tbm.querySelectorAll('[data-sb-option]').length : 0,
        optionsGrid: readOptions(tbm),
        note: tbm && tbm.querySelector('[data-sb-toolbar-note]') ? tbm.querySelector('[data-sb-toolbar-note]').textContent : null,
        active: tbm && tbm.querySelector('[data-sb-tool="' + m + '"]') ? tbm.querySelector('[data-sb-tool="' + m + '"]').getAttribute('aria-pressed') : null,
      });
    }
    // default candidate: toggle candidate 4 at r5c1 → live sync push
    const tbCand = fig.querySelector('[data-sb-toolbar]');
    const candBtn = tbCand ? tbCand.querySelector('[data-sb-option="candidate:4"]') : null;
    if (candBtn) candBtn.click();
    await sleep(330);
    const candPosts = window.__sidebarState.posts.slice();
    const candidate = { post: pickPost(candPosts[candPosts.length - 1]) };
    // colour tab → nine swatches + 无色; paint purple → live sync push
    const colorTab = fig.querySelector('[data-sb-tool="color"]');
    if (colorTab) colorTab.click();
    await sleep(100);
    const tb2 = fig.querySelector('[data-sb-toolbar]');
    const optionEls = tb2 ? Array.from(tb2.querySelectorAll('[data-sb-option]')) : [];
    const swatches = optionEls.map((el) => el.getAttribute('data-sb-option')).filter((k) => k && k.indexOf('color:') === 0 && k !== 'color:clear');
    const color = { options: optionEls.length, swatches };
    const purple = tb2 ? tb2.querySelector('[data-sb-option="color:p"]') : null;
    if (purple) purple.click();
    await sleep(330);
    const colorPosts = window.__sidebarState.posts.slice();
    color.post = pickPost(colorPosts[colorPosts.length - 1]);
    // 记录 tag → snapshot + insert
    const recordBtn = fig.querySelector('[data-sb-tag-action="record"]');
    if (recordBtn) recordBtn.click();
    await sleep(320);
    const recInserted = window.__insertedTags.slice();
    const recSnapshots = window.__snapshots.map((entry) => ({ stateId: entry.stateId, purpose: entry.purpose, snapshot: entry.snapshot }));
    const recTag = (recInserted[0] && recInserted[0].tag) || (recSnapshots[0] && recSnapshots[0].snapshot && recSnapshots[0].snapshot.tag) || null;
    const record = {
      feedback: txt('[data-sb-tag-feedback]'),
      tag: recTag,
      tagVisible: Boolean(fig.querySelector('[data-sb-tag-value]')),
      metaText: (() => { const m = fig.querySelector('[data-sb-meta]'); return m ? m.textContent : null })(),
      metaHasTag: (() => { const m = fig.querySelector('[data-sb-meta]'); return Boolean(m && /@MaEw#/.test(m.textContent)) })(),
      fit: fitInfo(),
      inserted: recInserted,
      snapshots: recSnapshots,
    };
    // clicking outside the sidebar clears selection but the toolbar stays present
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 99, pointerType: 'mouse', button: 0 }));
    await sleep(110);
    const tbOut = fig.querySelector('[data-sb-toolbar]');
    const afterOutside = {
      toolbar: Boolean(tbOut),
      hint: tbOut && tbOut.querySelector('[data-sb-tool-hint]') ? tbOut.querySelector('[data-sb-tool-hint]').textContent : null,
      options: tbOut ? tbOut.querySelectorAll('[data-sb-option]').length : 0,
      optionsGrid: readOptions(tbOut),
      selectedCount: fig.querySelectorAll('[data-sb-selection]').length,
      tagVisible: Boolean(fig.querySelector('[data-sb-tag-value]')),
      metaHasTag: (() => { const m = fig.querySelector('[data-sb-meta]'); return Boolean(m && /@MaEw#/.test(m.textContent)) })(),
      fit: fitInfo(),
    };
    // Mobile/touch multi-select: long-press (touch hold 500ms) r4c6 enters multi
    // mode (trailing click suppressed); tapping r4c7 adds it; candidate 4 toggles
    // on both; Backspace clears both; outside touch clears the selection.
    const selSnap = () => {
      const el = fig.querySelector('[data-sb-selected]');
      return {
        cells: Array.from(fig.querySelectorAll('[data-sb-selection]')).map((e) => e.getAttribute('data-sb-selection-cell')).filter(Boolean),
        count: fig.querySelectorAll('[data-sb-selection]').length,
        text: el ? el.textContent : null,
        multi: el ? el.getAttribute('data-sb-multi-selection') : null,
        figureMulti: fig.getAttribute('data-sb-multi-selection'),
      };
    };
    const tapCell = async (name, modifiers) => {
      const c = fig.querySelector('[data-cell="' + name + '"]');
      if (!c) return false;
      c.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, ctrlKey: Boolean(modifiers && modifiers.ctrl), shiftKey: Boolean(modifiers && modifiers.shift) }));
      await sleep(95);
      return true;
    };
    await pressKey('w');
    const touchSelection = { long: null, added: null, candidates: null, cleared: null, afterOutside: null };
    const touchLp = fig.querySelector('[data-cell="r4c6"]');
    if (touchLp) {
      const b = touchLp.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      touchLp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y }));
      await sleep(640);
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0, clientX: x, clientY: y }));
      await sleep(40);
      touchLp.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      await sleep(95);
      touchSelection.long = selSnap();
    }
    await tapCell('r4c7');
    touchSelection.added = selSnap();
    await pressKey('4');
    touchSelection.candidates = ['r4c6', 'r4c7'].map((name) => Boolean(fig.querySelector('[data-sb-candidate="' + name + ':4"]')));
    await pressKey('Backspace');
    touchSelection.cleared = ['r4c6', 'r4c7'].map((name) => !fig.querySelector('[data-sb-candidate="' + name + ':4"]'));
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 78, pointerType: 'touch', button: 0 }));
    await sleep(110);
    touchSelection.afterOutside = selSnap();
    // pin disabled even when the sidebar pane scrolls past the board
    if (wrap) wrap.scrollTop = 320;
    await sleep(180);
    const pinAfterScroll = document.querySelectorAll('[data-sb-pin]').length;
    return { width: ${JSON.stringify(width)}, ready, keyboardModes, select, modeSwitch, candidate, color, record, afterOutside, touchSelection, pinAfterScroll, errors: Array.isArray(window.__errors) ? window.__errors.slice() : [] };
  })()`)
  // error → retry flow (re-render with a failing current-card fetch)
  const errRender = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(card) + ', ' + JSON.stringify({ width, height: 760, mode: 'fail' }) + ')')
  await sleep(140)
  const errorFlow = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const el = document.querySelector('[data-sb-sidebar="error"]');
    const hasRetry = Boolean(document.querySelector('[data-sb-sidebar-retry]'));
    const errorText = el ? el.textContent.slice(0, 140) : null;
    window.__sidebarState.mode = 'ok';
    const btn = document.querySelector('[data-sb-sidebar-retry]');
    if (btn) btn.click();
    await sleep(430);
    const wrap = document.querySelector('[data-sb-sidebar]');
    return {
      errorShown: Boolean(el),
      errorText,
      hasRetry,
      readyAfterRetry: wrap ? wrap.getAttribute('data-sb-sidebar') : null,
      retryErrorText: wrap && wrap.getAttribute('data-sb-sidebar') === 'error' ? wrap.textContent.slice(0, 140) : null,
    };
  })()`)
  const cdpErrors = cdp.errorEvents.slice(mark).map((e) => e.source + ': ' + e.text)
  return { width, rendered, ...out, errorFlow, cdpErrors }
}

async function capturePinEditShowcase(cdp, { spec, width, outPath }) {
  const rendered = await evalAsync(cdp, 'window.__renderPinnedCard(' + JSON.stringify(spec.text) + ', ' + String(width) + ', { cards: 2 })')
  if (!rendered || !rendered.ok) throw new Error('pin edit showcase render failed: ' + JSON.stringify(rendered))
  await sleep(200)
  const info = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const sc = document.getElementById('pin-scroller');
    const cards = Array.from(sc.querySelectorAll('[data-sb-card]'));
    const board = cards[cards.length - 1].querySelector('[data-sb-board]');
    const scRect = sc.getBoundingClientRect();
    sc.scrollTop = board.getBoundingClientRect().top - scRect.top + sc.scrollTop + 90;
    await sleep(240);
    const pin = document.querySelector('[data-sb-pin]');
    const cell = pin ? pin.querySelector('[data-cell="r5c1"]') : null;
    if (cell) cell.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(180);
    const opt = document.querySelector('[data-sb-pin] [data-sb-option="candidate:4"]');
    if (opt) opt.click();
    await sleep(260);
    const now = document.querySelector('[data-sb-pin]');
    return {
      pinned: Boolean(now),
      toolbar: Boolean(now && now.querySelector('[data-sb-toolbar]')),
      selected: now && now.querySelector('[data-sb-selected]') ? now.querySelector('[data-sb-selected]').textContent : null,
      candidate4: Boolean(now && now.querySelector('[data-sb-candidate="r5c1:4"]')),
      edited: Boolean(now && now.querySelector('[data-sb-pin-edited]')),
      actions: now ? now.querySelectorAll('[data-sb-pin-action]').length : 0,
    };
  })()`)
  const shotRes = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.max(1000, Math.ceil((await pageContentSize(cdp)).width)), height: Math.max(400, Math.ceil((await pageContentSize(cdp)).height)), scale: 1 },
  })
  const png = Buffer.from(shotRes.data, 'base64')
  fs.writeFileSync(outPath, png)
  return { path: outPath, bytes: png.length, info }
}

async function capturePinMiniShowcase(cdp, { spec, width, outPath }) {
  const rendered = await evalAsync(cdp, 'window.__renderPinnedCard(' + JSON.stringify(spec.text) + ', ' + String(width) + ', { cards: 2 })')
  if (!rendered || !rendered.ok) throw new Error('pin mini showcase render failed: ' + JSON.stringify(rendered))
  await sleep(200)
  const info = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const sc = document.getElementById('pin-scroller');
    const cards = Array.from(sc.querySelectorAll('[data-sb-card]'));
    const board = cards[cards.length - 1].querySelector('[data-sb-board]');
    const scRect = sc.getBoundingClientRect();
    sc.scrollTop = board.getBoundingClientRect().top - scRect.top + sc.scrollTop + 90;
    await sleep(240);
    const collapse = document.querySelector('[data-sb-pin] [data-sb-pin-collapse]');
    if (collapse) collapse.click();
    await sleep(260);
    const mini = document.querySelector('[data-sb-pin-mini]');
    return { pinned: false, mini: Boolean(mini), label: mini ? (mini.querySelector('button') || {}).getAttribute?.('aria-label') : null };
  })()`)
  const shotRes = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.max(1000, Math.ceil((await pageContentSize(cdp)).width)), height: Math.max(400, Math.ceil((await pageContentSize(cdp)).height)), scale: 1 },
  })
  const png = Buffer.from(shotRes.data, 'base64')
  fs.writeFileSync(outPath, png)
  return { path: outPath, bytes: png.length, info }
}

async function captureSidebarShowcase(cdp, { card, width, outPath }) {
  const rendered = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(card) + ', ' + JSON.stringify({ width, height: 760 }) + ')')
  if (!rendered || !rendered.ok) throw new Error('sidebar showcase render failed: ' + JSON.stringify(rendered))
  const info = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const cell = document.querySelector('[data-sb-card] [data-cell="r5c1"]');
    if (cell) cell.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(120);
    const cand = document.querySelector('[data-sb-option="candidate:4"]');
    if (cand) cand.click();
    await sleep(340);
    const toolbar = document.querySelector('[data-sb-toolbar]');
    const selected = document.querySelector('[data-sb-selected]');
    return {
      toolbar: Boolean(toolbar),
      selected: selected ? selected.textContent : null,
      tag: (document.querySelector('[data-sb-tag-value]') || {}).textContent || null,
      summary: (document.querySelector('[data-sb-state]') || {}).textContent || null,
      posts: window.__sidebarState.posts.length,
    };
  })()`)
  const shotRes = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.max(1000, Math.ceil((await pageContentSize(cdp)).width)), height: Math.max(400, Math.ceil((await pageContentSize(cdp)).height)), scale: 1 },
  })
  const png = Buffer.from(shotRes.data, 'base64')
  fs.writeFileSync(outPath, png)
  return { path: outPath, bytes: png.length, info }
}

/* -------------------------------------------------------------- dark theme */

function relLum(hex) {
  let h = String(hex || '').replace('#', '')
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  if (!/^[0-9a-f]{6}$/i.test(h)) return NaN
  const lin = [0, 2, 4].map((i) => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}
function contrastRatio(a, b) {
  const la = relLum(a)
  const lb = relLum(b)
  if (!Number.isFinite(la) || !Number.isFinite(lb)) return 0
  const hi = Math.max(la, lb)
  const lo = Math.min(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * Dark-theme check: with body[data-ds-dark-theme] the board, text, clues,
 * borders and chrome switch to the dark palette, retain good contrast, and the
 * card surfaces use the dark DSH tokens. Also writes dark-mode-760.png.
 */
async function runDarkCheck(cdp, { spec, outPath }) {
  const rendered = await evalAsync(cdp, `(async () => {
    document.body.setAttribute('data-ds-dark-theme', '');
    document.documentElement.style.colorScheme = 'dark';
    try { window.scrollTo(0, 0) } catch {}
    const r = await window.__renderCard(${JSON.stringify(spec.text)}, 760);
    await new Promise((resolve) => setTimeout(resolve, 180));
    return r;
  })()`)
  if (!rendered || !rendered.ok) return { errors: ['dark render failed: ' + JSON.stringify(rendered)], notes: [] }
  const actual = await evalAsync(cdp, `(async () => {
    const cs = (el) => { if (!el) return null; const s = getComputedStyle(el); return { bg: s.backgroundColor, color: s.color } }
    const figure = document.querySelector('.chat figure')
    const svg = figure ? figure.querySelector('[data-sb-svg]') : null
    if (!svg || !figure) return { error: 'missing svg/figure' }
    // Focus/click a cell so the toolbar (options) mounts and can be inspected too.
    const pick = svg.querySelector('[data-cell="r5c1"]') || svg.querySelector('[data-cell]')
    if (pick && !figure.querySelector('[data-sb-option]')) {
      pick.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
      await new Promise((resolve) => setTimeout(resolve, 160))
    }
    const cellFills = {}
    Array.from(svg.querySelectorAll('[data-cell]')).forEach((el) => { cellFills[el.getAttribute('data-cell')] = el.getAttribute('fill') })
    const values = Array.from(svg.querySelectorAll('text[data-sb-value]')).map((el) => ({ cell: el.getAttribute('data-sb-value'), fill: el.getAttribute('fill'), stroke: el.getAttribute('stroke'), isNew: el.hasAttribute('data-sb-new') }))
    const cands = Array.from(svg.querySelectorAll('text[data-sb-candidate]')).map((el) => el.getAttribute('fill'))
    const lines = Array.from(svg.querySelectorAll('line'))
    const gridStrokes = [...new Set(lines.filter((el) => !el.hasAttribute('data-sb-border')).map((el) => el.getAttribute('stroke')))]
    const borderStrokes = [...new Set(lines.filter((el) => el.hasAttribute('data-sb-border')).map((el) => el.getAttribute('stroke')))]
    const texts = Array.from(svg.querySelectorAll('text'))
    const clueFills = [...new Set(texts.filter((el) => !el.hasAttribute('data-sb-value') && !el.hasAttribute('data-sb-candidate')).map((el) => el.getAttribute('fill')))]
    const outlineStrokes = [...new Set(Array.from(svg.querySelectorAll('rect')).filter((el) => el.getAttribute('fill') === 'none' && Math.abs(Number(el.getAttribute('width')) - 558) < 0.01).map((el) => el.getAttribute('stroke')))]
    return {
      cellFills, values, cands, gridStrokes, borderStrokes, clueFills, outlineStrokes,
      board: cs(figure.querySelector('[data-sb-board]')), figure: cs(figure), option: cs(figure.querySelector('[data-sb-option]')), tagBtn: cs(figure.querySelector('[data-sb-tag-action]')),
      darkAttr: document.body.hasAttribute('data-ds-dark-theme'),
    }
  })()`)
  await evalAsync(cdp, `(async () => { try { window.scrollTo(0, 0) } catch {} ; return true })()`)
  let screenshot = null
  try {
    const shotRes = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1000, height: Math.max(600, Math.ceil((await pageContentSize(cdp)).height)), scale: 1 } })
    const png = Buffer.from(shotRes.data, 'base64')
    fs.writeFileSync(outPath, png)
    screenshot = { path: outPath, bytes: png.length }
  } catch { /* best effort */ }
  await evalAsync(cdp, `document.body.removeAttribute('data-ds-dark-theme'); document.documentElement.style.colorScheme = ''; true`).catch(() => {})

  const errors = []
  const notes = []
  if (actual.error) return { errors: [actual.error], notes: [], screenshot }
  const expected = expectedFromRaw(spec.raw)
  if (actual.darkAttr !== true) errors.push('dark toggle: body[data-ds-dark-theme] was not active during render')
  // 1) 81 cell fills follow the dark palette
  let fillChecked = 0
  let minDigitContrast = 99
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const key = 'r' + String(r + 1) + 'c' + String(c + 1)
    const light = expected.fills[r * 9 + c]
    let want = DARK_THEME.blank
    if (light !== null) {
      want = darkFillFor(light)
      if (!want) continue
    }
    const got = actual.cellFills[key]
    if (String(got).toLowerCase() !== String(want).toLowerCase()) errors.push('dark fill ' + key + ': expected ' + want + ', got ' + got)
    else fillChecked += 1
    const ratio = contrastRatio(DARK_THEME.digit, want)
    if (ratio < minDigitContrast) minDigitContrast = ratio
    if (want !== DARK_THEME.blank && ratio < 4.5) errors.push('dark contrast: digit vs fill ' + want + ' is only ' + ratio.toFixed(2) + ':1')
  }
  if (fillChecked !== 81) errors.push('dark fills: expected all 81 cells mapped, got ' + String(fillChecked))
  // 2) digits / candidates / clues / grid / outline / borders
  for (const v of actual.values || []) {
    if (v.isNew) {
      if (String(v.fill).toLowerCase() !== DARK_THEME.accent || String(v.stroke).toLowerCase() !== DARK_THEME.newStroke) errors.push('dark new digit ' + v.cell + ': expected ' + DARK_THEME.accent + ' / stroke ' + DARK_THEME.newStroke + ', got ' + v.fill + ' / ' + v.stroke)
    } else if (String(v.fill).toLowerCase() !== DARK_THEME.digit) errors.push('dark digit ' + v.cell + ': expected ' + DARK_THEME.digit + ', got ' + v.fill)
  }
  if ((actual.cands || []).some((f) => String(f).toLowerCase() !== DARK_THEME.candidate)) errors.push('dark candidates: expected fill ' + DARK_THEME.candidate + ', got ' + JSON.stringify([...new Set(actual.cands)]))
  const clueSet = new Set((actual.clueFills || []).map((f) => String(f).toLowerCase()))
  if (clueSet.has(DARK_THEME.clue) !== true || clueSet.has(DARK_THEME.clueHot) !== true || [...clueSet].some((f) => f !== DARK_THEME.clue && f !== DARK_THEME.clueHot && f !== DARK_THEME.secondClue)) errors.push('dark clues: expected cold ' + DARK_THEME.clue + ' / hot ' + DARK_THEME.clueHot + ', got ' + JSON.stringify([...clueSet]))
  if (JSON.stringify(actual.gridStrokes) !== JSON.stringify([DARK_THEME.grid])) errors.push('dark grid: expected ' + DARK_THEME.grid + ', got ' + JSON.stringify(actual.gridStrokes))
  if ((actual.borderStrokes || []).some((s) => String(s).toLowerCase() !== DARK_THEME.border)) errors.push('dark borders: expected ' + DARK_THEME.border + ', got ' + JSON.stringify(actual.borderStrokes))
  if (!(actual.outlineStrokes || []).some((s) => String(s).toLowerCase() === DARK_THEME.outline)) errors.push('dark outline: expected ' + DARK_THEME.outline + ', got ' + JSON.stringify(actual.outlineStrokes))
  // 3) surfaces follow the dark DSH token fixture
  if (!actual.board || actual.board.bg !== 'rgb(15, 21, 29)') errors.push('dark board background: expected rgb(15, 21, 29), got ' + JSON.stringify(actual.board && actual.board.bg))
  if (!actual.figure || actual.figure.bg !== 'rgb(25, 33, 44)') errors.push('dark card background: expected rgb(25, 33, 44), got ' + JSON.stringify(actual.figure && actual.figure.bg))
  if (!actual.option || actual.option.bg !== 'rgb(32, 42, 55)') errors.push('dark toolbar option background: expected rgb(32, 42, 55), got ' + JSON.stringify(actual.option && actual.option.bg))
  if (!actual.tagBtn || actual.tagBtn.bg !== 'rgb(32, 42, 55)') errors.push('dark tag button background: expected rgb(32, 42, 55), got ' + JSON.stringify(actual.tagBtn && actual.tagBtn.bg))
  // 4) contrast summary
  const clueRatio = contrastRatio(DARK_THEME.clue, '#0f151d')
  const candRatio = contrastRatio(DARK_THEME.candidate, DARK_THEME.blank)
  if (clueRatio < 4.5) errors.push('dark contrast: clue text vs board is only ' + clueRatio.toFixed(2) + ':1')
  if (candRatio < 7) errors.push('dark contrast: candidate text vs blank is only ' + candRatio.toFixed(2) + ':1')
  notes.push('81/81 fills dark palette; min digit/fill contrast ' + minDigitContrast.toFixed(2) + ':1; candidates ' + candRatio.toFixed(2) + ':1; clues ' + clueRatio.toFixed(2) + ':1; card/toolbar surfaces dark')
  return { errors, notes, info: { fills: fillChecked, minDigitContrast: Number(minDigitContrast.toFixed(2)), grid: actual.gridStrokes, borders: actual.borderStrokes }, screenshot }
}

/* ------------------------------------------------------------------- main */


/* ------------------------------------------------------- classic (Mefr) mode */

function classicAssert(errors, condition, message) {
  if (!condition) errors.push(message)
}

async function classicShot(cdp, outPath) {
  const metrics = await cdp.send('Page.getLayoutMetrics')
  const size = metrics.cssContentSize || metrics.contentSize || { width: 1000, height: 900 }
  const shotRes = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.max(1000, Math.ceil(size.width)), height: Math.max(700, Math.ceil(Math.min(1100, size.height))), scale: 1 },
  })
  const png = Buffer.from(shotRes.data, 'base64')
  fs.writeFileSync(outPath, png)
  return { path: outPath, ...parsePng(png) }
}

async function runClassicChecks({ cdp, outDir }) {
  const seedText = fs.readFileSync(path.join(PLUGIN_ROOT, 'seed', 'Mefr.json'), 'utf8')
  const seedRaw = JSON.parse(seedText)
  const checks = []
  const shots = []
  const add = (id, ok, detail, errors) => checks.push({ id, ok: Boolean(ok), detail: detail || '', errors: errors || [] })
  const errMark = cdp.errorEvents.length
  const sleep2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  const clickCell = async (cell, rootSel) => {
    await evalAsync(cdp, `(() => {
      const root = document.querySelector(${JSON.stringify(rootSel || 'figure')}) || document;
      const el = root.querySelector('[data-cell="' + ${JSON.stringify(cell)} + '"]');
      if (!el) return false;
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return true;
    })()`)
    await sleep2(120)
  }
  const pressKey = async (key) => {
    const code = /^[0-9]$/.test(key) ? 'Digit' + key : (key === 'Backspace' ? 'Backspace' : key.length === 1 && /[a-z]/i.test(key) ? 'Key' + key.toUpperCase() : key)
    await evalAsync(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, code: ${JSON.stringify(code)}, bubbles: true, cancelable: true }))`)
    await sleep2(90)
  }
  const clickSel = async (sel, rootSel) => {
    const ok = await evalAsync(cdp, `(() => {
      const root = document.querySelector(${JSON.stringify(rootSel || 'figure')}) || document;
      const el = root.querySelector(${JSON.stringify(sel)});
      if (!el || el.disabled) return false;
      if (typeof el.click === 'function') el.click();
      else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      return true;
    })()`)
    await sleep2(130)
    return ok
  }
  const readState = async (rootSel) => evalAsync(cdp, `(() => {
    const root = document.querySelector(${JSON.stringify(rootSel || 'figure')}) || document;
    const fig = root.tagName === 'FIGURE' ? root : root.querySelector('figure');
    if (!fig) return null;
    const svg = fig.querySelector('svg[data-sb-svg]');
    const q = (sel) => [...fig.querySelectorAll(sel)];
    const attr = (n, name) => n.getAttribute(name);
    const activeTab = q('[data-sb-tool][aria-pressed="true"]').map((n) => attr(n, 'data-sb-tool'));
    return {
      tag: fig.querySelector('[data-sb-tag-value]') ? fig.querySelector('[data-sb-tag-value]').textContent : null,
      idText: fig.querySelector('[data-sb-id]') ? fig.querySelector('[data-sb-id]').textContent : null,
      text: fig.textContent,
      givens: q('[data-sb-given]').map((n) => [attr(n, 'data-sb-value'), n.textContent]),
      values: q('[data-sb-value]').map((n) => [attr(n, 'data-sb-value'), n.textContent, n.hasAttribute('data-sb-given'), n.hasAttribute('data-sb-new'), n.hasAttribute('data-sb-user')]),
      candidates: q('[data-sb-candidate]').map((n) => [attr(n, 'data-sb-candidate'), n.textContent]),
      boxes: q('[data-sb-box]').map((n) => ({ k: attr(n, 'data-sb-box'), x1: +attr(n, 'x1'), y1: +attr(n, 'y1'), x2: +attr(n, 'x2'), y2: +attr(n, 'y2'), sw: +attr(n, 'stroke-width'), stroke: attr(n, 'stroke') })),
      clueNodes: [...(svg ? svg.querySelectorAll('text') : [])].filter((n) => !n.hasAttribute('data-sb-value') && !n.hasAttribute('data-sb-candidate')).length,
      viewBox: svg ? attr(svg, 'viewBox') : null,
      tabs: q('[data-sb-tool]').map((n) => attr(n, 'data-sb-tool')),
      activeTab,
      options: q('[data-sb-option]').map((n) => ({ k: attr(n, 'data-sb-option'), disabled: n.disabled })),
      selected: fig.querySelector('[data-sb-selected]') ? fig.querySelector('[data-sb-selected]').textContent : null,
      toolbarCount: q('[data-sb-toolbar]').length,
      toolbarRows: {
        options: q('[data-sb-options]').length,
        tabs: q('[data-sb-tabs]').length,
        info: q('[data-sb-toolbar-info]').length,
        note: q('[data-sb-toolbar-note]').length,
      },
      noteText: fig.querySelector('[data-sb-toolbar-note]') ? fig.querySelector('[data-sb-toolbar-note]').textContent : null,
      metaText: fig.querySelector('[data-sb-meta]') ? fig.querySelector('[data-sb-meta]').textContent : '',
      hasTagValueNode: Boolean(fig.querySelector('[data-sb-tag-value]')),
      errors: Array.isArray(window.__errors) ? window.__errors.slice() : [],
    };
  })()`)

  // ---- 1) chat card: givens + boxes + classic toolbar + locking + record ----
  const renderRes = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(seedText) + ', 760)')
  await sleep2(180)
  const base = await readState('figure')
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-card-760.png')))
  {
    const errs = []
    classicAssert(errs, renderRes && renderRes.hasFigure, 'card rendered')
    classicAssert(errs, base, 'card state readable')
    if (base) {
      classicAssert(errs, base.givens.length === 23, '23 givens rendered, got ' + String(base.givens.length))
      classicAssert(errs, base.values.length === 23, '23 values (all givens initially), got ' + String(base.values.length))
      classicAssert(errs, base.values.every((v) => v[2] === true), 'every initial value is a given')
      classicAssert(errs, base.candidates.length === 0, 'no candidates initially')
      classicAssert(errs, base.boxes.length === 4, '4 heavy 3×3 box dividers, got ' + String(base.boxes.length))
      const byKey = Object.fromEntries(base.boxes.map((b) => [b.k, b]))
      const expectBox = { v3: [196, 10, 196, 568], v6: [382, 10, 382, 568], h3: [10, 196, 568, 196], h6: [10, 382, 568, 382] }
      for (const [key, [x1, y1, x2, y2]] of Object.entries(expectBox)) {
        const b = byKey[key]
        classicAssert(errs, b && Math.abs(b.x1 - x1) < 0.01 && Math.abs(b.y1 - y1) < 0.01 && Math.abs(b.x2 - x2) < 0.01 && Math.abs(b.y2 - y2) < 0.01, key + ' geometry expected ' + JSON.stringify([x1, y1, x2, y2]) + ', got ' + JSON.stringify(b))
        classicAssert(errs, b && Math.abs(b.sw - 2.2) < 0.01 && String(b.stroke).toLowerCase() === '#7f93a8', key + ' heavy style stroke/width, got ' + JSON.stringify(b))
      }
      classicAssert(errs, base.clueNodes === 0, 'no outer clue glyphs, got ' + String(base.clueNodes))
      classicAssert(errs, base.viewBox === '0 0 578 578', 'compact no-clue viewBox, got ' + JSON.stringify(base.viewBox))
      classicAssert(errs, base.idText === '编号 Mefr', 'meta id 编号 Mefr, got ' + JSON.stringify(base.idText))
      classicAssert(errs, /^@Mefr#[0-9a-f]{8}$/.test(base.tag || ''), 'tag @Mefr#…, got ' + JSON.stringify(base.tag))
      classicAssert(errs, base.tabs.length === 0 && base.toolbarCount === 0, 'toolbar hidden at rest')
    }
    add('classic card: 23 givens + 4 box dividers + no outer clues', errs.length === 0, 'viewBox 578×578; 23 given digits; 4 box lines; no clue glyphs', errs)
  }
  const baseTag = base ? base.tag : null

  // click a given: toolbar opens, only 填数/候选, locked
  await clickCell('r1c1', 'figure')
  let st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.toolbarCount === 1, 'toolbar appears after cell click')
    if (st) {
      classicAssert(errs, JSON.stringify(st.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two']), 'classic tabs 填数/候选/着色/高亮/链/候选色/双色, got ' + JSON.stringify(st.tabs))
      classicAssert(errs, st.activeTab.join(',') === 'candidate', 'default tool is candidate')
      classicAssert(errs, st.options.length === 10, '10 candidate options shown (1–9 + clear), got ' + String(st.options.length))
      classicAssert(errs, /r1c1 · 给定 5/.test(st.selected || ''), 'selected text shows 给定 5, got ' + JSON.stringify(st.selected))
      classicAssert(errs, st.options.every((o) => o.disabled), 'all options disabled for a given-only selection, got ' + JSON.stringify(st.options.filter((o) => !o.disabled)))
      classicAssert(errs, st.givens.length === 23, 'givens intact')
    }
    add('classic given: toolbar opens, 填数/候选/着色/高亮, 给定 5, options locked', errs.length === 0, '7 tabs; 10 options; selected r1c1 · 给定 5', errs)
  }
  // click candidate on given (button disabled) + keyboard digits must not change given
  await clickSel('[data-sb-option="candidate:3"]', 'figure')
  await pressKey('3')
  await pressKey('Backspace')
  let stLocked = await readState('figure')
  {
    const errs = []
    classicAssert(errs, stLocked && stLocked.tag === baseTag, 'given cell unchanged after option/key attempts, tag ' + JSON.stringify(stLocked && stLocked.tag))
    classicAssert(errs, stLocked && stLocked.givens.find((g) => g[0] === 'r1c1' && g[1] === '5'), 'r1c1 still 5')
    classicAssert(errs, stLocked && stLocked.candidates.length === 0, 'no candidate written onto given')
    add('classic given lock: clicking/keys cannot alter or clear a given', errs.length === 0, 'tag unchanged; r1c1=5; no candidate on given', errs)
  }

  // auto-highlight: selecting an already-filled digit (given 5 at r1c1) highlights
  // every 5 with no tool switch; selecting an EMPTY cell now KEEPS the highlight
  // (sticky: only another highlight / fill / filled-cell click / 清除/0 changes it).
  const autoHlGiven = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    return {
      values: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(),
      candidates: [...svg.querySelectorAll('[data-sb-highlight="candidate"]')].map((el) => el.getAttribute('data-sb-highlight-cell')),
      rings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
      digits: [...new Set([...svg.querySelectorAll('[data-sb-highlight-digit]')].map((el) => el.getAttribute('data-sb-highlight-digit')))],
      pressed: (tb ? tb.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]') : null)?.getAttribute('data-sb-option') || null,
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
    };
  })()`)
  // Shared highlight state: selecting a filled cell presses the matching 高亮 button
  // (same state as clicking it); selecting an empty cell keeps it (sticky).
  await pressKey('h'); await sleep2(160)
  const autoHlShared = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    const pressedEl = tb ? tb.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]') : null;
    return {
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      pressed: pressedEl ? pressedEl.getAttribute('data-sb-option') : null,
      clearDisabled: (tb && tb.querySelector('[data-sb-option="highlight:clear"]')) ? tb.querySelector('[data-sb-option="highlight:clear"]').disabled : null,
      note: (tb && tb.querySelector('[data-sb-toolbar-note]')) ? tb.querySelector('[data-sb-toolbar-note]').textContent : '',
      values: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(),
      rings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
      digits: [...new Set([...svg.querySelectorAll('[data-sb-highlight-digit]')].map((el) => el.getAttribute('data-sb-highlight-digit')))],
    };
  })()`)
  await pressKey('w'); await sleep2(120)
  await clickCell('r1c2', 'figure'); await sleep2(160)
  const autoHlCleared = await evalAsync(cdp, `(() => { const svg = document.querySelector('figure svg[data-sb-svg]'); return { highlights: svg.querySelectorAll('[data-sb-highlight]').length, rings: svg.querySelectorAll('[data-sb-highlight-ring]').length, selected: (document.querySelector('figure [data-sb-selected]') || {}).textContent || '' } })()`)
  await pressKey('h'); await sleep2(140)
  const autoHlClearedShared = await evalAsync(cdp, `(() => {
    const tb = document.querySelector('figure [data-sb-toolbar]');
    return {
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      pressed: (tb ? tb.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]') : null)?.getAttribute('data-sb-option') || null,
      clearDisabled: (tb && tb.querySelector('[data-sb-option="highlight:clear"]')) ? tb.querySelector('[data-sb-option="highlight:clear"]').disabled : null,
    };
  })()`)
  await pressKey('w'); await sleep2(120)
  {
    const errs = []
    classicAssert(errs, autoHlGiven.activeTab === 'candidate' && autoHlGiven.pressed === null, 'auto-highlight does not switch tools, got ' + JSON.stringify(autoHlGiven))
    classicAssert(errs, JSON.stringify(autoHlGiven.values) === JSON.stringify(['r1c1', 'r3c8', 'r9c6']), 'selecting given r1c1=5 auto-highlights all 3 placed 5s, got ' + JSON.stringify(autoHlGiven.values))
    classicAssert(errs, autoHlGiven.rings === 3 && JSON.stringify(autoHlGiven.digits) === JSON.stringify(['5']), '3 value rings, all highlight nodes digit 5, got ' + JSON.stringify(autoHlGiven))
    classicAssert(errs, autoHlShared.activeTab === 'highlight' && autoHlShared.pressed === 'highlight:5' && autoHlShared.clearDisabled === false, 'after selecting filled r1c1=5, switching to 高亮 must show 5 pressed (shared state = clicking 高亮 5), got ' + JSON.stringify(autoHlShared))
    classicAssert(errs, /高亮数字 5/.test(autoHlShared.note || '') && JSON.stringify(autoHlShared.values) === JSON.stringify(['r1c1', 'r3c8', 'r9c6']) && autoHlShared.rings === 3 && JSON.stringify(autoHlShared.digits) === JSON.stringify(['5']), '高亮 toolbar note/values/rings must reflect the shared state 5, got ' + JSON.stringify(autoHlShared))
    classicAssert(errs, /r1c2/.test(autoHlCleared.selected) && autoHlCleared.highlights === 3 && autoHlCleared.rings === 3, 'selecting empty r1c2 keeps 高亮 5 (sticky: empty selection never clears it), got ' + JSON.stringify(autoHlCleared))
    classicAssert(errs, autoHlClearedShared.activeTab === 'highlight' && autoHlClearedShared.pressed === 'highlight:5' && autoHlClearedShared.clearDisabled === false, 'selecting empty r1c2 must keep the shared state 5 pressed (and 清除 enabled), got ' + JSON.stringify(autoHlClearedShared))
    add('classic 自动高亮共用状态: selecting filled r1c1=5 lights 3 fives in 候选 mode and presses 高亮 5 in the 高亮 tab; selecting empty r1c2 keeps it (sticky; 清除/0 clears)', errs.length === 0, 'values r1c1/r3c8/r9c6; rings 3; pressed highlight:5 after H + empty click; 清除 enabled while active', errs)
  }

  // click empty r1c2 → candidates, then q → fill 4
  await clickCell('r1c2', 'figure')
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && /r1c2 · 空/.test(st.selected || ''), 'empty selected text, got ' + JSON.stringify(st && st.selected))
    classicAssert(errs, st && st.options.some((o) => o.k === 'candidate:2' && !o.disabled), 'candidate option enabled on empty cell')
    add('classic empty cell: candidate options enabled', errs.length === 0, 'selected r1c2 · 空', errs)
  }
  await clickSel('[data-sb-option="candidate:2"]', 'figure')
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.candidates.some((c) => c[0] === 'r1c2:2'), 'candidate r1c2:2 rendered')
    classicAssert(errs, st && /r1c2 · 候选 2/.test(st.selected || ''), 'selected text shows 候选 2, got ' + JSON.stringify(st && st.selected))
    classicAssert(errs, st && st.tag !== baseTag, 'tag changed after candidate')
    classicAssert(errs, st && st.givens.length === 23, 'givens untouched')
    add('classic candidate: click candidate 2 on r1c2 writes only a candidate', errs.length === 0, 'r1c2:2; tag changes; 23 givens intact', errs)
  }
  const tagAfterCand = st ? st.tag : null
  await pressKey('q')
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.activeTab.join(',') === 'digit', 'Q switches to 填数, got ' + JSON.stringify(st && st.activeTab))
    classicAssert(errs, st && st.tabs.length === 7, 'still 7 tabs')
    add('classic keyboard: Q switches candidate → 填数', errs.length === 0, 'active digit; 7 tabs', errs)
  }
  await clickSel('[data-sb-option="digit:4"]', 'figure')
  await sleep2(120)
  st = await readState('figure')
  const autoHlUser = await evalAsync(cdp, `(() => { const svg = document.querySelector('figure svg[data-sb-svg]'); return { values: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(), candidates: [...svg.querySelectorAll('[data-sb-highlight="candidate"]')].map((el) => el.getAttribute('data-sb-highlight-cell')), rings: svg.querySelectorAll('[data-sb-highlight-ring]').length, digits: [...new Set([...svg.querySelectorAll('[data-sb-highlight-digit]')].map((el) => el.getAttribute('data-sb-highlight-digit')))] } })()`)
  {
    const errs = []
    const val = st && st.values.find((v) => v[0] === 'r1c2')
    classicAssert(errs, val && val[1] === '4', 'r1c2 value 4 rendered, got ' + JSON.stringify(val))
    classicAssert(errs, val && val[2] === false && val[3] === false && val[4] === true, 'user fill renders as the distinct user-entry style (not given/new)')
    classicAssert(errs, st && !st.candidates.some((c) => c[0].startsWith('r1c2:')), 'candidate on r1c2 cleared by fill')
    classicAssert(errs, st && /r1c2 · = 4/.test(st.selected || ''), 'selected text shows = 4, got ' + JSON.stringify(st && st.selected))
    classicAssert(errs, st && st.tag !== tagAfterCand, 'tag changed after fill')
    classicAssert(errs, st && st.givens.length === 23 && st.values.length === 24, '23 givens + 1 user fill')
    classicAssert(errs, JSON.stringify(autoHlUser.values) === JSON.stringify(['r1c2', 'r3c5', 'r4c9', 'r7c3']) && autoHlUser.rings === 4 && JSON.stringify(autoHlUser.digits) === JSON.stringify(['4']), 'selecting the just-filled r1c2=4 auto-highlights all four 4s, got ' + JSON.stringify(autoHlUser))
    add('classic fill: digit 4 into r1c2 updates value/tag, keeps givens; auto-highlights 4s', errs.length === 0, 'values 24 (23 given + r1c2=4); candidates cleared; auto highlight values 4/rings 4', errs)
  }
  const tagAfterFill = st ? st.tag : null
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-edit-760.png')))
  // E opens classic 着色; R stays ignored (no border tab in classic)
  await pressKey('e')
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.activeTab.join(',') === 'color', 'E switches to 着色 in classic, active ' + JSON.stringify(st && st.activeTab))
    classicAssert(errs, st && st.tabs.length === 7, 'still 7 tabs')
    classicAssert(errs, st && st.options.length === 10, '着色 shows 9 swatches + 无色, got ' + String(st && st.options.length))
    add('classic keyboard: E switches to 着色 (9 swatches + 无色)', errs.length === 0, 'active color; 7 tabs; 10 options', errs)
  }
  await pressKey('r')
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.activeTab.join(',') === 'color', 'R is ignored in classic (stays on 着色), active ' + JSON.stringify(st && st.activeTab))
    classicAssert(errs, st && st.tabs.length === 7 && !st.tabs.some((t) => t.key === 'border'), '7 tabs, no border tab appears in classic')
    add('classic keyboard: R ignored (no border tab in classic)', errs.length === 0, 'active color; 6 tabs', errs)
  }
  await pressKey('q')
  // select given again after editing → still locked
  await clickCell('r1c1', 'figure')
  await pressKey('8')
  await pressKey('Backspace')
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.givens.find((g) => g[0] === 'r1c1' && g[1] === '5'), 'r1c1 still given 5 after edits')
    classicAssert(errs, st && st.givens.length === 23 && st.values.length === 24, 'given/fill count unchanged')
    classicAssert(errs, st && st.tag === tagAfterFill, 'tag unchanged by locked attempts')
    add('classic given lock after edits: still read-only', errs.length === 0, 'tag unchanged; 23 givens + 1 fill', errs)
  }
  // record from card
  const tagRes = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure');
    window.__insertedTags.length = 0; window.__snapshots.length = 0;
    const btn = fig.querySelector('[data-sb-tag-action="record"]'); if (!btn) return { error: 'no record button' };
    btn.click();
    return new Promise((resolve) => setTimeout(() => {
      const fb = fig.querySelector('[data-sb-tag-feedback]');
      resolve({ inserted: window.__insertedTags.map((x) => ({ ...x })), snapshots: window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))), feedback: fb ? fb.textContent : null, tag: fig.querySelector('[data-sb-tag-value]') ? fig.querySelector('[data-sb-tag-value]').textContent : null });
    }, 220));
  })()`)
  {
    const errs = []
    const rec = tagRes && tagRes.snapshots && tagRes.snapshots[0]
    const snap = rec && rec.snapshot
    const ins = tagRes && tagRes.inserted && tagRes.inserted[0]
    classicAssert(errs, ins && ins.via === 'reference' && ins.ref === '@Mefr#' + String(tagAfterFill || '').split('#')[1] + ':record', 'inserted @Mefr#<id>:record reference, got ' + JSON.stringify(ins))
    classicAssert(errs, rec && rec.purpose === 'record' && rec.stateId === String(tagAfterFill || '').split('#')[1], 'record snapshot purpose/stateId matches tag')
    classicAssert(errs, snap && snap.variant === 'classic' && Object.keys(snap.givens || {}).length === 23, 'snapshot carries variant classic + 23 givens')
    classicAssert(errs, snap && snap.values.r1c2 === 4 && snap.values.r1c1 === 5, 'snapshot values include fill and givens')
    classicAssert(errs, snap && Array.isArray(snap.newCells) && snap.newCells.length === 0, 'newCells excludes givens/plain fills, got ' + JSON.stringify(snap && snap.newCells))
    classicAssert(errs, snap && snap.clues === null, 'snapshot clues null')
    classicAssert(errs, snap && Object.keys(snap.candidates || {}).length === 0, 'no candidates remain in snapshot')
    classicAssert(errs, /已插入/.test(tagRes && tagRes.feedback || ''), 'feedback confirms insertion, got ' + JSON.stringify(tagRes && tagRes.feedback))
    add('classic record: saves snapshot (variant/givens/values) + inserts @Mefr#…:record', errs.length === 0, '23 givens + fill; newCells []; feedback 已插入', errs)
  }
  // 着色 (free colour annotation) + 高亮 (digit highlight) in classic
  await clickCell('r1c2', 'figure')
  await pressKey('e')
  await clickSel('[data-sb-option="color:g"]', 'figure')
  await sleep2(180)
  const colourInfo = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const el = fig.querySelector('[data-cell="r1c2"]');
    const tb = fig.querySelector('[data-sb-toolbar]');
    return {
      fill: el ? el.getAttribute('fill') : null,
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      swatches: tb ? tb.querySelectorAll('[data-sb-option^="color:"]').length : 0,
      selected: (fig.querySelector('[data-sb-selected]') || {}).textContent || '',
    };
  })()`)
  {
    const errs = []
    classicAssert(errs, colourInfo.activeTab === 'color' && colourInfo.swatches === 10, '着色 tool: 9 swatches + 无色, got ' + JSON.stringify(colourInfo))
    classicAssert(errs, colourInfo.fill === '#89d4ac', 'colouring r1c2 green paints the cell (#89d4ac), got ' + JSON.stringify(colourInfo.fill))
    classicAssert(errs, /r1c2 · = 4/.test(colourInfo.selected || ''), 'selection info remains r1c2 · = 4 after colouring, got ' + JSON.stringify(colourInfo.selected))
    add('classic 着色: green swatch paints r1c2, 9 swatches + 无色, fill stays user-blue', errs.length === 0, 'r1c2 fill #89d4ac; tab color; 10 options', errs)
  }
  // 着色 is a free annotation: givens can be painted too (locked only for digits/candidates)
  await clickCell('r1c1', 'figure')
  await clickSel('[data-sb-option="color:g"]', 'figure')
  await sleep2(160)
  const givenPainted = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); return { fill: fig.querySelector('[data-cell="r1c1"]').getAttribute('fill'), given: fig.querySelector('[data-sb-value="r1c1"]')?.getAttribute('data-sb-given') !== undefined, selected: (fig.querySelector('[data-sb-selected]') || {}).textContent || '', value: fig.querySelector('[data-sb-value="r1c1"]')?.textContent || null } })()`)
  {
    const errs = []
    classicAssert(errs, givenPainted.fill === '#89d4ac' && givenPainted.given && givenPainted.value === '5', '着色 paints a given cell r1c1 without changing its digit, got ' + JSON.stringify(givenPainted))
    classicAssert(errs, /r1c1 · 给定 5/.test(givenPainted.selected || ''), 'given selection info stays r1c1 · 给定 5 after colouring, got ' + JSON.stringify(givenPainted.selected))
    add('classic 着色: given r1c1 can be painted green (free annotation, digit stays 5)', errs.length === 0, 'r1c1 fill #89d4ac; given; value 5', errs)
  }
  // candidate 4 on r2c1, then 高亮 4: 4 placed values + 1 candidate cell
  await pressKey('w')
  await clickCell('r2c1', 'figure')
  await clickSel('[data-sb-option="candidate:4"]', 'figure')
  await pressKey('h')
  await pressKey('4')
  await sleep2(180)
  const hlInfo = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    const attr = (el, a) => el.getAttribute(a);
    const candEl = svg.querySelector('text[data-sb-candidate="r2c1:4"]');
    return {
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      pressed: (tb ? tb.querySelector('[data-sb-option="highlight:4"]') : null)?.getAttribute('aria-pressed') || null,
      options: tb ? tb.querySelectorAll('[data-sb-option]').length : 0,
      values: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((el) => attr(el, 'data-sb-highlight-cell')).sort(),
      candidates: [...svg.querySelectorAll('[data-sb-highlight="candidate"]')].map((el) => attr(el, 'data-sb-highlight-cell')).sort(),
      rings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
      digits: [...new Set([...svg.querySelectorAll('[data-sb-highlight-digit]')].map((el) => attr(el, 'data-sb-highlight-digit')))],
      candFill: candEl ? candEl.getAttribute('fill') : null,
      note: (tb ? tb.querySelector('[data-sb-toolbar-note]') : null) ? tb.querySelector('[data-sb-toolbar-note]').textContent : null,
    };
  })()`)
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-colour-highlight-760.png')))
  {
    const errs = []
    classicAssert(errs, hlInfo.activeTab === 'highlight' && hlInfo.pressed === 'true' && hlInfo.options === 11, 'H + 4 switches to 高亮 4 with 11 options (9 digits + XY + 清除; 双值格 boxes live in 候选色 K), got ' + JSON.stringify(hlInfo))
    classicAssert(errs, JSON.stringify(hlInfo.values) === JSON.stringify(['r1c2', 'r3c5', 'r4c9', 'r7c3']), '高亮 4 tints the 4 placed 4s (r1c2 user fill + 3 givens), got ' + JSON.stringify(hlInfo.values))
    classicAssert(errs, JSON.stringify(hlInfo.candidates) === JSON.stringify(['r2c1']), '高亮 4 tints the r2c1 candidate cell, got ' + JSON.stringify(hlInfo.candidates))
    classicAssert(errs, hlInfo.rings === 4 && JSON.stringify(hlInfo.digits) === JSON.stringify(['4']), '4 value rings, all highlight nodes carry digit 4, got rings=' + hlInfo.rings + ' digits=' + JSON.stringify(hlInfo.digits))
    classicAssert(errs, String(hlInfo.candFill || '').toLowerCase() === '#0b4fbd', 'highlighted candidate r2c1:4 uses the accent colour, got ' + JSON.stringify(hlInfo.candFill))
    add('classic 高亮: H + 4 highlights 3 givens + user fill + 1 candidate (accent), 4 rings', errs.length === 0, 'values 4/candidates 1/rings 4; candidate accent; pressed highlight:4; 11 options incl. XY', errs)
  }
  await pressKey('0')
  await sleep2(160)
  const hlCleared = await evalAsync(cdp, `(() => { const svg = document.querySelector('figure svg[data-sb-svg]'); const tb = document.querySelector('figure [data-sb-tool][aria-pressed="true"]'); return { highlights: svg.querySelectorAll('[data-sb-highlight]').length, rings: svg.querySelectorAll('[data-sb-highlight-ring]').length, active: tb ? tb.getAttribute('data-sb-tool') : null } })()`)
  {
    const errs = []
    classicAssert(errs, hlCleared.highlights === 0 && hlCleared.rings === 0, '0 clears the digit highlight (no highlight paths/rings), got ' + JSON.stringify(hlCleared))
    classicAssert(errs, hlCleared.active === 'highlight', 'clearing the highlight stays in 高亮 tool, got ' + JSON.stringify(hlCleared.active))
    add('classic 高亮: 0 clears highlight nodes without leaving the tool', errs.length === 0, '0 highlight paths/rings; active highlight', errs)
  }

  // Shared highlight state in 高亮 mode: clicking a filled cell is exactly clicking that
  // digit's 高亮 button; clicking another filled cell moves the pressed button; clicking
  // an empty cell KEEPS the shared state (sticky highlight). 0 clears it.
  await clickCell('r1c2', 'figure'); await sleep2(180)
  const hlByCell4 = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    return {
      pressed: (tb ? tb.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]') : null)?.getAttribute('data-sb-option') || null,
      values: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(),
      rings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
      digits: [...new Set([...svg.querySelectorAll('[data-sb-highlight-digit]')].map((el) => el.getAttribute('data-sb-highlight-digit')))],
    };
  })()`)
  await clickCell('r1c1', 'figure'); await sleep2(180)
  const hlByCell5 = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    return {
      pressed: (tb ? tb.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]') : null)?.getAttribute('data-sb-option') || null,
      values: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(),
      rings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
      digits: [...new Set([...svg.querySelectorAll('[data-sb-highlight-digit]')].map((el) => el.getAttribute('data-sb-highlight-digit')))],
    };
  })()`)
  await clickCell('r2c1', 'figure'); await sleep2(180)
  const hlByCellEmpty = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    return {
      pressed: (tb ? tb.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]') : null)?.getAttribute('data-sb-option') || null,
      clearDisabled: (tb && tb.querySelector('[data-sb-option="highlight:clear"]')) ? tb.querySelector('[data-sb-option="highlight:clear"]').disabled : null,
      highlights: svg.querySelectorAll('[data-sb-highlight]').length,
      rings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
    };
  })()`)
  {
    const errs = []
    classicAssert(errs, hlByCell4.pressed === 'highlight:4' && JSON.stringify(hlByCell4.values) === JSON.stringify(['r1c2', 'r3c5', 'r4c9', 'r7c3']) && hlByCell4.rings === 4 && JSON.stringify(hlByCell4.digits) === JSON.stringify(['4']), 'clicking filled r1c2=4 in 高亮 mode must equal clicking 高亮 4 (pressed highlight:4, four 4s, rings 4), got ' + JSON.stringify(hlByCell4))
    classicAssert(errs, hlByCell5.pressed === 'highlight:5' && JSON.stringify(hlByCell5.values) === JSON.stringify(['r1c1', 'r3c8', 'r9c6']) && hlByCell5.rings === 3 && JSON.stringify(hlByCell5.digits) === JSON.stringify(['5']), 'clicking filled r1c1=5 must move the shared state to highlight:5 (3 fives, rings 3), got ' + JSON.stringify(hlByCell5))
    classicAssert(errs, hlByCellEmpty.pressed === 'highlight:5' && hlByCellEmpty.clearDisabled === false && hlByCellEmpty.highlights === 3 && hlByCellEmpty.rings === 3, 'clicking empty r2c1 must KEEP the shared highlight 5 (sticky: empty selection never clears), got ' + JSON.stringify(hlByCellEmpty))
    add('classic 高亮共用状态: in 高亮 mode clicking filled r1c2=4/ r1c1=5 equals clicking 高亮 4/5 (pressed follows), clicking empty r2c1 keeps the highlight (sticky; 0/清除 clears)', errs.length === 0, 'pressed 4→5→5 after empty click; values 4/5; 清除 enabled only while active; filled-cell click and 高亮 buttons share one state', errs)
  }
  // clear the sticky highlight (0) before the link / candcolor sections that count glyph attributes.
  await pressKey('0'); await sleep2(140)

  // 链: candidate-glyph endpoints. r1c4 gets {3,6} (bivalue → auto/strong); r2c1/r2c2/r2c4:4
  // (3 in row2/box1 → weak); r3c1/r3c2:7 (2 in row3/box1 → conjugate strong).
  await pressKey('w')
  await clickCell('r2c2', 'figure'); await clickSel('[data-sb-option="candidate:4"]', 'figure')
  await clickCell('r2c4', 'figure'); await clickSel('[data-sb-option="candidate:4"]', 'figure')
  await clickCell('r3c3', 'figure'); await clickSel('[data-sb-option="candidate:4"]', 'figure')
  await clickCell('r3c1', 'figure'); await clickSel('[data-sb-option="candidate:7"]', 'figure')
  await clickCell('r3c2', 'figure'); await clickSel('[data-sb-option="candidate:7"]', 'figure')
  await clickCell('r1c4', 'figure'); await clickSel('[data-sb-option="candidate:3"]', 'figure'); await clickSel('[data-sb-option="candidate:6"]', 'figure')
  await sleep2(180)
  await pressKey('l'); await sleep2(140)
  const linkStart = await evalAsync(cdp, `(() => {
    const tb = document.querySelector('figure [data-sb-toolbar]'); const hits = [...document.querySelectorAll('figure [data-sb-candidate-hit]')];
    const clearEl = tb ? tb.querySelector('[data-sb-option="link:clear"]') : null; const kindEl = tb ? tb.querySelector('[data-sb-option="linkkind:strong"]') : null; const undoEl = tb ? tb.querySelector('[data-sb-option="link:undo"]') : null;
    const cs = (el) => el ? getComputedStyle(el) : null;
    return {
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      options: tb ? [...tb.querySelectorAll('[data-sb-option]')].map((el) => el.getAttribute('data-sb-option')) : [],
      hits: hits.length, r1c4cands: ['3', '6'].filter((d) => hits.some((el) => el.getAttribute('data-sb-candidate-hit') === 'r1c4:' + d)),
      clearFont: cs(clearEl) ? cs(clearEl).fontSize : null, kindFont: cs(kindEl) ? cs(kindEl).fontSize : null,
      clearWeight: cs(clearEl) ? cs(clearEl).fontWeight : null, kindWeight: cs(kindEl) ? cs(kindEl).fontWeight : null,
      undoLabel: undoEl ? undoEl.textContent : null,
    };
  })()`)
  // 1) auto + bivalue: click r1c4:3 then r1c4:6 → strong (different digits, same cell, 2 candidates)
  await clickSel('[data-sb-candidate-hit="r1c4:3"]', 'figure'); await clickSel('[data-sb-candidate-hit="r1c4:6"]', 'figure'); await sleep2(170)
  const autoLinkInfo = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]'); const fb = fig.querySelector('[data-sb-tag-feedback]');
    const ls = [...svg.querySelectorAll('[data-sb-link]')];
    return {
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      options: tb ? tb.querySelectorAll('[data-sb-option]').length : 0,
      pressed: [...(tb ? tb.querySelectorAll('[data-sb-option^="linkkind:"]') : [])].filter((el) => el.getAttribute('aria-pressed') === 'true').map((el) => el.getAttribute('data-sb-option')),
      links: ls.map((el) => ({ kind: el.getAttribute('data-sb-link-kind'), from: el.getAttribute('data-sb-link-from'), to: el.getAttribute('data-sb-link-to'), dash: el.getAttribute('stroke-dasharray'), stroke: el.getAttribute('stroke'), width: el.getAttribute('stroke-width'), shape: el.getAttribute('data-sb-link-shape'), d: el.getAttribute('d') })),
      source: (svg.querySelector('[data-sb-link-source]') || {}).getAttribute ? svg.querySelector('[data-sb-link-source]').getAttribute('data-sb-link-source') : null,
      dots: svg.querySelectorAll('[data-sb-link-dot]').length,
      feedback: fb ? fb.textContent : null,
    };
  })()`)
  {
    const errs = []
    classicAssert(errs, linkStart.activeTab === 'link' && JSON.stringify(linkStart.options) === JSON.stringify(['linkkind:strong', 'linkkind:weak', 'linkkind:auto', 'link:hide', 'link:undo', 'link:clear']), '链 shows explicit 强链/弱链/自动 + 隐藏 + 撤销 + 清除 buttons, got ' + JSON.stringify(linkStart))
    classicAssert(errs, linkStart.hits >= 7 && JSON.stringify(linkStart.r1c4cands) === JSON.stringify(['3', '6']), 'candidate hit targets available for link endpoints (incl. r1c4:3/6), got ' + JSON.stringify(linkStart))
    classicAssert(errs, linkStart.clearFont === linkStart.kindFont && linkStart.clearWeight === linkStart.kindWeight && linkStart.kindFont !== null, '清除 text matches sibling options in size/weight (no longer smaller): clear ' + JSON.stringify({ f: linkStart.clearFont, w: linkStart.clearWeight }) + ' vs option ' + JSON.stringify({ f: linkStart.kindFont, w: linkStart.kindWeight }))
    classicAssert(errs, linkStart.undoLabel === '撤销', '链 toolbar has 撤销 button next to 清除, got ' + JSON.stringify(linkStart.undoLabel))
    classicAssert(errs, autoLinkInfo.activeTab === 'link' && autoLinkInfo.options === 6 && JSON.stringify(autoLinkInfo.pressed) === JSON.stringify(['linkkind:auto']), 'L defaults to 自动 (pressed), 6 options (incl. 隐藏/撤销), got ' + JSON.stringify(autoLinkInfo))
    classicAssert(errs, autoLinkInfo.links.length === 1 && autoLinkInfo.links[0].kind === 'strong' && autoLinkInfo.links[0].from === 'r1c4:3' && autoLinkInfo.links[0].to === 'r1c4:6' && autoLinkInfo.links[0].dash === null, 'auto: bivalue same-cell r1c4:3–r1c4:6 is a solid STRONG link (different digits), got ' + JSON.stringify(autoLinkInfo.links))
    classicAssert(errs, autoLinkInfo.links[0].shape === 'arc' && /Q/.test(autoLinkInfo.links[0].d || '') && !/L/.test(autoLinkInfo.links[0].d || ''), 'same-cell link r1c4:3–r1c4:6 is AUTO-drawn as an arc (quadratic Q path), got ' + JSON.stringify({ shape: autoLinkInfo.links[0].shape, d: autoLinkInfo.links[0].d }))
    classicAssert(errs, autoLinkInfo.links[0].stroke === '#0b4fbd' && autoLinkInfo.links[0].width === '3.2' && autoLinkInfo.source === 'r1c4:6' && autoLinkInfo.dots === 2, 'strong link blue/thick, source ring on r1c4:6, 2 dots, got ' + JSON.stringify(autoLinkInfo))
    classicAssert(errs, /强链/.test(autoLinkInfo.feedback || '') && /自动/.test(autoLinkInfo.feedback || ''), 'feedback announces 强链/自动, got ' + JSON.stringify(autoLinkInfo.feedback))
    add('classic 链: 自动 + 双值格强链 — click candidates r1c4:3 & r1c4:6 → solid blue STRONG link (different digits, same cell) drawn as an ARC; 清除 same font size as options', errs.length === 0, '6 buttons (强链/弱链/自动/隐藏/撤销/清除); auto pressed; 1 strong r1c4:3–r1c4:6 arc (Q path); blue 3.2; source r1c4:6; feedback 强链/自动; 清除 font = option font', errs)
  }
  // 2) explicit 弱链: click r2c1:4 (unrelated → moves source) then r2c2:4 → dashed WEAK
  await clickSel('[data-sb-option="linkkind:weak"]', 'figure'); await sleep2(100)
  await clickSel('[data-sb-candidate-hit="r2c1:4"]', 'figure'); await clickSel('[data-sb-candidate-hit="r2c2:4"]', 'figure'); await sleep2(170)
  // 3) explicit 强链: click r3c1:7 (unrelated → moves source) then r3c2:7 → solid STRONG conjugate
  await clickSel('[data-sb-option="linkkind:strong"]', 'figure'); await sleep2(100)
  await clickSel('[data-sb-candidate-hit="r3c1:7"]', 'figure'); await clickSel('[data-sb-candidate-hit="r3c2:7"]', 'figure'); await sleep2(170)
  const manualLinkInfo = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    const ls = [...svg.querySelectorAll('[data-sb-link]')];
    return {
      pressed: [...(tb ? tb.querySelectorAll('[data-sb-option^="linkkind:"]') : [])].filter((el) => el.getAttribute('aria-pressed') === 'true').map((el) => el.getAttribute('data-sb-option')),
      links: ls.map((el) => ({ kind: el.getAttribute('data-sb-link-kind'), from: el.getAttribute('data-sb-link-from'), to: el.getAttribute('data-sb-link-to'), dash: el.getAttribute('stroke-dasharray'), stroke: el.getAttribute('stroke'), width: el.getAttribute('stroke-width'), shape: el.getAttribute('data-sb-link-shape'), d: el.getAttribute('d') })),
      source: (svg.querySelector('[data-sb-link-source]') || {}).getAttribute ? svg.querySelector('[data-sb-link-source]').getAttribute('data-sb-link-source') : null,
    };
  })()`)
  await sleep2(120)
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-links-760.png')))
  {
    const errs = []
    classicAssert(errs, manualLinkInfo.links.length === 3, 'three links after weak + strong additions, got ' + JSON.stringify(manualLinkInfo.links))
    const weak = manualLinkInfo.links.find((l) => l.from === 'r2c1:4' && l.to === 'r2c2:4')
    classicAssert(errs, weak && weak.kind === 'weak' && weak.dash && weak.stroke === '#c7771b' && weak.width === '2.3', 'explicit 弱链 r2c1:4–r2c2:4 is dashed orange (2.3), got ' + JSON.stringify(weak))
    const strong = manualLinkInfo.links.find((l) => l.from === 'r3c1:7' && l.to === 'r3c2:7')
    classicAssert(errs, strong && strong.kind === 'strong' && !strong.dash && strong.stroke === '#0b4fbd' && strong.width === '3.2', 'explicit 强链 r3c1:7–r3c2:7 is solid blue thick, got ' + JSON.stringify(strong))
    classicAssert(errs, JSON.stringify(manualLinkInfo.pressed) === JSON.stringify(['linkkind:strong']) && manualLinkInfo.source === 'r3c2:7', '强链 button active, source ring on r3c2:7, got ' + JSON.stringify(manualLinkInfo))
    classicAssert(errs, weak && weak.shape === 'line' && /L/.test(weak.d || '') && strong && strong.shape === 'line' && /L/.test(strong.d || ''), 'cross-cell links (r2c1:4–r2c2:4, r3c1:7–r3c2:7) stay STRAIGHT (line path); only same-cell links arc, got ' + JSON.stringify([weak && { shape: weak.shape, d: weak.d }, strong && { shape: strong.shape, d: strong.d }]))
    add('classic 链: 手动 弱链/强链 — 弱链 dashed orange, 强链 solid blue; 跨格链保持直线、同格链自动弧形; explicit buttons pressed; 3 links; source advances', errs.length === 0, '3 links (strong bivalue arc, weak same-digit line, strong conjugate line); weak dashed 2.3 #c7771b; strong solid 3.2 #0b4fbd; source r3c2:7', errs)
  }
  // 隐藏/显示全部链：只隐藏显示（链数据保留，不改候选/stateId/快照）；再点恢复；隐藏时点候选自动显示并起链
  const readLinkVisibility = async () => evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]'); const fb = fig.querySelector('[data-sb-tag-feedback]');
    const hideBtn = tb ? tb.querySelector('[data-sb-option="link:hide"]') : null;
    return {
      links: svg.querySelectorAll('[data-sb-link]').length, dots: svg.querySelectorAll('[data-sb-link-dot]').length,
      source: (() => { const el = svg.querySelector('[data-sb-link-source]'); return el ? el.getAttribute('data-sb-link-source') : null })(),
      hideLabel: hideBtn ? hideBtn.textContent : null, hidePressed: hideBtn ? hideBtn.getAttribute('aria-pressed') : null,
      clearDisabled: (tb && tb.querySelector('[data-sb-option="link:clear"]')) ? tb.querySelector('[data-sb-option="link:clear"]').disabled : null,
      undoDisabled: (tb && tb.querySelector('[data-sb-option="link:undo"]')) ? tb.querySelector('[data-sb-option="link:undo"]').disabled : null,
      note: (tb && tb.querySelector('[data-sb-toolbar-note]')) ? tb.querySelector('[data-sb-toolbar-note]').textContent : '',
      feedback: fb ? fb.textContent : null,
    };
  })()`)
  await clickSel('[data-sb-option="link:hide"]', 'figure'); await sleep2(220)
  const linkHidden1 = await readLinkVisibility()
  await clickSel('[data-sb-option="link:hide"]', 'figure'); await sleep2(220)
  const linkShown = await readLinkVisibility()
  await clickSel('[data-sb-option="link:hide"]', 'figure'); await sleep2(180)
  await clickSel('[data-sb-candidate-hit="r2c1:4"]', 'figure'); await sleep2(220)
  const linkAutoShown = await readLinkVisibility()
  {
    const errs = []
    classicAssert(errs, linkHidden1.hideLabel === '显示' && linkHidden1.hidePressed === 'true' && linkHidden1.links === 0 && linkHidden1.dots === 0 && linkHidden1.source === null && linkHidden1.clearDisabled === false && /已隐藏 3 条/.test(linkHidden1.note || '') && /已隐藏全部链/.test(linkHidden1.feedback || ''), '隐藏: button flips to 显示 (pressed), all 3 links + 6 dots + source ring vanish; 清除 stays enabled (data kept); note 已隐藏 3 条; feedback 已隐藏全部链, got ' + JSON.stringify(linkHidden1))
    classicAssert(errs, linkShown.hideLabel === '隐藏' && linkShown.hidePressed === 'false' && linkShown.links === 3 && linkShown.dots === 6 && linkShown.source === null && linkShown.clearDisabled === false && !/已隐藏/.test(linkShown.note || '') && /已显示全部链/.test(linkShown.feedback || ''), '显示: same 3 links come back (data preserved), label 隐藏/unpressed, source stays cleared, feedback 已显示全部链, got ' + JSON.stringify(linkShown))
    classicAssert(errs, linkAutoShown.hideLabel === '隐藏' && linkAutoShown.hidePressed === 'false' && linkAutoShown.links === 3 && linkAutoShown.source === 'r2c1:4' && /链起点 r2c1:4/.test(linkAutoShown.feedback || ''), 'hidden + click a candidate in 链 mode auto-shows the links and sets source r2c1:4, got ' + JSON.stringify(linkAutoShown))
    add('classic 链: 隐藏/显示（只藏显示，链数据保留）— 点隐藏→线条/端点/起点环全部消失，按钮变显示且 pressed，清除/连链仍可用；再点显示原样恢复；隐藏时点候选自动显示并起链', errs.length === 0, '隐藏: 0 links/dots/source, label 显示 pressed, 清除 enabled, note 已隐藏 3 条; 显示: 3 links/6 dots back; hidden+click candidate auto-shows + source r2c1:4', errs)
  }
  // 4) explicit 强链 on a non-conjugate pair is rejected with an explanation (no new link)
  // (source is already r2c1:4 from the auto-show step above)
  await clickSel('[data-sb-candidate-hit="r2c4:4"]', 'figure'); await sleep2(170)
  const badStrongInfo = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const fb = fig.querySelector('[data-sb-tag-feedback]'); const src = svg.querySelector('[data-sb-link-source]');
    return { links: svg.querySelectorAll('[data-sb-link]').length, source: src ? src.getAttribute('data-sb-link-source') : null, feedback: fb ? fb.textContent : null };
  })()`)
  {
    const errs = []
    classicAssert(errs, badStrongInfo.links === 3, 'invalid 强链 adds no link (still 3), got ' + JSON.stringify(badStrongInfo))
    classicAssert(errs, /不是强链/.test(badStrongInfo.feedback || '') && /3 个候选位置/.test(badStrongInfo.feedback || ''), 'feedback explains why r2c1:4–r2c4:4 is not a strong link, got ' + JSON.stringify(badStrongInfo.feedback))
    classicAssert(errs, badStrongInfo.source === 'r2c1:4', 'source stays on r2c1:4 after a rejected strong link, got ' + JSON.stringify(badStrongInfo.source))
    add('classic 链: 强链判定 — r2c1:4–r2c4:4 rejected (3 candidate 4s in row 2), no link added, feedback explains', errs.length === 0, 'links 3; source r2c1:4; feedback 不是强链/3 个候选位置', errs)
  }
  await clickSel('[data-sb-option="link:hide"]', 'figure'); await sleep2(200)
  const linkBeforeClearHidden = await readLinkVisibility()
  await pressKey('0')
  await sleep2(180)
  const linksCleared = await readLinkVisibility()
  {
    const errs = []
    classicAssert(errs, linkBeforeClearHidden.links === 0 && linkBeforeClearHidden.hidePressed === 'true', 'links hidden before 0 (0 links drawn, 显示 pressed), got ' + JSON.stringify(linkBeforeClearHidden))
    classicAssert(errs, linksCleared.links === 0 && linksCleared.dots === 0 && linksCleared.source === null && linksCleared.hideLabel === '隐藏' && linksCleared.hidePressed === 'false' && linksCleared.clearDisabled === true && !/已隐藏/.test(linksCleared.note || ''), '0 clears all links while hidden, the source ring, and resets the hidden view (label 隐藏/unpressed, 清除 disabled, no 已隐藏 note), got ' + JSON.stringify(linksCleared))
    add('classic 链: 0 clears all links + source ring (also resets 隐藏)', errs.length === 0, 'hidden then 0 → 0 links, 0 dots, 0 source rings, hidden reset to 隐藏/unpressed, 清除 disabled', errs)
  }
  // 撤销：清除后撤销恢复全部链；再撤销回退最后添加的一条（并恢复当时起点）；无历史时逐条移除/取消起点
  await clickSel('[data-sb-option="link:undo"]', 'figure'); await sleep2(240)
  const linkUndoRestore = await readLinkVisibility()
  await clickSel('[data-sb-option="link:undo"]', 'figure'); await sleep2(240)
  const linkUndoAdd = await readLinkVisibility()
  await clickSel('[data-sb-option="link:clear"]', 'figure'); await sleep2(220)
  const linkUndoCleaned = await readLinkVisibility()
  {
    const errs = []
    classicAssert(errs, linkUndoRestore.links === 3 && linkUndoRestore.dots === 6 && linkUndoRestore.source === null && linkUndoRestore.hideLabel === '隐藏' && linkUndoRestore.hidePressed === 'false' && linkUndoRestore.clearDisabled === false && linkUndoRestore.undoDisabled === false && /已撤销上一步链操作/.test(linkUndoRestore.feedback || '') && /现 3 条链/.test(linkUndoRestore.feedback || ''), '撤销 after 0 on hidden links: restores all 3 links (6 dots) visibly + hidden reset, source stays cleared (pre-clear snapshot had none), feedback 已撤销上一步链操作（现 3 条链）, got ' + JSON.stringify(linkUndoRestore))
    classicAssert(errs, linkUndoAdd.links === 2 && linkUndoAdd.dots === 4 && linkUndoAdd.source === 'r3c1:7' && /现 2 条链/.test(linkUndoAdd.feedback || ''), 'second 撤销 pops the last ADDED link (strong r3c1:7–r3c2:7) and restores the source to r3c1:7; 2 links remain, feedback 现 2 条链, got ' + JSON.stringify({ links: linkUndoAdd.links, source: linkUndoAdd.source, feedback: linkUndoAdd.feedback }))
    classicAssert(errs, linkUndoCleaned.links === 0 && linkUndoCleaned.source === null && linkUndoCleaned.clearDisabled === true && linkUndoCleaned.undoDisabled === false && linkUndoCleaned.hideLabel === '隐藏', '清除 after undo leaves 0 links, 清除 disabled, 撤销 still enabled (history retains the cleared 2 links) for cleanup, got ' + JSON.stringify(linkUndoCleaned))
    add('classic 链: 撤销（不只清除）— 清除后撤销恢复 3 条链并复位隐藏；再撤销移除最后添加的强链并把起点退回 r3c1:7；清除后仍可继续撤销', errs.length === 0, 'undo after 0 → 3 links/6 dots back, feedback 现 3 条链; second undo → 2 links, source r3c1:7, feedback 现 2 条链; final 清除 → 0 links, 撤销 remains enabled', errs)
  }
  // 候选色: brush colour → tap candidate glyph; same colour toggles off; 清除 clears
  await pressKey('k')
  await sleep2(120)
  const candColorStart = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); const tb = fig.querySelector('[data-sb-toolbar]'); const t = tb ? tb.querySelector('[data-sb-bilocal-toggle]') : null; const m = tb ? tb.querySelector('[data-sb-multi-toggle]') : null; return { activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null, options: tb ? tb.querySelectorAll('[data-sb-option]').length : 0, hits: fig.querySelectorAll('[data-sb-candidate-hit]').length, pressed: (tb ? tb.querySelector('[data-sb-option="candcolor:blue"]') : null)?.getAttribute('aria-pressed') || null, two: Boolean(tb && tb.querySelector('[data-sb-tool="two"]')), bilocal: Boolean(t && m && t.parentElement === m.parentElement && t.nextElementSibling === m) } })()`)
  const hitPoint = await evalAsync(cdp, `(() => { const el = document.querySelector('figure [data-sb-candidate-hit="r2c1:4"]'); if (!el) return null; const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const top = document.elementFromPoint(x, y); return { x, y, topHit: top ? top.getAttribute('data-sb-candidate-hit') : null } })()`)
  if (hitPoint) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hitPoint.x, y: hitPoint.y, button: 'none' })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hitPoint.x, y: hitPoint.y, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hitPoint.x, y: hitPoint.y, button: 'left', clickCount: 1 })
    await sleep2(180)
  }
  const ccBlue = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); const el = fig.querySelector('text[data-sb-candidate="r2c1:4"]'); const box = fig.querySelector('[data-sb-cand-box="r2c1:4"]'); return { fill: el ? el.getAttribute('fill') : null, color: el ? el.getAttribute('data-sb-cand-color') : null, weight: el ? el.getAttribute('font-weight') : null, boxFill: box ? box.getAttribute('fill') : null, boxColor: box ? box.getAttribute('data-sb-cand-box-color') : null, selected: (fig.querySelector('[data-sb-selected]') || {}).getAttribute ? fig.querySelector('[data-sb-selected]').getAttribute('data-sb-selected') : null } })()`)
  await clickSel('[data-sb-option="candcolor:red"]', 'figure'); await sleep2(100)
  await clickSel('[data-sb-candidate-hit="r2c1:4"]', 'figure'); await sleep2(160)
  const ccRed = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); const el = fig.querySelector('text[data-sb-candidate="r2c1:4"]'); const box = fig.querySelector('[data-sb-cand-box="r2c1:4"]'); return { fill: el ? el.getAttribute('fill') : null, color: el ? el.getAttribute('data-sb-cand-color') : null, boxFill: box ? box.getAttribute('fill') : null, boxColor: box ? box.getAttribute('data-sb-cand-box-color') : null } })()`)
  await clickSel('[data-sb-candidate-hit="r2c1:4"]', 'figure'); await sleep2(160)
  const ccOff = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); const el = fig.querySelector('text[data-sb-candidate="r2c1:4"]'); return { color: el ? el.getAttribute('data-sb-cand-color') : null, box: Boolean(fig.querySelector('[data-sb-cand-box="r2c1:4"]')) } })()`)
  await clickSel('[data-sb-option="candcolor:blue"]', 'figure'); await sleep2(100)
  await clickSel('[data-sb-candidate-hit="r2c1:4"]', 'figure'); await sleep2(160)
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-candcolor-760.png')))
  {
    const errs = []
    classicAssert(errs, candColorStart.activeTab === 'candcolor' && candColorStart.options === 10 && candColorStart.hits >= 5 && candColorStart.pressed === 'true' && candColorStart.two && candColorStart.bilocal, 'K opens 候选色: 9 swatches + 清除 = 10 options; 双色 is a separate tab; 双值 sits next to 多选, candidate hit targets, blue brush active, got ' + JSON.stringify(candColorStart))
    classicAssert(errs, hitPoint && hitPoint.topHit === 'r2c1:4', 'real hit-test at candidate centre lands on the r2c1:4 hit target, got ' + JSON.stringify(hitPoint))
    classicAssert(errs, ccBlue.fill === '#16202c' && ccBlue.color === 'blue' && ccBlue.weight === '800' && ccBlue.boxFill === '#86c2f6' && ccBlue.boxColor === 'blue', 'tapping r2c1:4 with blue brush paints a light-blue background box (#86c2f6) with dark ink (#16202c, bold), got ' + JSON.stringify(ccBlue))
    classicAssert(errs, ccBlue.selected === 'r1c4', 'colour-tapping a candidate does not change the selected cell (stays r1c4), got ' + JSON.stringify(ccBlue.selected))
    classicAssert(errs, ccRed.fill === '#16202c' && ccRed.color === 'red' && ccRed.boxFill === '#f09088' && ccRed.boxColor === 'red', 'red brush recolours the candidate to a red background box (#f09088) + dark ink, got ' + JSON.stringify(ccRed))
    classicAssert(errs, ccOff.color === null && ccOff.box === false, 'tapping the same colour removes the candidate colour and its box, got ' + JSON.stringify(ccOff))
    add('classic 候选色: K → tap candidate paints blue/red 背景色小方框（深色字）, same colour toggles off', errs.length === 0, '10 options (9 swatches + 清除); 双色 tab separate; 双值 next to 多选; boxes #86c2f6 / #f09088 + ink #16202c; toggle off; repainted blue', errs)
  }
  await clickSel('[data-sb-option="candcolor:clear"]', 'figure'); await sleep2(150)
  const ccCleared = await evalAsync(cdp, `(() => ({ colored: document.querySelectorAll('figure [data-sb-cand-color]').length, boxes: document.querySelectorAll('figure [data-sb-cand-box]').length, optionDisabled: (document.querySelector('figure [data-sb-option="candcolor:clear"]') || {}).disabled }))()`)
  {
    const errs = []
    classicAssert(errs, ccCleared.colored === 0 && ccCleared.boxes === 0, '清除 removes all candidate colours and their background boxes, got ' + JSON.stringify(ccCleared))
    add('classic 候选色: 清除 removes all candidate colours + boxes', errs.length === 0, '0 coloured candidates; 0 boxes', errs)
  }
  // 双值格 = candidate colour 'white' (候选色 K → 双值): every bi-local candidate
  // (the SAME digit has candidates in EXACTLY two cells of a row / column / 3×3 box)
  // gets a white background box behind its glyph (candidate-level, not cell tint).
  // It is a candidate-colour annotation (candColors white), independent from 高亮.
  const biExpected = await evalAsync(cdp, `(() => {
    const svg = document.querySelector('figure svg[data-sb-svg]');
    const candidates = {}; const values = new Set();
    svg.querySelectorAll('[data-sb-value]').forEach((el) => values.add(el.getAttribute('data-sb-value')));
    svg.querySelectorAll('[data-sb-candidate]').forEach((el) => { const parts = el.getAttribute('data-sb-candidate').split(':'); const cell = parts[0]; const d = Number(parts[1]); (candidates[cell] || (candidates[cell] = [])).push(d); });
    const cellOf = (r, c) => 'r' + (r + 1) + 'c' + (c + 1);
    const expected = new Set();
    const mark = (cells, d) => { const hits = cells.filter((cell) => !values.has(cell) && (candidates[cell] || []).indexOf(d) >= 0); if (hits.length === 2) hits.forEach((cell) => expected.add(cell + ':' + d)); };
    for (let d = 1; d <= 9; d += 1) {
      for (let r = 0; r < 9; r += 1) mark(Array.from({ length: 9 }, (_, c) => cellOf(r, c)), d);
      for (let c = 0; c < 9; c += 1) mark(Array.from({ length: 9 }, (_, r) => cellOf(r, c)), d);
      for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) { const box = []; for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) box.push(cellOf(br * 3 + i, bc * 3 + j)); mark(box, d); }
    }
    return [...expected].sort();
  })()`)
  const biRead = async () => evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    const marks = [...svg.querySelectorAll('[data-sb-bilocal]')].map((el) => ({ id: el.getAttribute('data-sb-bilocal'), fill: el.getAttribute('fill'), weight: el.getAttribute('font-weight'), color: el.getAttribute('data-sb-cand-color') })).sort((a, b) => a.id.localeCompare(b.id));
    const boxes = [...svg.querySelectorAll('[data-sb-bilocal-box]')].map((el) => ({ id: el.getAttribute('data-sb-bilocal-box'), fill: el.getAttribute('fill') })).sort((a, b) => a.id.localeCompare(b.id));
    return {
      marks, boxes, whites: svg.querySelectorAll('[data-sb-cand-color="white"]').length, colored: svg.querySelectorAll('[data-sb-cand-color]').length,
      pressed: (tb ? tb.querySelector('[data-sb-bilocal-toggle]') : null)?.getAttribute('aria-pressed') || null,
      clearDisabled: (tb && tb.querySelector('[data-sb-option="candcolor:clear"]')) ? tb.querySelector('[data-sb-option="candcolor:clear"]').disabled : null,
      bluePressed: (tb ? tb.querySelector('[data-sb-option="candcolor:blue"]') : null)?.getAttribute('aria-pressed') || null,
      note: (tb && tb.querySelector('[data-sb-toolbar-note]')) ? tb.querySelector('[data-sb-toolbar-note]').textContent : '',
      highlights: svg.querySelectorAll('[data-sb-highlight]').length, activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
    };
  })()`)
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(220)
  const biOn = await biRead()
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-bilocal-760.png')))
  await pressKey('h'); await sleep2(160)
  await pressKey('4'); await sleep2(200)
  const biWithHl4 = await evalAsync(cdp, `(() => { const svg = document.querySelector('figure svg[data-sb-svg]'); const tb = document.querySelector('figure [data-sb-toolbar]'); return { marks: svg.querySelectorAll('[data-sb-bilocal]').length, boxes: svg.querySelectorAll('[data-sb-bilocal-box]').length, hlValues: svg.querySelectorAll('[data-sb-highlight="value"]').length, hlRings: svg.querySelectorAll('[data-sb-highlight-ring]').length, activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null, hl4: (tb ? tb.querySelector('[data-sb-option="highlight:4"]') : null)?.getAttribute('aria-pressed') || null } })()`)
  await pressKey('0'); await sleep2(160)
  await clickSel('[data-cell="r1c4"]', 'figure'); await sleep2(140)
  await pressKey('k'); await sleep2(160)
  const biAfterHl = await biRead()
  await pressKey('b'); await sleep2(180)
  const biKeyOff = await biRead()
  await pressKey('b'); await sleep2(180)
  const biKeyOn = await biRead()
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(180)
  const biOff = await biRead()
  {
    const errs = []
    classicAssert(errs, biExpected.length > 0, 'the classic board must have bi-local candidates at this point, got 0')
    classicAssert(errs, biOn.activeTab === 'candcolor' && biOn.pressed === 'true' && biOn.bluePressed === 'true' && biOn.clearDisabled === true, '候选色 K: 双值 pressed when white boxes exist; brush blue stays pressed; 清除 disabled with only white boxes (K 清除 must not clear 双值); got ' + JSON.stringify({ tab: biOn.activeTab, pressed: biOn.pressed, blue: biOn.bluePressed, clear: biOn.clearDisabled }))
    classicAssert(errs, JSON.stringify(biOn.marks.map((m) => m.id)) === JSON.stringify(biExpected), '双值 marks every bi-local candidate (same digit exactly 2 candidate cells per row/col/3×3 box), got ' + JSON.stringify(biOn.marks.map((m) => m.id)) + ' expected ' + JSON.stringify(biExpected))
    classicAssert(errs, biOn.marks.every((m) => m.fill === '#16202c' && m.weight === '800' && m.color === 'white') && biOn.whites === biExpected.length, 'bi-local candidates are candidate-colour white: dark ink + 800 on white boxes; got ' + JSON.stringify(biOn.marks.slice(0, 4)))
    classicAssert(errs, JSON.stringify(biOn.boxes.map((b) => b.id)) === JSON.stringify(biExpected) && biOn.boxes.every((b) => b.fill === '#ffffff'), 'one white (#ffffff) background box per bi-local candidate, got ' + JSON.stringify(biOn.boxes.slice(0, 4)))
    classicAssert(errs, biOn.colored === biExpected.length && biOn.highlights === 0, '双值 boxes are a candidate-colour layer (no other candidate colours, no digit/XY highlight tint nodes), got ' + JSON.stringify({ colored: biOn.colored, highlights: biOn.highlights }))
    classicAssert(errs, /双值格/.test(biOn.note || '') && /白色背景方框/.test(biOn.note || ''), '候选色 note explains 双值格 white background boxes, got ' + JSON.stringify(biOn.note))
    classicAssert(errs, biWithHl4.activeTab === 'highlight' && biWithHl4.hl4 === 'true' && biWithHl4.hlValues === 4 && biWithHl4.hlRings === 4 && biWithHl4.marks === biExpected.length && biWithHl4.boxes === biExpected.length, '高亮 4 tints its 4 values while the white boxes stay (independent from 高亮), got ' + JSON.stringify(biWithHl4))
    classicAssert(errs, biAfterHl.activeTab === 'candcolor' && biAfterHl.pressed === 'true' && JSON.stringify(biAfterHl.marks.map((m) => m.id)) === JSON.stringify(biExpected) && biAfterHl.clearDisabled === true, 'after 高亮 4 → 0, back in 候选色 K the white boxes are still there and 双值 pressed; 清除 stays disabled (only whites), got ' + JSON.stringify({ tab: biAfterHl.activeTab, pressed: biAfterHl.pressed, marks: biAfterHl.marks.length, clear: biAfterHl.clearDisabled }))
    classicAssert(errs, biKeyOff.pressed === 'false' && biKeyOff.marks.length === 0 && biKeyOff.boxes.length === 0 && biKeyOff.colored === 0 && biKeyOff.clearDisabled === true, 'B toggles 双值 off (removes only white candidate colours; no other colours remain), got ' + JSON.stringify(biKeyOff))
    classicAssert(errs, biKeyOn.pressed === 'true' && biKeyOn.marks.length === biExpected.length && biKeyOn.boxes.length === biExpected.length && biKeyOn.clearDisabled === true, 'B toggles 双值 back on (all bi-local candidates white-boxed); K 清除 stays disabled (whites only), got ' + JSON.stringify({ pressed: biKeyOn.pressed, marks: biKeyOn.marks.length, boxes: biKeyOn.boxes.length, clear: biKeyOn.clearDisabled }))
    classicAssert(errs, biOff.pressed === 'false' && biOff.marks.length === 0 && biOff.boxes.length === 0 && biOff.colored === 0 && biOff.highlights === 0, 'clicking 双值 again removes the white boxes (annotation off), got ' + JSON.stringify({ pressed: biOff.pressed, marks: biOff.marks.length }))
    add('classic 双值格（候选色）: 同一数字在行/列/宫恰 2 格候选 → 候选色 white：只给这些候选数字加白色背景方框；属于候选色标注（K → 双值 / B），与高亮独立；再点取消', errs.length === 0, biExpected.length + ' bi-local candidates white-boxed in 候选色 K; independent from 高亮 4; B off/on; second click off; no tint nodes', errs)
  }
  // 双值 must NOT overwrite candidates that already have another candidate colour:
  // paint the first bi-local candidate blue, click 双值 → only the remaining (uncoloured)
  // bi-local candidates turn white; the blue one stays blue; 再点双值 removes whites only.
  const skipId = biExpected[0]
  const readCand = async () => evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]'); const fb = fig.querySelector('[data-sb-tag-feedback]');
    const boxes = [...svg.querySelectorAll('[data-sb-cand-box]')].map((el) => ({ id: el.getAttribute('data-sb-cand-box'), color: el.getAttribute('data-sb-cand-box-color'), fill: el.getAttribute('fill') })).sort((a, b) => a.id.localeCompare(b.id));
    return {
      boxes, whites: svg.querySelectorAll('[data-sb-cand-color="white"]').length, marks: svg.querySelectorAll('[data-sb-bilocal]').length, colored: svg.querySelectorAll('[data-sb-cand-color]').length,
      pressed: (tb ? tb.querySelector('[data-sb-bilocal-toggle]') : null)?.getAttribute('aria-pressed') || null,
      clearDisabled: (tb && tb.querySelector('[data-sb-option="candcolor:clear"]')) ? tb.querySelector('[data-sb-option="candcolor:clear"]').disabled : null,
      note: (tb && tb.querySelector('[data-sb-toolbar-note]')) ? tb.querySelector('[data-sb-toolbar-note]').textContent : '',
      feedback: fb ? fb.textContent : '', activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
    };
  })()`)
  await clickSel('[data-sb-candidate-hit="' + skipId + '"]', 'figure'); await sleep2(180)
  const skipPainted = await readCand()
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(220)
  const skipOn = await readCand()
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(200)
  const skipOff = await readCand()
  await clickSel('[data-sb-option="candcolor:clear"]', 'figure'); await sleep2(160)
  const skipCleared = await readCand()
  // 双值自动跟随盘面: once enabled, candidate/board changes re-sync the white boxes to
  // the current bi-local set (stale whites removed; newly bi-local candidates get white;
  // other colours preserved). Toggle candidate 7 off at r3c2, then back on.
  const readAutoBi = async () => evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    const candidates = {}; const values = new Set();
    svg.querySelectorAll('[data-sb-value]').forEach((el) => values.add(el.getAttribute('data-sb-value')));
    svg.querySelectorAll('[data-sb-candidate]').forEach((el) => { const p = el.getAttribute('data-sb-candidate').split(':'); (candidates[p[0]] || (candidates[p[0]] = [])).push(Number(p[1])); });
    const cellOf = (r, c) => 'r' + (r + 1) + 'c' + (c + 1);
    const expected = new Set();
    const mark = (cells, d) => { const hits = cells.filter((cell) => !values.has(cell) && (candidates[cell] || []).indexOf(d) >= 0); if (hits.length === 2) hits.forEach((cell) => expected.add(cell + ':' + d)); };
    for (let d = 1; d <= 9; d += 1) {
      for (let r = 0; r < 9; r += 1) mark(Array.from({ length: 9 }, (_, c) => cellOf(r, c)), d);
      for (let c = 0; c < 9; c += 1) mark(Array.from({ length: 9 }, (_, r) => cellOf(r, c)), d);
      for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) { const box = []; for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) box.push(cellOf(br * 3 + i, bc * 3 + j)); mark(box, d); }
    }
    const marks = [...svg.querySelectorAll('[data-sb-bilocal]')].map((el) => el.getAttribute('data-sb-bilocal')).sort();
    const boxIds = [...svg.querySelectorAll('[data-sb-bilocal-box]')].map((el) => el.getAttribute('data-sb-bilocal-box')).sort();
    const c7 = tb ? tb.querySelector('[data-sb-option="candidate:7"]') : null;
    return {
      expected: [...expected].sort(), marks, boxIds,
      whites: svg.querySelectorAll('[data-sb-cand-color="white"]').length,
      colored: svg.querySelectorAll('[data-sb-cand-color]').length,
      pressed: (tb ? tb.querySelector('[data-sb-bilocal-toggle]') : null)?.getAttribute('aria-pressed') || null,
      toggleAuto: (tb ? tb.querySelector('[data-sb-bilocal-toggle]') : null)?.getAttribute('data-sb-bilocal-auto') || null,
      clearDisabled: (tb && tb.querySelector('[data-sb-option="candcolor:clear"]')) ? tb.querySelector('[data-sb-option="candcolor:clear"]').disabled : null,
      note: (tb && tb.querySelector('[data-sb-toolbar-note]')) ? tb.querySelector('[data-sb-toolbar-note]').textContent : '',
      feedback: (fig.querySelector('[data-sb-tag-feedback]') || {}).textContent || '',
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      cand7: c7 ? { pressed: c7.getAttribute('aria-pressed'), disabled: Boolean(c7.disabled) } : null,
    };
  })()`)
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(220)
  const autoOn = await readCand()
  await pressKey('w'); await sleep2(140)
  await clickCell('r3c2', 'figure'); await sleep2(160)
  const cand7Before = await evalAsync(cdp, `(() => { const b = document.querySelector('figure [data-sb-option="candidate:7"]'); return b ? { pressed: b.getAttribute('aria-pressed'), disabled: Boolean(b.disabled) } : null })()`)
  await clickSel('[data-sb-option="candidate:7"]', 'figure'); await sleep2(320)
  const autoAfterOff = await readAutoBi()
  // Create a NEW bi-local pair: add candidate 7 at r2c1 (r3c1:7 is already there in col1/box1).
  await clickCell('r2c1', 'figure'); await sleep2(160)
  const cand7R2C1Before = await evalAsync(cdp, `(() => { const b = document.querySelector('figure [data-sb-option="candidate:7"]'); return b ? { pressed: b.getAttribute('aria-pressed'), disabled: Boolean(b.disabled) } : null })()`)
  await clickSel('[data-sb-option="candidate:7"]', 'figure'); await sleep2(320)
  const autoAfterAdd = await readAutoBi()
  // Restore: remove r2c1:7, re-add r3c2:7 → original bi-local set returns.
  await clickSel('[data-sb-option="candidate:7"]', 'figure'); await sleep2(220)
  await clickCell('r3c2', 'figure'); await sleep2(160)
  await clickSel('[data-sb-option="candidate:7"]', 'figure'); await sleep2(320)
  const autoAfterRestore = await readAutoBi()
  await pressKey('k'); await sleep2(160)
  const autoBackK = await readCand()
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(200)
  const autoStopped = await readCand()
  {
    const errs = []
    const expWhites = biExpected.filter((id) => id !== skipId)
    classicAssert(errs, skipPainted.boxes.length === 1 && skipPainted.boxes[0].id === skipId && skipPainted.boxes[0].color === 'blue' && skipPainted.boxes[0].fill === '#86c2f6', 'painted ' + skipId + ' blue before 双值, got ' + JSON.stringify(skipPainted.boxes))
    classicAssert(errs, skipOn.pressed === 'true' && skipOn.whites === expWhites.length && skipOn.marks === expWhites.length && JSON.stringify(skipOn.boxes.map((b) => b.id)) === JSON.stringify([skipId].concat(expWhites).sort()), '双值 whites only the uncoloured bi-local candidates and keeps ' + skipId + ' blue, got ' + JSON.stringify(skipOn.boxes))
    classicAssert(errs, skipOn.boxes.every((b) => b.id === skipId ? (b.color === 'blue' && b.fill === '#86c2f6') : (b.color === 'white' && b.fill === '#ffffff')), 'skipped candidate stays a blue box; others are white boxes, got ' + JSON.stringify(skipOn.boxes))
    classicAssert(errs, /保留未覆盖/.test(skipOn.feedback || '') && /1 个/.test(skipOn.feedback || ''), 'feedback says 1 coloured bi-local candidate was kept (保留未覆盖), got ' + JSON.stringify(skipOn.feedback))
    classicAssert(errs, skipOn.clearDisabled === false && skipOn.colored === biExpected.length, '清除 enabled and all bi-local candidates keep a colour box (blue + white), got ' + JSON.stringify({ clear: skipOn.clearDisabled, colored: skipOn.colored }))
    classicAssert(errs, skipOff.pressed === 'false' && skipOff.whites === 0 && skipOff.marks === 0 && skipOff.colored === 1 && skipOff.boxes.length === 1 && skipOff.boxes[0].id === skipId && skipOff.boxes[0].color === 'blue', '再点双值 removes only white boxes; the blue candidate stays blue, got ' + JSON.stringify(skipOff.boxes))
    classicAssert(errs, /已取消/.test(skipOff.feedback || ''), 'feedback announces the white boxes were cancelled, got ' + JSON.stringify(skipOff.feedback))
    classicAssert(errs, skipCleared.boxes.length === 0 && skipCleared.colored === 0 && skipCleared.clearDisabled === true, '清除 finally removes the remaining blue candidate colour, got ' + JSON.stringify(skipCleared.boxes))
    // reactive auto-follow assertions
    const autoNewIds = autoAfterOff.expected.filter((id) => biExpected.indexOf(id) < 0)
    const autoGoneIds = biExpected.filter((id) => autoAfterOff.expected.indexOf(id) < 0)
    classicAssert(errs, autoOn.pressed === 'true' && autoOn.whites === biExpected.length && autoOn.marks === biExpected.length && /自动/.test(autoOn.note || '') && /自动/.test(autoOn.feedback || ''), '双值 now enables auto-follow (note/feedback say 自动/自动跟随), got ' + JSON.stringify({ pressed: autoOn.pressed, whites: autoOn.whites, note: autoOn.note, feedback: autoOn.feedback }))
    classicAssert(errs, cand7Before && cand7Before.pressed === 'true' && cand7Before.disabled === false, 'r3c2 has candidate 7 pressed before toggling it off, got ' + JSON.stringify(cand7Before))
    const autoAddedIds = autoAfterAdd.expected.filter((id) => biExpected.indexOf(id) < 0)
    classicAssert(errs, autoGoneIds.length > 0 && autoGoneIds.indexOf('r3c2:7') >= 0 && JSON.stringify(autoAfterOff.marks) === JSON.stringify(autoAfterOff.expected) && JSON.stringify(autoAfterOff.boxIds) === JSON.stringify(autoAfterOff.expected) && autoAfterOff.whites === autoAfterOff.expected.length && autoAfterOff.expected.indexOf('r3c2:7') < 0, 'candidate change re-syncs whites (stale ' + JSON.stringify(autoGoneIds) + ' removed; r3c2:7 unboxed; now ' + JSON.stringify(autoAfterOff.expected) + '), got ' + JSON.stringify({ expected: autoAfterOff.expected, marks: autoAfterOff.marks, whites: autoAfterOff.whites }))
    classicAssert(errs, cand7R2C1Before && cand7R2C1Before.pressed === 'false' && cand7R2C1Before.disabled === false, 'r2c1 has no candidate 7 before adding it, got ' + JSON.stringify(cand7R2C1Before))
    classicAssert(errs, autoAddedIds.length > 0 && autoAddedIds.indexOf('r2c1:7') >= 0 && JSON.stringify(autoAfterAdd.marks) === JSON.stringify(autoAfterAdd.expected) && JSON.stringify(autoAfterAdd.boxIds) === JSON.stringify(autoAfterAdd.expected) && autoAfterAdd.whites === autoAfterAdd.expected.length, 'newly bi-local candidates ' + JSON.stringify(autoAddedIds) + ' automatically get white boxes (r2c1:7 + r3c1:7), got ' + JSON.stringify({ expected: autoAfterAdd.expected, marks: autoAfterAdd.marks }))
    classicAssert(errs, autoAfterRestore.cand7 && autoAfterRestore.cand7.pressed === 'true' && JSON.stringify(autoAfterRestore.marks) === JSON.stringify(biExpected) && JSON.stringify(autoAfterRestore.expected) === JSON.stringify(biExpected) && autoAfterRestore.whites === biExpected.length, 'restoring candidates restores the original bi-local whites automatically, got ' + JSON.stringify({ marks: autoAfterRestore.marks, expected: biExpected, cand7: autoAfterRestore.cand7 }))
    classicAssert(errs, autoBackK.activeTab === 'candcolor' && autoBackK.pressed === 'true' && autoBackK.whites === biExpected.length && /自动/.test(autoBackK.note || ''), 'back in 候选色 K the auto white boxes remain and note says 自动, got ' + JSON.stringify({ tab: autoBackK.activeTab, pressed: autoBackK.pressed, whites: autoBackK.whites, note: autoBackK.note }))
    classicAssert(errs, autoStopped.pressed === 'false' && autoStopped.whites === 0 && autoStopped.colored === 0 && autoStopped.clearDisabled === true && /自动/.test(autoStopped.feedback || '') && /已取消/.test(autoStopped.feedback || ''), 'clicking 双值 again turns auto-follow off and removes whites, got ' + JSON.stringify({ pressed: autoStopped.pressed, whites: autoStopped.whites, colored: autoStopped.colored, feedback: autoStopped.feedback }))
    add('classic 双值格不覆盖其它候选色 + 自动跟随盘面: 既有其它色的双值候选保留原色（跳过），只给未着色的双值候选加白框；开启自动后候选变化自动重算（失双值移除白框、新双值自动加白框、其它色保留）；再点双值关闭自动并清白色；清除清剩余色', errs.length === 0, 'skipped ' + skipId + ' (blue kept), ' + expWhites.length + ' white boxes; off keeps blue; 清除 clears; auto-follow: r3c2:7 off → ' + autoGoneIds.length + ' stale removed; r2c1:7 added → ' + JSON.stringify(autoAddedIds) + ' auto-white; restore → ' + biExpected.length + ' whites; off removes all', errs)
  }
  // 双色 = dedicated toolbar tab (T): 3 preset colour pairs, each bound to one candidate
  // start; networks are derived from the current candidates on every render (reactive),
  // multiple networks coexist (blue/orange + green/magenta), each pair button toggles that network's display (no 清除 button), network colours override
  // manual candColors inside the network, others stay. 双值 (white) stays independent.
  const twoInfo = await evalAsync(cdp, `(() => {
    const svg = document.querySelector('figure svg[data-sb-svg]');
    const values = new Set(); svg.querySelectorAll('[data-sb-value]').forEach((el) => values.add(el.getAttribute('data-sb-value')));
    const candidates = {}; svg.querySelectorAll('[data-sb-candidate]').forEach((el) => { const p = el.getAttribute('data-sb-candidate').split(':'); (candidates[p[0]] || (candidates[p[0]] = [])).push(Number(p[1])); });
    const cellOf = (r, c) => 'r' + (r + 1) + 'c' + (c + 1);
    const rows = []; const cols = [];
    for (let r = 0; r < 9; r += 1) { const u = []; for (let c = 0; c < 9; c += 1) u.push(cellOf(r, c)); rows.push(u); }
    for (let c = 0; c < 9; c += 1) { const u = []; for (let r = 0; r < 9; r += 1) u.push(cellOf(r, c)); cols.push(u); }
    const units = rows.concat(cols);
    for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) { const u = []; for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) u.push(cellOf(br * 3 + i, bc * 3 + j)); units.push(u); }
    const adj = new Map();
    const addEdge = (a, b) => { if (!a || !b || a === b) return; if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set()); adj.get(a).add(b); adj.get(b).add(a); };
    for (let i = 0; i < 81; i += 1) { const cell = cellOf(Math.floor(i / 9), i % 9); if (values.has(cell)) continue; const list = candidates[cell] || []; if (list.length === 2) addEdge(cell + ':' + list[0], cell + ':' + list[1]); }
    for (let d = 1; d <= 9; d += 1) for (const unit of units) { const hits = []; for (const cell of unit) { if (values.has(cell)) continue; if ((candidates[cell] || []).indexOf(d) >= 0) hits.push(cell); } if (hits.length === 2) addEdge(hits[0] + ':' + d, hits[1] + ':' + d); }
    const bfs = (start, a, b) => {
      if (!adj.has(start)) return { nodes: [], colors: {}, conflicts: [] };
      const colors = {}; const reached = new Set([start]); const conflicts = []; const seen = {}; colors[start] = a; const q = [start];
      for (let qi = 0; qi < q.length; qi += 1) { const cur = q[qi]; for (const nb of [...adj.get(cur)].sort()) { if (!colors[nb]) { colors[nb] = colors[cur] === a ? b : a; reached.add(nb); q.push(nb); } else if (colors[nb] === colors[cur]) { const key = cur < nb ? cur + '|' + nb : nb + '|' + cur; if (!seen[key]) { seen[key] = true; conflicts.push(key); } } } }
      conflicts.sort();
      return { nodes: [...reached].sort(), colors, conflicts };
    };
    const hitIds = [...svg.querySelectorAll('[data-sb-candidate-hit]')].map((el) => el.getAttribute('data-sb-candidate-hit'));
    const strongNodes = new Set([...adj.keys()]);
    return {
      allNodes: [...adj.keys()].sort(),
      blue: bfs('r1c4:3', 'blue', 'orange'),
      green: bfs('r3c1:7', 'green', 'magenta'),
      hits: hitIds,
      nonStrong: hitIds.find((id) => !strongNodes.has(id)) || '',
    };
  })()`)
  const twoFillOf = { blue: '#86c2f6', orange: '#f7b96b', green: '#89d4ac', magenta: '#f2a0d2', purple: '#b59bf0', yellow: '#f1dd7d' }
  const twoRead = async () => evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]'); const fb = fig.querySelector('[data-sb-tag-feedback]');
    const boxes = [...svg.querySelectorAll('[data-sb-cand-box]')].map((el) => ({ id: el.getAttribute('data-sb-cand-box'), color: el.getAttribute('data-sb-cand-box-color'), fill: el.getAttribute('fill'), stroke: el.getAttribute('stroke'), net: el.getAttribute('data-sb-two-net') || '' })).sort((a, b) => a.id.localeCompare(b.id));
    const glyphs = [...svg.querySelectorAll('[data-sb-cand-color]')].map((el) => ({ id: el.getAttribute('data-sb-candidate'), color: el.getAttribute('data-sb-cand-color'), fill: el.getAttribute('fill'), weight: el.getAttribute('font-weight'), net: el.getAttribute('data-sb-two-net') || '' })).sort((a, b) => a.id.localeCompare(b.id));
    const presets = [...fig.querySelectorAll('[data-sb-two-preset]')].map((el) => ({ id: el.getAttribute('data-sb-two-preset'), start: el.getAttribute('data-sb-two-start'), pressed: el.getAttribute('aria-pressed'), hidden: el.getAttribute('data-sb-two-hidden'), active: el.getAttribute('data-sb-two-active'), text: el.textContent }));
    return {
      boxes, glyphs, presets,
      options: tb ? [...tb.querySelectorAll('[data-sb-option]')].map((el) => el.getAttribute('data-sb-option')) : [],
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      clearPresent: Boolean(tb && tb.querySelector('[data-sb-option="two:clear"]')),
      candClearDisabled: (tb && tb.querySelector('[data-sb-option="candcolor:clear"]')) ? tb.querySelector('[data-sb-option="candcolor:clear"]').disabled : null,
      biPressed: (fig.querySelector('[data-sb-bilocal-toggle]') || {}).getAttribute ? fig.querySelector('[data-sb-bilocal-toggle]').getAttribute('aria-pressed') : null,
      note: (tb && tb.querySelector('[data-sb-toolbar-note]')) ? tb.querySelector('[data-sb-toolbar-note]').textContent : '',
      feedback: fb ? fb.textContent : '',
      selected: [...fig.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('data-sb-selection-cell')).sort(),
      highlights: svg.querySelectorAll('[data-sb-highlight]').length,
      hlValues: svg.querySelectorAll('[data-sb-highlight="value"]').length, hlRings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
    };
  })()`)
  const clickPreset = async (id) => { await clickSel('[data-sb-two-preset="' + id + '"]', 'figure'); await sleep2(160) }
  const clickCand = async (id) => { await clickSel('[data-sb-candidate-hit="' + id + '"]', 'figure'); await sleep2(240) }
  // selection r3c2 (from the 双值 auto check) keeps the card toolbar open; candidate taps
  // stop propagation and do not change the selected cell.
  await clickSel('[data-sb-tool="two"]', 'figure'); await sleep2(220)
  const twoEmpty = await twoRead()
  await clickPreset('green-magenta')
  const twoGreenSel = await twoRead()
  await clickPreset('blue-orange')
  await clickCand('r1c4:3')
  const twoOne = await twoRead()
  // highlight independence: H+4 stays while switching back to 双色; then H+0 clears only highlight/selection
  await pressKey('h'); await sleep2(160)
  await pressKey('4'); await sleep2(220)
  const twoHl = await twoRead()
  await clickSel('[data-sb-tool="two"]', 'figure'); await sleep2(180)
  const twoAfterHl = await twoRead()
  await clickSel('[data-sb-tool="highlight"]', 'figure'); await sleep2(120)
  await pressKey('0'); await sleep2(160)
  await clickCell('r3c2', 'figure'); await sleep2(140)
  await clickSel('[data-sb-tool="two"]', 'figure'); await sleep2(180)
  await clickPreset('green-magenta')
  await clickCand('r3c1:7')
  const twoBoth = await twoRead()
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-strongcolor-760.png')))
  // ---- pair buttons toggle show/hide (no 清除 button): hide a shown NON-active pair ----
  await clickPreset('blue-orange')
  const twoHideOne = await twoRead()
  await clickPreset('blue-orange')
  const twoShowAgain = await twoRead()
  // hide the ACTIVE pair: active selection clears, other shown pair stays; clicking it again shows + re-selects
  await clickPreset('blue-orange')
  const twoHideActive = await twoRead()
  await clickPreset('blue-orange')
  const twoShowActive = await twoRead()
  // hide/show the other pair (green-magenta) and make it active for the reactive + cancel checks
  await clickPreset('green-magenta')
  const twoHideOther = await twoRead()
  await clickPreset('green-magenta')
  const twoActiveGreen = await twoRead()
  // reactive: remove candidate 7 from r3c2 → the green/magenta network (start r3c1:7) breaks;
  // blue/orange (r1c4:3) stays; start stays visible as "无强关系"; candidate back → network returns.
  await clickSel('[data-sb-tool="candidate"]', 'figure'); await sleep2(160)
  await clickCell('r3c2', 'figure'); await sleep2(160)
  const cand7BeforeTwo = await evalAsync(cdp, `(() => { const b = document.querySelector('figure [data-sb-option="candidate:7"]'); return b ? { pressed: b.getAttribute('aria-pressed'), disabled: Boolean(b.disabled) } : null })()`)
  await clickSel('[data-sb-option="candidate:7"]', 'figure'); await sleep2(320)
  await clickSel('[data-sb-tool="two"]', 'figure'); await sleep2(200)
  const twoAfterOff = await twoRead()
  await clickSel('[data-sb-tool="candidate"]', 'figure'); await sleep2(140)
  await clickCell('r3c2', 'figure'); await sleep2(140)
  await clickSel('[data-sb-option="candidate:7"]', 'figure'); await sleep2(320)
  await clickSel('[data-sb-tool="two"]', 'figure'); await sleep2(200)
  const twoAfterOn = await twoRead()
  // invalid start: click a candidate that is in no strong relation → feedback, no start change, no boxes
  await clickCand(twoInfo.nonStrong)
  const twoBad = await twoRead()
  // cancel ONE network by clicking its start candidate again (active green-magenta); blue/orange stays
  await clickCand('r3c1:7')
  const twoRemovedOne = await twoRead()
  // re-add it, then hide with start retained and show again
  await clickCand('r3c1:7')
  const twoAgain = await twoRead()
  await clickPreset('green-magenta')
  const twoHideStart = await twoRead()
  await clickPreset('green-magenta')
  const twoRestored = await twoRead()
  // ---- 候选色 K「清除」= clear ONLY candidate-number colours (non-white candColors) ----
  // 双值 white boxes and 双色 nets (twoNets / hidden flags / 双值 auto-follow) must survive it.
  // Enable 双值 auto while both nets are shown: whites r3c1:7/r3c2:7 are covered by the
  // green/magenta net, so K sees 2 whites + 2 nets but no manual colour → 清除 disabled.
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(300)
  const twoWithBi = await twoRead()
  await clickSel('[data-sb-tool="candcolor"]', 'figure'); await sleep2(200)
  const twoKOnlyBi = await twoRead()
  // paint a manual blue candidate (r2c1:4): now a non-white colour exists → 清除 enabled
  await clickSel('[data-sb-option="candcolor:blue"]', 'figure'); await sleep2(100)
  await clickSel('[data-sb-candidate-hit="r2c1:4"]', 'figure'); await sleep2(220)
  const twoKManual = await twoRead()
  await clickSel('[data-sb-option="candcolor:clear"]', 'figure'); await sleep2(320)
  const twoKCleared = await twoRead()
  // back to 双色: both nets + 双值 auto still on; hide green/magenta → preserved white boxes show
  await clickSel('[data-sb-tool="two"]', 'figure'); await sleep2(220)
  const twoAfterKClear = await twoRead()
  await clickPreset('green-magenta')
  const twoWhitesShown = await twoRead()
  await clickPreset('green-magenta')
  const twoNetsBack = await twoRead()
  // cleanup: turn 双值 auto off (removes whites), cancel both nets via their start candidates
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(240)
  await clickCand('r3c1:7')
  await clickPreset('blue-orange')
  await clickPreset('blue-orange')
  await clickCand('r1c4:3')
  const twoFinal = await twoRead()
  {
    const errs = []
    const planBlue = twoInfo.blue
    const planGreen = twoInfo.green
    const twoIds = (read) => read.boxes.filter((b) => b.net).map((b) => b.id)
    const netBoxes = (read, net) => read.boxes.filter((b) => b.net === net)
    const presetsOf = (read) => read.presets.map((p) => [p.id, p.start, p.pressed, p.hidden, p.active])
    classicAssert(errs, planBlue.nodes.length === 2 && planBlue.nodes.indexOf('r1c4:3') >= 0 && planBlue.nodes.indexOf('r1c4:6') >= 0, 'r1c4:3 start network = bivalue r1c4 {3,6} only, got ' + JSON.stringify(planBlue.nodes))
    classicAssert(errs, planGreen.nodes.length === 2 && planGreen.nodes.indexOf('r3c1:7') >= 0 && planGreen.nodes.indexOf('r3c2:7') >= 0, 'r3c1:7 start network = {r3c1:7,r3c2:7} only, got ' + JSON.stringify(planGreen.nodes))
    classicAssert(errs, Boolean(twoInfo.nonStrong), 'there is a candidate outside the strong graph for the invalid-start check, got ' + JSON.stringify(twoInfo.nonStrong))
    // empty tab: 3 preset pair buttons only, no 清除; default selected blue-orange (unset, not pressed)
    classicAssert(errs, twoEmpty.activeTab === 'two' && JSON.stringify(twoEmpty.options) === JSON.stringify(['two:pair:blue-orange', 'two:pair:green-magenta', 'two:pair:purple-yellow']) && twoEmpty.clearPresent === false, '双色 is its own tab: exactly the 3 preset pairs, NO 清除 button, got ' + JSON.stringify({ tab: twoEmpty.activeTab, opts: twoEmpty.options, clear: twoEmpty.clearPresent }))
    classicAssert(errs, JSON.stringify(presetsOf(twoEmpty)) === JSON.stringify([['blue-orange', '', 'false', 'false', 'true'], ['green-magenta', '', 'false', 'false', 'false'], ['purple-yellow', '', 'false', 'false', 'false']]) && twoEmpty.boxes.length === 0, 'empty 双色: no starts/boxes; first pair selected but not pressed (nothing shown), got ' + JSON.stringify(presetsOf(twoEmpty)))
    classicAssert(errs, /双色 · 蓝\/橙：未设起点/.test(twoEmpty.note || '') && /点盘面候选数/.test(twoEmpty.note || '') && /再点该颜色对可隐藏/.test(twoEmpty.note || ''), 'empty 双色 note explains the selected unset pair + candidate-start/toggle workflow, got ' + JSON.stringify(twoEmpty.note))
    classicAssert(errs, (twoGreenSel.presets.find((p) => p.id === 'green-magenta') || {}).active === 'true' && (twoGreenSel.presets.find((p) => p.id === 'green-magenta') || {}).pressed === 'false' && /双色 · 绿\/品红：未设起点/.test(twoGreenSel.note || '') && twoGreenSel.boxes.length === 0, 'clicking an unset pair selects it for editing (not pressed; no network yet), got ' + JSON.stringify({ presets: presetsOf(twoGreenSel), note: twoGreenSel.note }))
    // one network
    classicAssert(errs, JSON.stringify(twoOne.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'blue-orange'])) && twoOne.boxes.every((b) => b.fill === twoFillOf[b.color]), 'start r1c4:3 colours ONLY the blue/orange network (r3c1/r3c2 unboxed), got ' + JSON.stringify(twoOne.boxes.map((b) => [b.id, b.color, b.net])))
    classicAssert(errs, JSON.stringify(presetsOf(twoOne)) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'true'], ['green-magenta', '', 'false', 'false', 'false'], ['purple-yellow', '', 'false', 'false', 'false']]), 'blue/orange pair pressed+active with start r1c4:3; unset pairs off, got ' + JSON.stringify(presetsOf(twoOne)))
    classicAssert(errs, twoOne.glyphs.every((g) => g.fill === '#16202c' && g.weight === '800' && g.net === 'blue-orange') && twoOne.glyphs.length === 2, 'network glyphs use dark ink + 800 + data-sb-two-net, got ' + JSON.stringify(twoOne.glyphs))
    classicAssert(errs, /双色 · 蓝\/橙/.test(twoOne.note || '') && /起点 r1c4:3/.test(twoOne.note || '') && /蓝 1 \/ 橙 1/.test(twoOne.note || '') && /自|起点 r1c4:3/.test(twoOne.feedback || '') && /蓝 1/.test(twoOne.feedback || '') && /橙 1/.test(twoOne.feedback || ''), 'note/feedback name the preset, start candidate and A/B counts, got ' + JSON.stringify({ note: twoOne.note, feedback: twoOne.feedback }))
    classicAssert(errs, JSON.stringify(twoOne.selected) === JSON.stringify(['r3c2']) && twoOne.highlights === 0, 'candidate-start tap keeps the existing cell selection and adds no highlight nodes, got ' + JSON.stringify({ sel: twoOne.selected, hl: twoOne.highlights }))
    // highlight independence
    classicAssert(errs, twoHl.activeTab === 'highlight' && twoHl.hlValues === 4 && twoHl.hlRings === 4 && twoHl.boxes.length === 2 && twoHl.boxes.every((b) => b.net === 'blue-orange'), '高亮 4 keeps the 2 network boxes (independent from 高亮), got ' + JSON.stringify({ boxes: twoHl.boxes.length, hl: twoHl.hlValues, tab: twoHl.activeTab }))
    classicAssert(errs, twoAfterHl.activeTab === 'two' && twoAfterHl.boxes.length === 2 && twoAfterHl.presets.find((p) => p.id === 'blue-orange').start === 'r1c4:3' && twoAfterHl.hlValues === 4, 'switching 高亮 4 → 双色 keeps both the network/start and the highlight, got ' + JSON.stringify({ tab: twoAfterHl.activeTab, boxes: twoAfterHl.boxes.length, presets: presetsOf(twoAfterHl), hl: twoAfterHl.hlValues }))
    // two networks (blue/orange + green/magenta) coexist
    const bothExpect = planBlue.nodes.map((id) => [id, planBlue.colors[id], 'blue-orange']).concat(planGreen.nodes.map((id) => [id, planGreen.colors[id], 'green-magenta'])).sort((a, b) => a[0].localeCompare(b[0]))
    classicAssert(errs, JSON.stringify(twoBoth.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect), 'two presets → two networks at once (blue/orange from r1c4:3 + green/magenta from r3c1:7), got ' + JSON.stringify(twoBoth.boxes.map((b) => [b.id, b.color, b.net])))
    classicAssert(errs, JSON.stringify(presetsOf(twoBoth)) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'false'], ['green-magenta', 'r3c1:7', 'true', 'false', 'true'], ['purple-yellow', '', 'false', 'false', 'false']]), 'both started pairs pressed (shown); green-magenta is the active pair, got ' + JSON.stringify(presetsOf(twoBoth)))
    classicAssert(errs, netBoxes(twoBoth, 'blue-orange').length === 2 && netBoxes(twoBoth, 'green-magenta').length === 2 && twoBoth.boxes.every((b) => b.fill === twoFillOf[b.color]), 'both networks render with their own pair fills (blue/orange + green/magenta), got ' + JSON.stringify(twoBoth.boxes))
    classicAssert(errs, /双色 · 绿\/品红/.test(twoBoth.note || '') && /起点 r3c1:7/.test(twoBoth.note || '') && /绿 1 \/ 品红 1/.test(twoBoth.note || '') && /起点 r3c1:7/.test(twoBoth.feedback || '') && /绿 1/.test(twoBoth.feedback || '') && /品红 1/.test(twoBoth.feedback || ''), 'selected-pair note/feedback name green/magenta + r3c1:7 + counts, got ' + JSON.stringify({ note: twoBoth.note, feedback: twoBoth.feedback }))
    // ---- toggle show/hide via pair buttons ----
    classicAssert(errs, JSON.stringify(twoHideOne.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planGreen.nodes.map((id) => [id, planGreen.colors[id], 'green-magenta'])) && twoHideOne.presets.find((p) => p.id === 'blue-orange').start === 'r1c4:3' && twoHideOne.presets.find((p) => p.id === 'blue-orange').hidden === 'true' && twoHideOne.presets.find((p) => p.id === 'blue-orange').pressed === 'false', 'clicking a shown non-active pair hides ONLY its network; start r1c4:3 is retained, got ' + JSON.stringify({ boxes: twoHideOne.boxes.map((b) => [b.id, b.net]), presets: presetsOf(twoHideOne) }))
    classicAssert(errs, /已隐藏「蓝\/橙」双色网/.test(twoHideOne.feedback || '') && /起点 r1c4:3 保留/.test(twoHideOne.feedback || '') && /已隐藏 1 个颜色对/.test(twoHideOne.note || '') && /点颜色对重新显示/.test(twoHideOne.note || '') && JSON.stringify(twoHideOne.selected) === JSON.stringify(['r3c2']), 'feedback/note explain the hide + retained start; selection untouched, got ' + JSON.stringify({ fb: twoHideOne.feedback, note: twoHideOne.note }))
    classicAssert(errs, JSON.stringify(twoShowAgain.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && JSON.stringify(presetsOf(twoShowAgain)) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'true'], ['green-magenta', 'r3c1:7', 'true', 'false', 'false'], ['purple-yellow', '', 'false', 'false', 'false']]) && /已显示「蓝\/橙」双色网/.test(twoShowAgain.feedback || ''), 'clicking the hidden pair again shows the same network (start retained) and makes it active, got ' + JSON.stringify({ presets: presetsOf(twoShowAgain), fb: twoShowAgain.feedback }))
    classicAssert(errs, JSON.stringify(twoHideActive.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planGreen.nodes.map((id) => [id, planGreen.colors[id], 'green-magenta'])) && JSON.stringify(presetsOf(twoHideActive)) === JSON.stringify([['blue-orange', 'r1c4:3', 'false', 'true', 'false'], ['green-magenta', 'r3c1:7', 'true', 'false', 'false'], ['purple-yellow', '', 'false', 'false', 'false']]) && /点颜色对切换显示\/隐藏/.test(twoHideActive.note || ''), 'hiding the ACTIVE pair clears the active selection while the other network stays shown; note falls back to the toggle hint, got ' + JSON.stringify({ presets: presetsOf(twoHideActive), note: twoHideActive.note }))
    classicAssert(errs, JSON.stringify(twoShowActive.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && twoShowActive.presets.find((p) => p.id === 'blue-orange').active === 'true' && twoShowActive.presets.find((p) => p.id === 'blue-orange').pressed === 'true' && /双色 · 蓝\/橙/.test(twoShowActive.note || ''), 'showing a hidden pair makes it active again (candidate taps edit it); both nets shown, got ' + JSON.stringify({ presets: presetsOf(twoShowActive), note: twoShowActive.note }))
    classicAssert(errs, JSON.stringify(twoHideOther.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'blue-orange'])) && twoHideOther.presets.find((p) => p.id === 'green-magenta').pressed === 'false' && twoHideOther.presets.find((p) => p.id === 'green-magenta').start === 'r3c1:7' && twoHideOther.presets.find((p) => p.id === 'blue-orange').active === 'true', 'hide/show also toggles the other pair (green/magenta hidden keeps start; active stays blue/orange), got ' + JSON.stringify(presetsOf(twoHideOther)))
    classicAssert(errs, JSON.stringify(twoActiveGreen.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && twoActiveGreen.presets.find((p) => p.id === 'green-magenta').active === 'true' && twoActiveGreen.presets.find((p) => p.id === 'green-magenta').pressed === 'true', 'showing green/magenta again restores its network and selects it, got ' + JSON.stringify(presetsOf(twoActiveGreen)))
    // reactive: candidate change breaks only green/magenta; start stays; restore brings it back
    classicAssert(errs, cand7BeforeTwo && cand7BeforeTwo.pressed === 'true' && cand7BeforeTwo.disabled === false, 'r3c2 has candidate 7 pressed before toggling it off, got ' + JSON.stringify(cand7BeforeTwo))
    classicAssert(errs, JSON.stringify(twoAfterOff.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'blue-orange'])) && JSON.stringify(presetsOf(twoAfterOff)) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'false'], ['green-magenta', 'r3c1:7', 'true', 'false', 'true'], ['purple-yellow', '', 'false', 'false', 'false']]), 'candidate change recomputes networks: green/magenta boxes vanish, blue/orange stays, start r3c1:7 stays recorded + pressed (shown intent), got ' + JSON.stringify({ boxes: twoAfterOff.boxes.map((b) => [b.id, b.color, b.net]), presets: presetsOf(twoAfterOff) }))
    classicAssert(errs, /双色 · 绿\/品红/.test(twoAfterOff.note || '') && /不在强关系网中/.test(twoAfterOff.note || '') && /网络暂不显示/.test(twoAfterOff.note || '') && /再点 r3c1:7 取消/.test(twoAfterOff.note || ''), 'note explains the stale start is currently hidden and how to cancel it, got ' + JSON.stringify(twoAfterOff.note))
    classicAssert(errs, JSON.stringify(twoAfterOn.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && /绿 1 \/ 品红 1/.test(twoAfterOn.note || ''), 'candidate 7 back → green/magenta network returns automatically, got ' + JSON.stringify(twoAfterOn.boxes.map((b) => [b.id, b.color, b.net])))
    // invalid start rejected
    classicAssert(errs, JSON.stringify(presetsOf(twoBad)) === JSON.stringify(presetsOf(twoAfterOn)) && JSON.stringify(twoBad.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(twoAfterOn.boxes.map((b) => [b.id, b.color, b.net])) && /不在强关系网中/.test(twoBad.feedback || '') && /未设置起点/.test(twoBad.feedback || ''), 'candidate outside the strong graph (' + twoInfo.nonStrong + ') is rejected: no start change, no boxes, feedback explains, got ' + JSON.stringify({ feedback: twoBad.feedback, presets: presetsOf(twoBad) }))
    // cancel one network by clicking its start candidate again
    classicAssert(errs, JSON.stringify(twoRemovedOne.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'blue-orange'])) && JSON.stringify(presetsOf(twoRemovedOne)) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'false'], ['green-magenta', '', 'false', 'false', 'true'], ['purple-yellow', '', 'false', 'false', 'false']]) && /已取消「绿\/品红」双色网/.test(twoRemovedOne.feedback || '') && /双色 · 绿\/品红：未设起点/.test(twoRemovedOne.note || ''), 'clicking the same start candidate (r3c1:7) cancels only the green/magenta network; blue/orange stays; pair stays selected unset, got ' + JSON.stringify({ boxes: twoRemovedOne.boxes.map((b) => [b.id, b.net]), presets: presetsOf(twoRemovedOne), feedback: twoRemovedOne.feedback }))
    classicAssert(errs, JSON.stringify(twoAgain.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && twoAgain.presets.find((p) => p.id === 'green-magenta').start === 'r3c1:7' && twoAgain.presets.find((p) => p.id === 'green-magenta').pressed === 'true', 'clicking r3c1:7 again re-creates the green/magenta network on the selected pair, got ' + JSON.stringify({ presets: presetsOf(twoAgain), boxes: twoAgain.boxes.map((b) => [b.id, b.net]) }))
    // hide with start retained, show restores it
    classicAssert(errs, JSON.stringify(twoHideStart.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'blue-orange'])) && JSON.stringify(presetsOf(twoHideStart)) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'false'], ['green-magenta', 'r3c1:7', 'false', 'true', 'false'], ['purple-yellow', '', 'false', 'false', 'false']]) && /已隐藏「绿\/品红」/.test(twoHideStart.feedback || ''), 'hiding a pair hides its network but retains its start (r3c1:7); blue/orange stays, got ' + JSON.stringify({ presets: presetsOf(twoHideStart), feedback: twoHideStart.feedback }))
    classicAssert(errs, JSON.stringify(twoRestored.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && JSON.stringify(presetsOf(twoRestored)) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'false'], ['green-magenta', 'r3c1:7', 'true', 'false', 'true'], ['purple-yellow', '', 'false', 'false', 'false']]) && /已显示「绿\/品红」/.test(twoRestored.feedback || ''), 'clicking the hidden pair again restores its network with the retained start and selects it, got ' + JSON.stringify({ presets: presetsOf(twoRestored), feedback: twoRestored.feedback }))
    // ---- 候选色 K 清除 = clear ONLY candidate-number colours; 双值 whites + 双色 nets stay ----
    const bothIds = JSON.stringify(bothExpect)
    classicAssert(errs, twoWithBi.activeTab === 'two' && twoWithBi.biPressed === 'true' && /已开启双值格自动白框/.test(twoWithBi.feedback || '') && /2 个候选 white/.test(twoWithBi.feedback || '') && JSON.stringify(twoWithBi.boxes.map((b) => [b.id, b.color, b.net])) === bothIds, '双值 auto enabled with both nets shown: 2 white candidates (r3c1:7/r3c2:7, covered by the green/magenta net) + 4 net boxes; feedback says 2 个候选 white, got ' + JSON.stringify({ bi: twoWithBi.biPressed, fb: twoWithBi.feedback, boxes: twoWithBi.boxes.map((b) => [b.id, b.color, b.net]) }))
    classicAssert(errs, twoKOnlyBi.activeTab === 'candcolor' && twoKOnlyBi.biPressed === 'true' && twoKOnlyBi.candClearDisabled === true && /清除只清候选色/.test(twoKOnlyBi.note || '') && /双值白框\/双色网保留/.test(twoKOnlyBi.note || '') && /双色网 2 个不受影响/.test(twoKOnlyBi.note || '') && JSON.stringify(twoKOnlyBi.boxes.map((b) => [b.id, b.color, b.net])) === bothIds && /双值格自动/.test(twoKOnlyBi.note || ''), '候选色 K with ONLY 2 white 双值 boxes + 2 双色 nets: 清除 DISABLED (must not clear 双值/双色); note says 清除 only clears candidate colours and 2 双色网 unaffected, got ' + JSON.stringify({ clear: twoKOnlyBi.candClearDisabled, note: twoKOnlyBi.note, boxes: twoKOnlyBi.boxes.map((b) => [b.id, b.color]) }))
    classicAssert(errs, twoKManual.activeTab === 'candcolor' && twoKManual.biPressed === 'true' && twoKManual.candClearDisabled === false && twoKManual.boxes.some((b) => b.id === 'r2c1:4' && b.color === 'blue') && netBoxes(twoKManual, 'blue-orange').length === 2 && netBoxes(twoKManual, 'green-magenta').length === 2 && /3 个候选色/.test(twoKManual.note || '') && /候选 r2c1:4 → 蓝色/.test(twoKManual.feedback || ''), 'manual blue r2c1:4 on top of whites+nets → 清除 enabled (only the manual colour is clearable); 3 个候选色 in note, got ' + JSON.stringify({ clear: twoKManual.candClearDisabled, note: twoKManual.note, feedback: twoKManual.feedback, boxes: twoKManual.boxes.map((b) => [b.id, b.color]) }))
    classicAssert(errs, twoKCleared.activeTab === 'candcolor' && twoKCleared.biPressed === 'true' && twoKCleared.candClearDisabled === true && !twoKCleared.boxes.some((b) => b.id === 'r2c1:4') && netBoxes(twoKCleared, 'blue-orange').length === 2 && netBoxes(twoKCleared, 'green-magenta').length === 2 && /已清除 1 个候选色/.test(twoKCleared.feedback || '') && /双值白框与双色网保留/.test(twoKCleared.feedback || '') && /2 个候选色/.test(twoKCleared.note || ''), 'K 清除 removes ONLY the manual blue r2c1:4: 2 双色 nets stay, 双值 auto stays ON (biPressed=true), 2 white boxes stay in candColors, 清除 disables itself; feedback says 已清除 1 个候选色（双值白框与双色网保留）, got ' + JSON.stringify({ boxes: twoKCleared.boxes.map((b) => [b.id, b.color, b.net]), bi: twoKCleared.biPressed, clear: twoKCleared.candClearDisabled, feedback: twoKCleared.feedback, note: twoKCleared.note }))
    classicAssert(errs, twoAfterKClear.activeTab === 'two' && twoAfterKClear.biPressed === 'true' && JSON.stringify(twoAfterKClear.boxes.map((b) => [b.id, b.color, b.net])) === bothIds && JSON.stringify(twoAfterKClear.presets.map((p) => [p.id, p.start, p.pressed, p.hidden])) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false'], ['green-magenta', 'r3c1:7', 'true', 'false'], ['purple-yellow', '', 'false', 'false']]), 'after K 清除 both 双色 nets (starts + shown) and 双值 auto are intact, got ' + JSON.stringify({ presets: presetsOf(twoAfterKClear), boxes: twoAfterKClear.boxes.map((b) => [b.id, b.net]), bi: twoAfterKClear.biPressed }))
    // hiding the green/magenta net reveals the PRESERVED white boxes (r3c1:7 / r3c2:7) next to the blue/orange net
    const whitesShownIds = twoWhitesShown.boxes.filter((b) => b.color === 'white').map((b) => b.id).sort()
    classicAssert(errs, JSON.stringify(whitesShownIds) === JSON.stringify(['r3c1:7', 'r3c2:7']) && netBoxes(twoWhitesShown, 'blue-orange').length === 2 && twoWhitesShown.boxes.every((b) => b.color === 'white' || b.net === 'blue-orange') && twoWhitesShown.biPressed === 'true' && JSON.stringify(twoWhitesShown.presets.map((p) => [p.id, p.start, p.pressed, p.hidden, p.active])) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'false'], ['green-magenta', 'r3c1:7', 'false', 'true', 'false'], ['purple-yellow', '', 'false', 'false', 'false']]) && /已隐藏 1 个颜色对/.test(twoWhitesShown.note || ''), 'hiding green/magenta (start r3c1:7 kept) reveals the preserved 双值 white boxes r3c1:7/r3c2:7 + blue/orange net; green/magenta hidden+pressed=false+active=false, got ' + JSON.stringify({ boxes: twoWhitesShown.boxes.map((b) => [b.id, b.color, b.net]), presets: presetsOf(twoWhitesShown), note: twoWhitesShown.note }))
    classicAssert(errs, twoNetsBack.biPressed === 'true' && JSON.stringify(twoNetsBack.boxes.map((b) => [b.id, b.color, b.net])) === bothIds && JSON.stringify(presetsOf(twoNetsBack)) === JSON.stringify([['blue-orange', 'r1c4:3', 'true', 'false', 'false'], ['green-magenta', 'r3c1:7', 'true', 'false', 'true'], ['purple-yellow', '', 'false', 'false', 'false']]), 'showing green/magenta again overlays its net over the preserved whites; both nets shown, green/magenta active, got ' + JSON.stringify({ presets: presetsOf(twoNetsBack), boxes: twoNetsBack.boxes.map((b) => [b.id, b.color, b.net]) }))
    classicAssert(errs, twoFinal.activeTab === 'two' && twoFinal.boxes.length === 0 && twoFinal.glyphs.length === 0 && twoFinal.biPressed === 'false' && twoFinal.clearPresent === false && JSON.stringify(twoFinal.presets.map((p) => [p.id, p.start, p.pressed, p.hidden])) === JSON.stringify([['blue-orange', '', 'false', 'false'], ['green-magenta', '', 'false', 'false'], ['purple-yellow', '', 'false', 'false']]) && twoFinal.options.length === 3 && /双色 · 蓝\/橙：未设起点/.test(twoFinal.note || ''), 'cleanup: 双值 auto off (whites removed) + both nets cancelled via their start candidates; no boxes, no starts, no 清除 button in 双色, got ' + JSON.stringify({ presets: presetsOf(twoFinal), bi: twoFinal.biPressed, boxes: twoFinal.boxes.length, note: twoFinal.note }))
    add('classic 双色: 独立页签（T）— 3 个高对比预设颜色对（蓝/橙、绿/品红、紫/黄），各配 1 个候选数起点；点颜色对切换该网显示/隐藏（隐藏保留起点，再点恢复；无清除按钮），再点同候选取消该网；多网并存、网内覆盖/网外保留；盘面变化自动重算（失强关系网隐藏、恢复自动回来）；与高亮独立；候选色 K 的「清除」只清候选色，保留双色网与双值白框（并保持双值自动开启）', errs.length === 0, '3 preset pairs, no 清除; one net 2 boxes; two nets 4 boxes (blue/orange + green/magenta); pair click hides/shows (start kept; active cleared when its own pair hidden; re-click shows+selects); cancel via same start; reactive stale start hides/returns; invalid start rejected; independent from 高亮 4; K 清除 disabled with only whites+nets, enabled with manual blue, removes only the manual colour, keeps both nets + 2 whites + auto-follow; hidden net reveals preserved whites', errs)
  }
  // 多选: toggle on, tap two cells, batch paint both, then drag a rectangle and exit multi
  await pressKey('Escape'); await sleep2(100)
  await clickSel('[data-sb-multi-toggle]', 'figure'); await sleep2(120)
  const multiOn = await evalAsync(cdp, `(() => { const b = document.querySelector('figure [data-sb-multi-toggle]'); return { pressed: b ? b.getAttribute('aria-pressed') : null, label: b ? b.textContent : null } })()`)
  await clickCell('r2c1', 'figure'); await clickCell('r2c2', 'figure'); await sleep2(150)
  const multiSel = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); const sel = [...fig.querySelectorAll('[data-sb-selection]')].map((el) => el.getAttribute('data-sb-selection-cell')).sort(); const cnt = fig.querySelector('[data-sb-selected-count]'); return { cells: sel, count: cnt ? cnt.textContent : null, multi: (fig.querySelector('[data-sb-selected]') || {}).getAttribute ? fig.querySelector('[data-sb-selected]').getAttribute('data-sb-multi-selection') : null } })()`)
  await pressKey('e'); await sleep2(100)
  await clickSel('[data-sb-option="color:g"]', 'figure'); await sleep2(170)
  const multiPaint = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); const f = (cell) => { const el = fig.querySelector('[data-cell="' + cell + '"]'); return el ? el.getAttribute('fill') : null }; return { r2c1: f('r2c1'), r2c2: f('r2c2') } })()`)
  const dragSel = await evalAsync(cdp, `(async () => {
    const fig = document.querySelector('figure');
    const a = fig.querySelector('[data-cell="r1c1"]'); const b = fig.querySelector('[data-cell="r1c3"]');
    if (!a || !b) return { error: 'missing cells' };
    const ra = a.getBoundingClientRect(); const rb = b.getBoundingClientRect();
    const sx = ra.left + ra.width / 2; const sy = ra.top + ra.height / 2; const ex = rb.left + rb.width / 2; const ey = rb.top + rb.height / 2;
    a.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: sx, clientY: sy, pointerId: 41, button: 0, pointerType: 'mouse', isPrimary: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: ex, clientY: ey, pointerId: 41, pointerType: 'mouse', isPrimary: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: ex, clientY: ey, pointerId: 41, button: 0, pointerType: 'mouse', isPrimary: true }));
    await new Promise((r) => setTimeout(r, 460));
    const fig2 = document.querySelector('figure');
    const sel = [...fig2.querySelectorAll('[data-sb-selection]')].map((el) => el.getAttribute('data-sb-selection-cell')).sort();
    return { cells: sel, count: (fig2.querySelector('[data-sb-selected-count]') || {}).textContent || null };
  })()`)
  await clickSel('[data-sb-multi-toggle]', 'figure'); await sleep2(120)
  const multiOff = await evalAsync(cdp, `(() => { const b = document.querySelector('figure [data-sb-multi-toggle]'); return { pressed: b ? b.getAttribute('aria-pressed') : null } })()`)
  {
    const errs = []
    classicAssert(errs, multiOn.pressed === 'true' && multiOn.label === '多选', '多选 toggle on, got ' + JSON.stringify(multiOn))
    classicAssert(errs, JSON.stringify(multiSel.cells) === JSON.stringify(['r2c1', 'r2c2']) && String(multiSel.count || '').includes('2 格'), 'tapping two cells in 多选 selects both, got ' + JSON.stringify(multiSel))
    classicAssert(errs, multiPaint.r2c1 === '#89d4ac' && multiPaint.r2c2 === '#89d4ac', '着色 swatch paints BOTH selected cells, got ' + JSON.stringify(multiPaint))
    classicAssert(errs, JSON.stringify(dragSel.cells) === JSON.stringify(['r1c1', 'r1c2', 'r1c3']), 'drag r1c1→r1c3 selects the 3-cell rectangle, got ' + JSON.stringify(dragSel))
    classicAssert(errs, multiOff.pressed === 'false', 'clicking 多选 again turns multi off, got ' + JSON.stringify(multiOff))
    add('classic 多选: toggle on → tap r2c1+r2c2 → 着色 paints both → drag r1c1→r1c3 selects 3-cell rectangle → toggle off', errs.length === 0, 'selected 2; both #89d4ac; drag 3 cells; pressed false', errs)
  }
  await pressKey('Escape'); await sleep2(120)

  // --- focus-loss persistence: 多选 / 高亮 must survive blur + outside clicks ---
  // 1) Clicking 多选 in WebKit/Safari can blur the figure with relatedTarget=null;
  //    a pointerdown inside the card must make that blur an internal focus move (not
  //    "leaving the editor"), and outside pointerdowns must not clear an active
  //    multi-select or highlight. Plain single-cell selection still clears on outside.
  const focusProbe = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const fig = () => document.querySelector('figure');
    const svg = () => fig().querySelector('svg[data-sb-svg]');
    const state = () => {
      const f = fig();
      const b = f.querySelector('[data-sb-multi-toggle]');
      const sel = f.querySelector('[data-sb-selected]');
      const pressedHl = f.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]');
      return {
        multiPressed: b ? b.getAttribute('aria-pressed') : null,
        multiAttr: f.getAttribute('data-sb-multi-selection'),
        selectedCells: [...f.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('data-sb-selection-cell')).sort(),
        selectedCount: sel ? sel.getAttribute('data-sb-selected-count') : null,
        selectedMulti: sel ? sel.getAttribute('data-sb-multi-selection') : null,
        toolbar: f.querySelectorAll('[data-sb-toolbar]').length,
        activeTab: (f.querySelector('[data-sb-tool][aria-pressed="true"]') || {}).getAttribute ? f.querySelector('[data-sb-tool][aria-pressed="true"]').getAttribute('data-sb-tool') : null,
        pressedHl: pressedHl ? pressedHl.getAttribute('data-sb-option') : null,
        hlValues: [...svg().querySelectorAll('[data-sb-highlight="value"]')].map((e) => e.getAttribute('data-sb-highlight-cell')).sort(),
        hlRings: svg().querySelectorAll('[data-sb-highlight-ring]').length,
        xyCells: [...svg().querySelectorAll('[data-sb-highlight="xy"]')].map((e) => e.getAttribute('data-sb-highlight-cell')).sort(),
        xyRings: [...svg().querySelectorAll('[data-sb-highlight-ring]')].filter((e) => e.getAttribute('data-sb-highlight-xy') === 'true').length,
      };
    };
    const clickCell = async (cell) => {
      const el = fig().querySelector('[data-cell="' + cell + '"]');
      if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      await sleep(120);
    };
    const out = {};
    fig().focus();
    await clickCell('r2c1');
    out.before = state();
    const multiBtn = fig().querySelector('[data-sb-multi-toggle]');
    if (!multiBtn) return { error: 'no multi toggle', before: out.before };
    // Safari-style: pointerdown on the toggle, then the figure blurs with relatedTarget=null before click.
    multiBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 91, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 }));
    fig().blur();
    await sleep(40);
    out.afterSafariBlur = state();
    multiBtn.click();
    await sleep(180);
    out.afterMultiToggle = state();
    // Outside pointerdown while multi + selection active: keep multi, selection, toolbar.
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 92, pointerType: 'mouse', button: 0 }));
    await sleep(160);
    out.afterOutside = state();
    // Still in multi: tapping r2c2 adds it; Escape is the explicit exit.
    await clickCell('r2c2');
    out.afterAdd = state();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    await sleep(160);
    out.afterEscape = state();
    // Control: a plain single EMPTY selection without highlight/multi still clears on blur
    // (proves the blur handler runs; only multi-select/highlight state is sticky).
    await clickCell('r1c3');
    fig().focus();
    fig().blur();
    await sleep(120);
    out.plainBlur = state();
    fig().focus();
    await sleep(120);
    // 2) Highlight: H + 4 → blur and outside click keep highlight + toolbar; 0 clears.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true, cancelable: true }));
    await sleep(80);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '4', code: 'Digit4', bubbles: true, cancelable: true }));
    await sleep(160);
    out.hlBefore = state();
    fig().focus();
    fig().blur();
    await sleep(140);
    out.hlAfterBlur = state();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 93, pointerType: 'mouse', button: 0 }));
    await sleep(160);
    out.hlAfterOutside = state();
    // 3) Auto highlight from selecting filled r1c1=5 survives outside click too (and selection is kept).
    await clickCell('r1c1');
    out.autoBefore = state();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 94, pointerType: 'mouse', button: 0 }));
    await sleep(160);
    out.autoAfterOutside = state();
    // 4) 0 clears highlight + selection and lets the toolbar collapse.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', code: 'Digit0', bubbles: true, cancelable: true }));
    await sleep(160);
    out.afterClear = state();
    // 5) XY highlight is also sticky: H + X → outside pointerdown keeps XY + toolbar; 0 clears.
    fig().focus();
    await sleep(100);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true, cancelable: true }));
    await sleep(80);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', code: 'KeyX', bubbles: true, cancelable: true }));
    await sleep(160);
    out.xyBefore = state();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 95, pointerType: 'mouse', button: 0 }));
    await sleep(160);
    out.xyAfterOutside = state();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', code: 'Digit0', bubbles: true, cancelable: true }));
    await sleep(150);
    out.xyCleared = state();
    // Restore focus so the following key-driven checks start from an open toolbar.
    fig().focus();
    await sleep(80);
    return out;
  })()`)
  const fp = focusProbe || {}
  const fpState = (k) => fp[k] || {}
  {
    const errs = []
    classicAssert(errs, !fp.error, 'focus probe ran, got ' + JSON.stringify(fp.error || fp))
    classicAssert(errs, JSON.stringify(fpState('before').selectedCells) === JSON.stringify(['r2c1']) && fpState('before').multiPressed === 'false', 'probe starts with r2c1 selected, multi off, got ' + JSON.stringify(fp.before))
    classicAssert(errs, JSON.stringify(fpState('afterSafariBlur').selectedCells) === JSON.stringify(['r2c1']) && fpState('afterSafariBlur').toolbar === 1, 'blur(relatedTarget=null) right after pointerdown on 多选 must NOT clear the selection or hide the toolbar, got ' + JSON.stringify(fp.afterSafariBlur))
    classicAssert(errs, fpState('afterMultiToggle').multiPressed === 'true' && fpState('afterMultiToggle').multiAttr === 'true' && JSON.stringify(fpState('afterMultiToggle').selectedCells) === JSON.stringify(['r2c1']) && fpState('afterMultiToggle').toolbar === 1, '多选 toggles on and keeps the existing r2c1 selection even after that blur, got ' + JSON.stringify(fp.afterMultiToggle))
    classicAssert(errs, fpState('afterOutside').multiPressed === 'true' && fpState('afterOutside').multiAttr === 'true' && JSON.stringify(fpState('afterOutside').selectedCells) === JSON.stringify(['r2c1']) && fpState('afterOutside').toolbar === 1, 'outside pointerdown while multi is on must keep multi toggle/selection/toolbar, got ' + JSON.stringify(fp.afterOutside))
    classicAssert(errs, JSON.stringify(fpState('afterAdd').selectedCells) === JSON.stringify(['r2c1', 'r2c2']) && fpState('afterAdd').multiPressed === 'true', 'after focus loss, clicking r2c2 still adds it in multi mode, got ' + JSON.stringify(fp.afterAdd))
    classicAssert(errs, JSON.stringify(fpState('afterEscape').selectedCells) === JSON.stringify([]) && fpState('afterEscape').multiPressed === 'false', 'Escape still explicitly clears selection and exits multi, got ' + JSON.stringify(fp.afterEscape))
    classicAssert(errs, JSON.stringify(fpState('plainBlur').selectedCells) === JSON.stringify([]) && fpState('plainBlur').toolbar === 0, 'control: a plain single empty selection (no highlight/multi) still clears on blur and collapses the toolbar, got ' + JSON.stringify(fp.plainBlur))
    add('classic 多选失焦: 选 r2c1 → 多选（Safari 式 blur(null)）不清选区；点外部后 多选/选区/工具条保持；再加选 r2c2 成功；Escape 才清', errs.length === 0, 'blur keeps r2c1; outside keeps multi+r2c1+toolbar; +r2c2; Escape clears', errs)
  }
  {
    const errs = []
    const isFive = (s) => JSON.stringify(s.hlValues) === JSON.stringify(['r1c1', 'r3c8', 'r9c6']) && s.hlRings === 3
    classicAssert(errs, fpState('hlBefore').activeTab === 'highlight' && fpState('hlBefore').pressedHl === 'highlight:4' && fpState('hlBefore').hlValues.length === 4 && fpState('hlBefore').hlRings === 4, 'H+4 starts with 4 highlighted values + 4 rings, got ' + JSON.stringify(fp.hlBefore))
    classicAssert(errs, fpState('hlAfterBlur').pressedHl === 'highlight:4' && fpState('hlAfterBlur').hlValues.length === 4 && fpState('hlAfterBlur').hlRings === 4 && fpState('hlAfterBlur').toolbar === 1, 'fig.blur() must not clear 高亮 4 or hide the toolbar, got ' + JSON.stringify(fp.hlAfterBlur))
    classicAssert(errs, fpState('hlAfterOutside').pressedHl === 'highlight:4' && fpState('hlAfterOutside').hlValues.length === 4 && fpState('hlAfterOutside').hlRings === 4 && fpState('hlAfterOutside').toolbar === 1, 'outside pointerdown must not clear 高亮 4 or hide the toolbar, got ' + JSON.stringify(fp.hlAfterOutside))
    classicAssert(errs, fpState('autoBefore').pressedHl === 'highlight:5' && isFive(fpState('autoBefore')) && fpState('autoBefore').selectedCells.join(',') === 'r1c1', 'selecting filled r1c1=5 auto-highlights 3 fives, got ' + JSON.stringify(fp.autoBefore))
    classicAssert(errs, fpState('autoAfterOutside').pressedHl === 'highlight:5' && isFive(fpState('autoAfterOutside')) && fpState('autoAfterOutside').toolbar === 1 && fpState('autoAfterOutside').selectedCells.join(',') === 'r1c1', 'auto highlight 5 + r1c1 selection + toolbar survive an outside click, got ' + JSON.stringify(fp.autoAfterOutside))
    classicAssert(errs, fpState('afterClear').hlValues.length === 0 && fpState('afterClear').hlRings === 0 && fpState('afterClear').pressedHl === null && fpState('afterClear').selectedCells.length === 0 && fpState('afterClear').toolbar === 0, '0 clears highlight + selection and lets the toolbar collapse, got ' + JSON.stringify(fp.afterClear))
    classicAssert(errs, fpState('xyBefore').pressedHl === 'highlight:xy' && JSON.stringify(fpState('xyBefore').xyCells) === JSON.stringify(['r1c4']) && fpState('xyBefore').xyRings === 1, 'H+X highlights the bivalue cell r1c4 with an XY ring, got ' + JSON.stringify(fp.xyBefore))
    classicAssert(errs, fpState('xyAfterOutside').pressedHl === 'highlight:xy' && JSON.stringify(fpState('xyAfterOutside').xyCells) === JSON.stringify(['r1c4']) && fpState('xyAfterOutside').xyRings === 1 && fpState('xyAfterOutside').toolbar === 1, 'XY highlight + toolbar survive an outside click, got ' + JSON.stringify(fp.xyAfterOutside))
    classicAssert(errs, fpState('xyCleared').pressedHl === null && fpState('xyCleared').xyCells.length === 0 && fpState('xyCleared').xyRings === 0 && fpState('xyCleared').toolbar === 0, '0 clears XY and lets the toolbar collapse, got ' + JSON.stringify(fp.xyCleared))
    add('classic 高亮失焦: H+4、选已填 r1c1 自动高亮 5、XY 在 blur / 点外部后保持（高亮+工具条），选区保留；0 才清', errs.length === 0, 'H4: 4 values/4 rings; auto 5: 3 values/3 rings + r1c1; XY: r1c4 + ring; all survive outside; 0 clears', errs)
  }

  // auto-clean: filling r3c3=7 removes candidate 7 from its row/box peers (r3c1:7, r3c2:7)
  // and candidate 4 from the filled cell; unrelated candidate 4s (r2c1/r2c2/r2c4, r1c4:3/6) stay.
  await pressKey('q'); await sleep2(100)
  await clickCell('r3c3', 'figure'); await pressKey('7'); await sleep2(180)
  const autoCleanInfo = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]');
    const cands = [...svg.querySelectorAll('[data-sb-candidate]')].map((el) => el.getAttribute('data-sb-candidate'));
    const val = svg.querySelector('[data-sb-value="r3c3"]');
    return { cands, value: val ? val.textContent : null, tag: (fig.querySelector('[data-sb-tag-value]') || {}).textContent || null };
  })()`)
  {
    const errs = []
    classicAssert(errs, autoCleanInfo.value === '7', 'r3c3 filled with 7, got ' + JSON.stringify(autoCleanInfo.value))
    classicAssert(errs, autoCleanInfo.cands.indexOf('r3c1:7') < 0 && autoCleanInfo.cands.indexOf('r3c2:7') < 0, 'auto-clean removes candidate 7 from row3/box1 peers r3c1, r3c2; remaining ' + JSON.stringify(autoCleanInfo.cands.filter((c) => c.endsWith(':7'))))
    classicAssert(errs, autoCleanInfo.cands.indexOf('r3c3:4') < 0, 'auto-clean removes candidate 4 from the filled cell')
    classicAssert(errs, ['r2c1:4', 'r2c2:4', 'r2c4:4', 'r1c4:3', 'r1c4:6'].every((c) => autoCleanInfo.cands.indexOf(c) >= 0), 'unrelated candidates r2c1/r2c2/r2c4:4 and r1c4:3/6 survive auto-clean, got ' + JSON.stringify(autoCleanInfo.cands))
    add('classic 自动消候选: filling r3c3=7 removes 7 from r3c1/r3c2 (row3/box1) + 4 from r3c3; unrelated candidates survive', errs.length === 0, 'r3c3=7; r3c1:7/r3c2:7/r3c3:4 gone; r2c1:4/r2c2:4/r2c4:4/r1c4:3/r1c4:6 remain', errs)
  }

  // XY highlight: in 高亮 mode, XY lights unfilled cells whose current candidates are exactly two
  // (here only r1c4:{3,6}); its two candidates use accent. Selecting an empty cell keeps the XY
  // pattern view; clicking a filled cell switches the shared state to that digit; XY toggles back; 0 clears.
  await pressKey('h'); await sleep2(140)
  await clickSel('[data-sb-option="highlight:xy"]', 'figure'); await sleep2(180)
  const xyInfo = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    const cand = (id) => { const el = svg.querySelector('[data-sb-candidate="' + id + '"]'); return el ? el.getAttribute('fill') : null };
    return {
      activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
      xyPressed: (tb ? tb.querySelector('[data-sb-option="highlight:xy"]') : null)?.getAttribute('aria-pressed') || null,
      clearDisabled: (tb && tb.querySelector('[data-sb-option="highlight:clear"]')) ? tb.querySelector('[data-sb-option="highlight:clear"]').disabled : null,
      cells: [...svg.querySelectorAll('[data-sb-highlight="xy"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(),
      rings: [...svg.querySelectorAll('[data-sb-highlight-ring]')].map((el) => el.getAttribute('data-sb-highlight-ring')).sort(),
      ringsXY: [...svg.querySelectorAll('[data-sb-highlight-ring]')].every((el) => el.getAttribute('data-sb-highlight-xy') === 'true'),
      note: (tb && tb.querySelector('[data-sb-toolbar-note]')) ? tb.querySelector('[data-sb-toolbar-note]').textContent : '',
      c3: cand('r1c4:3'), c6: cand('r1c4:6'), normal: cand('r2c1:4'),
    };
  })()`)
  await clickCell('r2c1', 'figure'); await sleep2(180)
  const xyAfterEmpty = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    return {
      selected: (fig.querySelector('[data-sb-selected]') || {}).textContent || '',
      xyPressed: (tb ? tb.querySelector('[data-sb-option="highlight:xy"]') : null)?.getAttribute('aria-pressed') || null,
      cells: [...svg.querySelectorAll('[data-sb-highlight="xy"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(),
      rings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
    };
  })()`)
  await clickCell('r1c1', 'figure'); await sleep2(180)
  const xyAfterFilled = await evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
    return {
      xyPressed: (tb ? tb.querySelector('[data-sb-option="highlight:xy"]') : null)?.getAttribute('aria-pressed') || null,
      fivePressed: (tb ? tb.querySelector('[data-sb-option="highlight:5"]') : null)?.getAttribute('aria-pressed') || null,
      xyCells: svg.querySelectorAll('[data-sb-highlight="xy"]').length,
      values: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(),
      rings: [...svg.querySelectorAll('[data-sb-highlight-ring]')].map((el) => el.getAttribute('data-sb-highlight-ring')).sort(),
    };
  })()`)
  await clickSel('[data-sb-option="highlight:xy"]', 'figure'); await sleep2(160)
  const xyToggled = await evalAsync(cdp, `(() => { const tb = document.querySelector('figure [data-sb-toolbar]'); return { xyPressed: (tb ? tb.querySelector('[data-sb-option="highlight:xy"]') : null)?.getAttribute('aria-pressed') || null, cells: document.querySelectorAll('figure svg[data-sb-svg] [data-sb-highlight="xy"]').length } })()`)
  await pressKey('0'); await sleep2(150)
  const xyCleared = await evalAsync(cdp, `(() => { const svg = document.querySelector('figure svg[data-sb-svg]'); const tb = document.querySelector('figure [data-sb-toolbar]'); return { highlights: svg.querySelectorAll('[data-sb-highlight]').length, rings: svg.querySelectorAll('[data-sb-highlight-ring]').length, clearDisabled: (tb && tb.querySelector('[data-sb-option="highlight:clear"]')) ? tb.querySelector('[data-sb-option="highlight:clear"]').disabled : null, activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null } })()`)
  {
    const errs = []
    classicAssert(errs, xyInfo.activeTab === 'highlight' && xyInfo.xyPressed === 'true' && xyInfo.clearDisabled === false, 'XY button should be pressed with 清除 enabled, got ' + JSON.stringify(xyInfo))
    classicAssert(errs, JSON.stringify(xyInfo.cells) === JSON.stringify(['r1c4']) && JSON.stringify(xyInfo.rings) === JSON.stringify(['r1c4']) && xyInfo.ringsXY === true, 'XY should highlight only r1c4 (the only 2-candidate cell) with tint + accent ring, got cells=' + JSON.stringify(xyInfo.cells) + ' rings=' + JSON.stringify(xyInfo.rings))
    classicAssert(errs, xyInfo.c3 === '#0b4fbd' && xyInfo.c6 === '#0b4fbd' && xyInfo.normal !== '#0b4fbd', 'both candidates of the XY cell use the accent colour; r2c1:4 (1 candidate) stays normal, got ' + JSON.stringify({ c3: xyInfo.c3, c6: xyInfo.c6, normal: xyInfo.normal }))
    classicAssert(errs, /XY/.test(xyInfo.note || '') && /两个/.test(xyInfo.note || ''), 'XY note should explain the exactly-two-candidates rule, got ' + JSON.stringify(xyInfo.note))
    classicAssert(errs, /r2c1/.test(xyAfterEmpty.selected || '') && xyAfterEmpty.xyPressed === 'true' && JSON.stringify(xyAfterEmpty.cells) === JSON.stringify(['r1c4']) && xyAfterEmpty.rings === 1, 'selecting an empty cell must keep XY active (so bivalue cells can be inspected), got ' + JSON.stringify(xyAfterEmpty))
    classicAssert(errs, xyAfterFilled.xyPressed === 'false' && xyAfterFilled.fivePressed === 'true' && xyAfterFilled.xyCells === 0 && JSON.stringify(xyAfterFilled.values) === JSON.stringify(['r1c1', 'r3c8', 'r9c6']) && JSON.stringify(xyAfterFilled.rings) === JSON.stringify(['r1c1', 'r3c8', 'r9c6']), 'clicking filled r1c1=5 while XY is on should switch the shared state to digit 5 (XY off), got ' + JSON.stringify(xyAfterFilled))
    classicAssert(errs, xyToggled.xyPressed === 'true' && xyToggled.cells === 1, 'clicking XY while digit 5 is active should switch back to XY, got ' + JSON.stringify(xyToggled))
    classicAssert(errs, xyCleared.highlights === 0 && xyCleared.rings === 0 && xyCleared.clearDisabled === true && xyCleared.activeTab === 'highlight', '0 should clear XY highlight nodes while staying in 高亮 tool, got ' + JSON.stringify(xyCleared))
    add('classic 高亮 XY: 高亮候选数只剩两个的格子（r1c4:{3,6}）— XY pressed、整格 tint+环+候选 accent；选空格保持 XY；点已填 r1c1=5 切到数字 5；再点 XY 回 XY；0 清空', errs.length === 0, 'XY cells [r1c4]; candidates accent; empty selection keeps XY; filled click → 5; XY toggle; 0 clears', errs)
  }

  // Sticky highlight: empty-cell clicks (single or multi) never clear it; only another
  // highlight / fill / filled-cell click / 清除/0 changes it. Escape exits multi and KEEPS it.
  const stickyProbe = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const fig = () => document.querySelector('figure');
    const svg = () => fig().querySelector('svg[data-sb-svg]');
    const clickCell = async (cell) => { const el = fig().querySelector('[data-cell="' + cell + '"]'); if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); await sleep(150); };
    const key = async (k) => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: /^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase(), bubbles: true, cancelable: true })); await sleep(150); };
    const state = () => { const f = fig(); const b = f.querySelector('[data-sb-multi-toggle]'); const tb = f.querySelector('[data-sb-toolbar]'); const sv = svg(); const pressed = tb ? tb.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]') : null; return { multiPressed: b ? b.getAttribute('aria-pressed') : null, selectedCells: [...f.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('data-sb-selection-cell')).sort(), pressedHl: pressed ? pressed.getAttribute('data-sb-option') : null, hlValues: [...sv.querySelectorAll('[data-sb-highlight="value"]')].map((e) => e.getAttribute('data-sb-highlight-cell')).sort(), hlRings: sv.querySelectorAll('[data-sb-highlight-ring]').length, toolbar: f.querySelectorAll('[data-sb-toolbar]').length }; };
    const out = {};
    await key('0'); // clear highlight + selection from the XY check
    await key('4'); // 高亮 4
    await clickCell('r2c1'); // plain single empty click while 高亮 4 is active → must keep 4
    out.singleEmpty = state();
    await key('0');
    await key('4');
    const multiBtn = fig().querySelector('[data-sb-multi-toggle]');
    multiBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(150);
    out.multiOn = state();
    await clickCell('r2c1');
    out.addEmpty1 = state();
    await clickCell('r2c2');
    out.addEmpty2 = state();
    await clickCell('r1c1'); // filled 5 → explicit switch to 5
    out.addFilled = state();
    await clickCell('r2c1'); // toggle empty r2c1 off → keep 5
    out.toggleOff = state();
    await key('Escape'); // exits multi + selection, keeps 5
    out.escape = state();
    await key('0'); // explicit clear
    out.cleared = state();
    return out;
  })()`)
  {
    const errs = []
    const sp = stickyProbe || {}
    const s = (k) => sp[k] || {}
    const four = ['r1c2', 'r3c5', 'r4c9', 'r7c3']
    const five = ['r1c1', 'r3c8', 'r9c6']
    classicAssert(errs, s('singleEmpty').pressedHl === 'highlight:4' && JSON.stringify(s('singleEmpty').hlValues) === JSON.stringify(four) && s('singleEmpty').hlRings === 4 && JSON.stringify(s('singleEmpty').selectedCells) === JSON.stringify(['r2c1']), 'plain click on an EMPTY cell keeps 高亮 4 (sticky; selection moves to r2c1), got ' + JSON.stringify(s('singleEmpty')))
    classicAssert(errs, s('multiOn').multiPressed === 'true' && s('multiOn').pressedHl === 'highlight:4' && JSON.stringify(s('multiOn').hlValues) === JSON.stringify(four), 'turning 多选 on keeps 高亮 4, got ' + JSON.stringify(s('multiOn')))
    classicAssert(errs, JSON.stringify(s('addEmpty1').selectedCells) === JSON.stringify(['r2c1']) && s('addEmpty1').multiPressed === 'true' && s('addEmpty1').pressedHl === 'highlight:4' && s('addEmpty1').hlRings === 4, 'multi-select adding an EMPTY cell keeps 高亮 4, got ' + JSON.stringify(s('addEmpty1')))
    classicAssert(errs, JSON.stringify(s('addEmpty2').selectedCells) === JSON.stringify(['r2c1', 'r2c2']) && s('addEmpty2').pressedHl === 'highlight:4' && JSON.stringify(s('addEmpty2').hlValues) === JSON.stringify(four) && s('addEmpty2').hlRings === 4, 'multi-select adding a second EMPTY cell keeps 高亮 4, got ' + JSON.stringify(s('addEmpty2')))
    classicAssert(errs, JSON.stringify(s('addFilled').selectedCells) === JSON.stringify(['r1c1', 'r2c1', 'r2c2']) && s('addFilled').pressedHl === 'highlight:5' && JSON.stringify(s('addFilled').hlValues) === JSON.stringify(five) && s('addFilled').hlRings === 3, 'clicking filled r1c1=5 while multi-selecting switches focus to 5, got ' + JSON.stringify(s('addFilled')))
    classicAssert(errs, JSON.stringify(s('toggleOff').selectedCells) === JSON.stringify(['r1c1', 'r2c2']) && s('toggleOff').pressedHl === 'highlight:5' && s('toggleOff').hlRings === 3, 'toggling an empty cell off keeps 高亮 5, got ' + JSON.stringify(s('toggleOff')))
    classicAssert(errs, JSON.stringify(s('escape').selectedCells) === JSON.stringify([]) && s('escape').multiPressed === 'false' && s('escape').pressedHl === 'highlight:5' && JSON.stringify(s('escape').hlValues) === JSON.stringify(five), 'Escape exits multi/selection but keeps 高亮 5 (0/清除 clears), got ' + JSON.stringify(s('escape')))
    classicAssert(errs, s('cleared').pressedHl === null && s('cleared').hlValues.length === 0 && s('cleared').hlRings === 0 && s('cleared').selectedCells.length === 0, '0 clears the sticky highlight + selection, got ' + JSON.stringify(s('cleared')))
    add('classic 高亮保持: 选空格（单选/多选加选/取消）都不清高亮；点已填 5 切到 5；Escape 只退出多选并保留高亮；0/清除才清', errs.length === 0, 'single empty keeps 4; multi +empty keeps 4; filled r1c1 switches to 5; toggle-off keeps 5; Escape keeps 5; 0 clears', errs)
  }
  await pressKey('0'); await sleep2(140)

  // two-step reset returns to the givens-only base
  await clickSel('[data-sb-reset]', 'figure')
  await clickSel('[data-sb-reset]', 'figure')
  await sleep2(160)
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.tag === baseTag, 'reset restores base tag, got ' + JSON.stringify(st && st.tag))
    classicAssert(errs, st && st.givens.length === 23 && st.values.length === 23, 'reset leaves only the 23 givens')
    classicAssert(errs, st && !st.values.some((v) => v[0] === 'r1c2'), 'user fill removed by reset')
    const cleared = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); return { links: fig.querySelectorAll('[data-sb-link]').length, colored: fig.querySelectorAll('[data-sb-cand-color]').length, selections: fig.querySelectorAll('[data-sb-selection]').length, r1c2: (fig.querySelector('[data-cell="r1c2"]') || {}).getAttribute ? fig.querySelector('[data-cell="r1c2"]').getAttribute('fill') : null } })()`)
    classicAssert(errs, cleared.links === 0 && cleared.colored === 0 && cleared.selections === 0, 'reset clears links, candidate colours and selection, got ' + JSON.stringify(cleared))
    add('classic reset: two-step 恢复原盘 restores givens-only base (links/colours/selection cleared)', errs.length === 0, 'tag back to ' + baseTag + '; 0 links/colours/selections', errs)
  }

  // ---- 无选格时 填数/候选 的 1–9 数字键（和数字按钮）触发/切换高亮 ----
  // After reset there is no selected cell and no highlight. In 填数 / 候选 with no
  // selection, 1–9 (keyboard or the digit option buttons) toggle the shared 高亮 for
  // that digit (same as the 高亮 tab; press same digit again → off), never edit the board
  // and never select a cell. With a selected cell these keys still fill / toggle candidates.
  {
    const readHlOnly = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const tb = fig.querySelector('[data-sb-toolbar]');
      const tv = fig.querySelector('[data-sb-tag-value]');
      return {
        tag: tv ? tv.textContent : null,
        activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
        selected: [...fig.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('data-sb-selection-cell')),
        hlValues: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((e) => e.getAttribute('data-sb-highlight-cell')).sort(),
        hlRings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
        pressed: tb ? [...tb.querySelectorAll('[data-sb-option][aria-pressed="true"]')].map((el) => el.getAttribute('data-sb-option')) : [],
        valueCount: svg.querySelectorAll('[data-sb-value]').length,
      };
    })()`)
    const key = async (k) => { await pressKey(k); await sleep2(150) }
    const start = await readHlOnly()
    await key('q')
    await key('4')
    const digit4 = await readHlOnly()
    await key('h')
    const digit4HlTab = await readHlOnly()
    await key('q')
    await key('4')
    const digit4Off = await readHlOnly()
    await key('w')
    await key('6')
    const cand6 = await readHlOnly()
    await key('h')
    const cand6HlTab = await readHlOnly()
    await key('w')
    await key('6')
    const cand6Off = await readHlOnly()
    await key('q')
    await clickSel('[data-sb-option="digit:5"]', 'figure'); await sleep2(200)
    const btn5 = await readHlOnly()
    await clickSel('[data-sb-option="digit:5"]', 'figure'); await sleep2(180)
    const btn5Off = await readHlOnly()
    {
      const errs = []
      const four = ['r3c5', 'r4c9', 'r7c3']
      const six = ['r5c6', 'r7c8', 'r8c1']
      const five = ['r1c1', 'r3c8', 'r9c6']
      classicAssert(errs, start.selected.length === 0 && start.hlValues.length === 0 && start.tag === baseTag, 'baseline after reset: no selection, no highlight, base tag, got ' + JSON.stringify({ selected: start.selected, hl: start.hlValues, tag: start.tag }))
      classicAssert(errs, digit4.activeTab === 'digit' && digit4.selected.length === 0 && JSON.stringify(digit4.hlValues) === JSON.stringify(four) && digit4.hlRings === 3 && digit4.pressed.join(',') === 'digit:4' && digit4.tag === baseTag && digit4.valueCount === 23, '填数 + no selection + key 4 → highlights the 3 fours (values/rings), digit:4 pressed, no selection, no board edit, got ' + JSON.stringify(digit4))
      classicAssert(errs, digit4HlTab.activeTab === 'highlight' && JSON.stringify(digit4HlTab.hlValues) === JSON.stringify(four) && digit4HlTab.pressed.join(',') === 'highlight:4' && digit4HlTab.selected.length === 0, 'switching to 高亮 shows 4 pressed (same shared highlight), got ' + JSON.stringify(digit4HlTab))
      classicAssert(errs, digit4Off.activeTab === 'digit' && digit4Off.hlValues.length === 0 && digit4Off.hlRings === 0 && digit4Off.pressed.length === 0 && digit4Off.selected.length === 0, 'pressing 4 again in 填数 toggles the highlight off (no selection, no board edit), got ' + JSON.stringify(digit4Off))
      classicAssert(errs, cand6.activeTab === 'candidate' && cand6.selected.length === 0 && JSON.stringify(cand6.hlValues) === JSON.stringify(six) && cand6.hlRings === 3 && cand6.pressed.join(',') === 'candidate:6' && cand6.tag === baseTag && cand6.valueCount === 23, '候选 + no selection + key 6 → highlights the 3 sixes, candidate:6 pressed, no selection, no board edit, got ' + JSON.stringify(cand6))
      classicAssert(errs, cand6HlTab.activeTab === 'highlight' && JSON.stringify(cand6HlTab.hlValues) === JSON.stringify(six) && cand6HlTab.pressed.join(',') === 'highlight:6', 'switching to 高亮 shows 6 pressed, got ' + JSON.stringify(cand6HlTab))
      classicAssert(errs, cand6Off.activeTab === 'candidate' && cand6Off.hlValues.length === 0 && cand6Off.hlRings === 0 && cand6Off.pressed.length === 0 && cand6Off.selected.length === 0, 'pressing 6 again in 候选 toggles the highlight off, got ' + JSON.stringify(cand6Off))
      classicAssert(errs, btn5.activeTab === 'digit' && btn5.selected.length === 0 && JSON.stringify(btn5.hlValues) === JSON.stringify(five) && btn5.hlRings === 3 && btn5.pressed.join(',') === 'digit:5' && btn5.tag === baseTag, 'no selection + clicking the digit:5 BUTTON also highlights the 3 fives (same as key 5), got ' + JSON.stringify(btn5))
      classicAssert(errs, btn5Off.activeTab === 'digit' && btn5Off.selected.length === 0 && btn5Off.hlValues.length === 0 && btn5Off.pressed.length === 0 && btn5Off.selected.length === 0 && btn5Off.tag === baseTag, 'clicking digit:5 again toggles the highlight off; no board edit, got ' + JSON.stringify(btn5Off))
      add('classic 无选格数字键高亮: 填数/候选下未选格时 1–9（键盘与数字按钮）触发/切换该数字高亮（再按同数字取消；高亮页签同步 pressed）；不选格、不改盘；选格后仍为填数/候选', errs.length === 0, '填数+4 → 3 fours; 候选+6 → 3 sixes; digit:5 button → 3 fives; second press toggles off; highlighted digit button pressed; selection stays empty; tag/values unchanged', errs)
    }
  }

  // ---- 2) right sidebar: live sync + toolbar rows + locking + record ---------
  let sb = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(seedRaw) + ', { width: 760, height: 760 })')
  await sleep2(400)
  let sbRoot = '[data-sb-sidebar="ready"]'
  let sbState = await readState(sbRoot)
  let sbMetrics = await evalAsync(cdp, `(() => {
    const shell = document.getElementById('sidebar-shell'); const side = document.querySelector('[data-sb-sidebar="ready"]');
    const board = side && side.querySelector('[data-sb-board]'); const svg = side && side.querySelector('svg[data-sb-svg]');
    const box = (el) => el ? (() => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, left: r.left, top: r.top, right: r.right, bottom: r.bottom } })() : null;
    const sh = shell.getBoundingClientRect();
    return { shell: { w: shell.clientWidth, h: shell.clientHeight, sw: shell.scrollWidth, sh: shell.scrollHeight, left: sh.left, right: sh.right }, side: box(side), board: box(board), svg: box(svg), figure: box(side && side.querySelector('figure')), postCount: window.__sidebarState.posts.length };
  })()`)
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-sidebar-760.png')))
  {
    const errs = []
    classicAssert(errs, sb && sb.ok && sb.gets > 0, 'sidebar loaded current card, gets=' + String(sb && sb.gets))
    if (sbState) {
      classicAssert(errs, sbState.givens.length === 23 && sbState.values.length === 23, 'sidebar 23 givens')
      classicAssert(errs, sbState.boxes.length === 4, 'sidebar 4 box dividers')
      classicAssert(errs, JSON.stringify(sbState.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two']), 'sidebar classic tabs 7, got ' + JSON.stringify(sbState.tabs))
      classicAssert(errs, sbState.hasTagValueNode === false && !/@Mefr#/.test(sbState.metaText), 'sidebar hides @Mefr# tag')
      classicAssert(errs, sbState.toolbarCount === 1 && sbState.toolbarRows.options === 1 && sbState.toolbarRows.tabs === 1 && sbState.toolbarRows.info === 1 && sbState.toolbarRows.note === 1, 'sidebar fixed 4 rows, got ' + JSON.stringify(sbState.toolbarRows))
      classicAssert(errs, /快捷键 Q\/W\/E\/H\/L\/K\/T 切工具/.test(sbState.noteText || '') && !/E\/R/.test(sbState.noteText || ''), 'sidebar note uses Q/W/E/H/L/K/T, got ' + JSON.stringify(sbState.noteText))
      classicAssert(errs, sbState.options.filter((o) => !o.k.endsWith(':clear')).every((o) => !o.disabled), 'digit/candidate options stay enabled without selection (clicks no-op), got ' + JSON.stringify(sbState.options.filter((o) => !o.k.endsWith(':clear') && o.disabled)))
    }
    classicAssert(errs, sbMetrics && sbMetrics.shell.sw <= sbMetrics.shell.w + 1 && sbMetrics.shell.sh <= sbMetrics.shell.h + 1, 'no sidebar overflow ' + JSON.stringify(sbMetrics && sbMetrics.shell))
    classicAssert(errs, sbMetrics && sbMetrics.figure && sbMetrics.figure.right <= sbMetrics.shell.right + 1 && sbMetrics.figure.left >= sbMetrics.shell.left - 1, 'figure within shell width, figure=' + JSON.stringify(sbMetrics && sbMetrics.figure) + ' shell=' + JSON.stringify(sbMetrics && sbMetrics.shell))
    classicAssert(errs, sbMetrics && sbMetrics.svg && sbMetrics.svg.w > 300 && sbMetrics.svg.h > 300, 'board fills sidebar, got ' + JSON.stringify(sbMetrics && sbMetrics.svg))
    add('classic sidebar 760: givens/boxes/7 tabs/4 fixed rows, hides @Mefr#, fits', errs.length === 0, 'svg ' + JSON.stringify(sbMetrics && sbMetrics.svg && [sbMetrics.svg.w, sbMetrics.svg.h]) + '; 4 rows; note Q/W/E/H/L/K/T', errs)
  }
  // sidebar edit: click r1c2 → candidate 2 → live sync; then q + digit 4 → live sync
  await clickCell('r1c2', sbRoot)
  await clickSel('[data-sb-option="candidate:2"]', sbRoot)
  await sleep2(420)
  let posts = await evalAsync(cdp, 'window.__sidebarState.posts.map((p) => JSON.parse(JSON.stringify(p)))')
  let lastPost = posts && posts.length ? posts[posts.length - 1] : null
  {
    const errs = []
    const ps = lastPost && lastPost.state
    classicAssert(errs, ps && ps.purpose === 'live' && ps.variant === 'classic' && Object.keys(ps.givens || {}).length === 23, 'live post carries classic/givens')
    classicAssert(errs, ps && Array.isArray(ps.candidates.r1c2) && ps.candidates.r1c2.join(',') === '2', 'live post candidate r1c2=[2], got ' + JSON.stringify(ps && ps.candidates && ps.candidates.r1c2))
    classicAssert(errs, ps && Object.keys(ps.values).length === 23, 'live post still 23 values (candidate only)')
    // sidebar deliberately hides the @Mefr# fingerprint node; card tag was verified on the chat card
    add('classic sidebar live sync: candidate edit posts live state with variant/givens', errs.length === 0, 'last post purpose=live, r1c2=[2], 23 givens', errs)
  }
  await pressKey('q')
  await clickSel('[data-sb-option="digit:4"]', sbRoot)
  await sleep2(420)
  posts = await evalAsync(cdp, 'window.__sidebarState.posts.map((p) => JSON.parse(JSON.stringify(p)))')
  lastPost = posts && posts.length ? posts[posts.length - 1] : null
  let sbAfter = await readState(sbRoot)
  {
    const errs = []
    const ps = lastPost && lastPost.state
    classicAssert(errs, ps && ps.values.r1c2 === 4 && ps.values.r1c1 === 5, 'live post r1c2=4 and r1c1=5')
    classicAssert(errs, ps && ps.candidates.r1c2 === undefined, 'live post clears r1c2 candidate on fill')
    classicAssert(errs, sbAfter && sbAfter.values.find((v) => v[0] === 'r1c2' && v[1] === '4'), 'sidebar rendered fill 4')
    classicAssert(errs, sbAfter && sbAfter.givens.length === 23, 'sidebar 23 givens after edit')
    classicAssert(errs, sbAfter && sbAfter.toolbarRows.options === 1 && sbAfter.toolbarRows.note === 1, 'sidebar rows stable after edits')
    add('classic sidebar edit: Q + digit 4 fills r1c2, live post updates, rows stay 4', errs.length === 0, 'live values r1c2=4; givens 23; rows unchanged', errs)
  }
  // sidebar record
  const sbTagRes = await evalAsync(cdp, `(() => {
    const root = document.querySelector('[data-sb-sidebar="ready"]');
    window.__insertedTags.length = 0; window.__snapshots.length = 0;
    const btn = root.querySelector('[data-sb-tag-action="record"]'); if (!btn) return { error: 'no sidebar record button' };
    btn.click();
    return new Promise((resolve) => setTimeout(() => {
      const fb = root.querySelector('[data-sb-tag-feedback]');
      resolve({ inserted: window.__insertedTags.map((x) => ({ ...x })), snapshots: window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))), feedback: fb ? fb.textContent : null });
    }, 220));
  })()`)
  {
    const errs = []
    const ins = sbTagRes && sbTagRes.inserted && sbTagRes.inserted[0]
    const snap = sbTagRes && sbTagRes.snapshots && sbTagRes.snapshots[0] && sbTagRes.snapshots[0].snapshot
    classicAssert(errs, ins && ins.via === 'reference' && /^@Mefr#[0-9a-f]{8}:record$/.test(ins.ref || ''), 'sidebar record inserts @Mefr#…:record, got ' + JSON.stringify(ins))
    classicAssert(errs, snap && snap.variant === 'classic' && Object.keys(snap.givens || {}).length === 23 && snap.values.r1c2 === 4, 'sidebar record snapshot carries classic/givens/fill')
    classicAssert(errs, /已插入/.test(sbTagRes && sbTagRes.feedback || ''), 'sidebar record feedback, got ' + JSON.stringify(sbTagRes && sbTagRes.feedback))
    add('classic sidebar record: saves snapshot + inserts tag, feedback in fixed note row', errs.length === 0, 'snapshot variant/givens/fill; feedback 已插入', errs)
  }

  // ---- 3) sidebar compact 420×700: no overflow, compact toolbar, 2 tabs -----
  sb = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(seedRaw) + ', { width: 420, height: 700 })')
  await sleep2(450)
  sbState = await readState('[data-sb-sidebar="ready"]')
  sbMetrics = await evalAsync(cdp, `(() => {
    const shell = document.getElementById('sidebar-shell'); const side = document.querySelector('[data-sb-sidebar="ready"]'); const fig = side && side.querySelector('figure');
    const svg = side && side.querySelector('svg[data-sb-svg]'); const tb = side && side.querySelector('[data-sb-toolbar]');
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, left: r.left, right: r.right, top: r.top, bottom: r.bottom } };
    return { shell: { w: shell.clientWidth, h: shell.clientHeight, sw: shell.scrollWidth, sh: shell.scrollHeight }, side: box(side), figure: box(fig), svg: box(svg), toolbar: box(tb) };
  })()`)
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-sidebar-420.png')))
  {
    const errs = []
    classicAssert(errs, sb && sb.ok, 'compact sidebar loaded')
    classicAssert(errs, sbState && sbState.givens.length === 23 && sbState.boxes.length === 4 && sbState.tabs.length === 7, 'compact sidebar givens/boxes/tabs')
    classicAssert(errs, sbState && sbState.toolbarRows.options === 1 && sbState.toolbarRows.tabs === 1 && sbState.toolbarRows.info === 1 && sbState.toolbarRows.note === 1, 'compact sidebar 4 fixed rows')
    classicAssert(errs, sbMetrics && sbMetrics.shell.sw <= sbMetrics.shell.w + 1 && sbMetrics.shell.sh <= sbMetrics.shell.h + 1, 'compact sidebar no overflow ' + JSON.stringify(sbMetrics && sbMetrics.shell))
    classicAssert(errs, sbMetrics && sbMetrics.svg && sbMetrics.svg.w > 240 && sbMetrics.svg.h > 240 && sbMetrics.svg.bottom <= sbMetrics.shell.h + 30, 'compact sidebar board fits, got ' + JSON.stringify(sbMetrics && sbMetrics.svg))
    classicAssert(errs, sbMetrics && sbMetrics.toolbar && sbMetrics.toolbar.h > 100 && sbMetrics.toolbar.h < 200, 'compact sidebar toolbar height stable, got ' + JSON.stringify(sbMetrics && sbMetrics.toolbar))
    add('classic sidebar 420: no overflow, compact fixed toolbar, board fills', errs.length === 0, 'svg ' + JSON.stringify(sbMetrics && sbMetrics.svg && [sbMetrics.svg.w, sbMetrics.svg.h]) + '; toolbar h ' + String(sbMetrics && sbMetrics.toolbar && sbMetrics.toolbar.h), errs)
  }

  // ---- 3b) mobile sidebar in dark mode: outer edge, card and board all dark ----
  // Regression: SidebarBoard once painted with a non-existent `--dsw-alias-bg-primary`
  // token, so its fallback left a white frame around the card in dark mode.
  await evalAsync(cdp, `(() => {
    document.body.setAttribute('data-ds-dark-theme', '');
    document.documentElement.style.colorScheme = 'dark';
    return true;
  })()`)
  sb = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(seedRaw) + ', { width: 420, height: 700 })')
  await sleep2(450)
  await evalAsync(cdp, `(() => { const sh = document.getElementById('sidebar-shell'); if (sh) sh.style.background = '#151517'; return true })()`)
  await sleep2(80)
  const darkMetrics = await evalAsync(cdp, `(() => {
    const side = document.querySelector('[data-sb-sidebar="ready"]'); const fig = side && side.querySelector('figure');
    const board = side && side.querySelector('[data-sb-board]'); const sh = document.getElementById('sidebar-shell');
    const bg = (el) => el ? getComputedStyle(el).backgroundColor : null;
    const lum = (c) => { const p = String(c || '').split(/[^0-9.]+/).filter(Boolean).map(Number); if (p.length < 3) return null; return Math.round((0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) * 10) / 10 };
    const sideBg = bg(side), figBg = bg(fig), boardBg = bg(board);
    return {
      darkAttr: document.body.hasAttribute('data-ds-dark-theme'),
      sideBg, figBg, boardBg, shellBg: bg(sh),
      sideLum: lum(sideBg), figLum: lum(figBg), boardLum: lum(boardBg),
      disallowedLight: [sideBg, figBg, boardBg].includes('rgb(255, 255, 255)') || [sideBg, figBg, boardBg].includes('rgb(244, 246, 250)'),
      svg: (() => { const r = side && side.querySelector('svg[data-sb-svg]'); if (!r) return null; const b = r.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; })(),
      overflow: sh ? { sw: sh.scrollWidth, sh: sh.scrollHeight, w: sh.clientWidth, h: sh.clientHeight } : null,
    };
  })()`)
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-dark-sidebar-420.png')))
  {
    const errs = []
    classicAssert(errs, sb && sb.ok && darkMetrics && darkMetrics.darkAttr === true, 'dark sidebar rendered with body[data-ds-dark-theme]')
    classicAssert(errs, darkMetrics && darkMetrics.sideBg === 'rgb(21, 21, 23)', 'sidebar outer edge follows DSH --dsw-alias-bg-base (rgb(21,21,23)), got ' + JSON.stringify(darkMetrics && darkMetrics.sideBg))
    classicAssert(errs, darkMetrics && darkMetrics.sideLum < 40 && darkMetrics.sideLum !== null, 'sidebar outer edge is dark, lum=' + String(darkMetrics && darkMetrics.sideLum))
    classicAssert(errs, darkMetrics && darkMetrics.figBg === 'rgb(25, 33, 44)' && darkMetrics.boardBg === 'rgb(15, 21, 29)', 'sidebar card/board use dark tokens, got figure=' + JSON.stringify(darkMetrics && darkMetrics.figBg) + ' board=' + JSON.stringify(darkMetrics && darkMetrics.boardBg))
    classicAssert(errs, darkMetrics && darkMetrics.disallowedLight === false && darkMetrics.figLum < 60 && darkMetrics.boardLum < 40, 'no white/light frame or surface in dark sidebar, lum figure=' + String(darkMetrics && darkMetrics.figLum) + ' board=' + String(darkMetrics && darkMetrics.boardLum))
    classicAssert(errs, darkMetrics && darkMetrics.svg && darkMetrics.svg.w > 240 && darkMetrics.svg.h > 240, 'dark sidebar board still fills, got ' + JSON.stringify(darkMetrics && darkMetrics.svg))
    classicAssert(errs, darkMetrics && darkMetrics.overflow && darkMetrics.overflow.sw <= darkMetrics.overflow.w + 1 && darkMetrics.overflow.sh <= darkMetrics.overflow.h + 1, 'dark sidebar has no overflow ' + JSON.stringify(darkMetrics && darkMetrics.overflow))
    add('classic sidebar 420 dark: outer edge/card/board all follow dark tokens (no white frame)', errs.length === 0, 'side=' + JSON.stringify(darkMetrics && darkMetrics.sideBg) + ' figure=' + JSON.stringify(darkMetrics && darkMetrics.figBg) + ' board=' + JSON.stringify(darkMetrics && darkMetrics.boardBg), errs)
  }
  await evalAsync(cdp, `(() => {
    document.body.removeAttribute('data-ds-dark-theme');
    document.documentElement.style.colorScheme = '';
    return true;
  })()`)

  // ---- 4) pinned overlay in chat: classic board still pins with givens/boxes ----
  try {
    await evalAsync(cdp, 'window.__renderPinnedCard(' + JSON.stringify(seedText) + ', 420, { cards: 2, topbar: true })')
    await sleep2(250)
    await evalAsync(cdp, `(() => { const sc = document.getElementById('pin-scroller'); sc.scrollTop = Math.max(0, sc.scrollHeight - 260); return sc.scrollTop })()`)
    await sleep2(380)
    const pinState = await evalAsync(cdp, `(() => {
      const pin = document.querySelector('[data-sb-pin]'); if (!pin) return { pinCount: 0, miniCount: document.querySelectorAll('[data-sb-pin-mini]').length };
      const t = pin.querySelector('[data-sb-pin-toggle]'); const tr = t ? t.getBoundingClientRect() : null; const bd = pin.querySelector('[data-sb-pin-board]');
      return {
        pinCount: 1, miniCount: document.querySelectorAll('[data-sb-pin-mini]').length,
        givens: pin.querySelectorAll('[data-sb-given]').length, boxes: pin.querySelectorAll('[data-sb-box]').length,
        actions: pin.querySelectorAll('[data-sb-pin-action]').length, tabs: pin.querySelectorAll('[data-sb-tool]').length,
        head: pin.querySelectorAll('[data-sb-pin-head]').length, headTitle: (pin.querySelector('[data-sb-pin-title]') || {}).textContent || '',
        toggleRect: tr ? { left: tr.left, top: tr.top, right: tr.right, bottom: tr.bottom, width: tr.width, height: tr.height } : null,
        boardRect: bd ? (() => { const q = bd.getBoundingClientRect(); return { left: q.left, top: q.top, right: q.right, bottom: q.bottom } })() : null,
        overlapsCells: tr ? [...pin.querySelectorAll('[data-cell]')].some((el) => { const cr = el.getBoundingClientRect(); return cr.left < tr.right - 0.5 && cr.right > tr.left + 0.5 && cr.top < tr.bottom - 0.5 && cr.bottom > tr.top + 0.5 }) : null,
        svg: (() => { const r = pin.querySelector('svg[data-sb-svg]'); if (!r) return null; const b = r.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; })(),
      };
    })()`)
    // click a cell inside the pinned overlay: classic toolbar appears with 2 tabs
    await evalAsync(cdp, `(() => { const c = document.querySelector('[data-sb-pin] [data-cell="r1c2"]'); if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); })()`)
    await sleep2(160)
    const pinTabs = await evalAsync(cdp, `(() => { const pin = document.querySelector('[data-sb-pin]'); return pin ? [...pin.querySelectorAll('[data-sb-tool]')].map((n) => n.getAttribute('data-sb-tool')) : [] })()`)
    // shared highlight in the pinned overlay: click filled r1c1=5 → H → 高亮 5 pressed + 5s lit
    await evalAsync(cdp, `(() => { const c = document.querySelector('[data-sb-pin] [data-cell="r1c1"]'); if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true })()`)
    await sleep2(180)
    await pressKey('h')
    await sleep2(180)
    const pinHl = await evalAsync(cdp, `(() => {
      const pin = document.querySelector('[data-sb-pin]'); if (!pin) return null;
      const svg = pin.querySelector('svg[data-sb-svg]'); const tb = pin.querySelector('[data-sb-toolbar]');
      return {
        pressed: (tb ? tb.querySelector('[data-sb-option="highlight:5"]') : null)?.getAttribute('aria-pressed') || null,
        activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null,
        values: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((el) => el.getAttribute('data-sb-highlight-cell')).sort(),
        rings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
      };
    })()`)
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-pinned-420.png')))
    const errs = []
    classicAssert(errs, pinState && pinState.pinCount === 1, 'classic latest card pins, got ' + JSON.stringify(pinState))
    classicAssert(errs, pinState && pinState.givens === 23 && pinState.boxes === 4, 'pinned classic board shows 23 givens + 4 boxes, got ' + JSON.stringify(pinState))
    classicAssert(errs, pinState && pinState.actions === 3, 'pinned tag bar keeps 3 buttons')
    classicAssert(errs, JSON.stringify(pinTabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two']), 'pinned classic toolbar shows 7 tabs, got ' + JSON.stringify(pinTabs))
    classicAssert(errs, pinState && pinState.svg && pinState.svg.w >= 200 && pinState.svg.h >= 200, 'pinned classic board visible, got ' + JSON.stringify(pinState && pinState.svg))
    classicAssert(errs, pinState && pinState.head === 1 && /编号/.test(pinState.headTitle || '') && pinState.overlapsCells === false && pinState.toggleRect && pinState.boardRect && pinState.toggleRect.bottom <= pinState.boardRect.top + 0.5, 'pinned classic header strip must keep the top-right button off the grid (no cell overlap), got ' + JSON.stringify({ head: pinState && pinState.head, title: pinState && pinState.headTitle, overlaps: pinState && pinState.overlapsCells, toggle: pinState && pinState.toggleRect, board: pinState && pinState.boardRect }))
    classicAssert(errs, pinHl && pinHl.activeTab === 'highlight' && pinHl.pressed === 'true' && JSON.stringify(pinHl.values) === JSON.stringify(['r1c1', 'r3c8', 'r9c6']) && pinHl.rings === 3, 'pinned overlay shared highlight: clicking filled r1c1=5 then H should press 高亮 5 and light three 5s, got ' + JSON.stringify(pinHl))
    add('classic pinned overlay: 23 givens + 4 boxes + 7-tab toolbar + 3 tag buttons + header strip (button off the grid) + shared 高亮 5 from clicking filled r1c1', errs.length === 0, 'pin visible; svg ' + JSON.stringify(pinState && pinState.svg) + '; tabs 6; head=' + String(pinState && pinState.head) + ' overlapsCells=' + String(pinState && pinState.overlapsCells) + '; pressed=' + JSON.stringify(pinHl && pinHl.pressed), errs)
  } catch (err) {
    add('classic pinned overlay', false, 'pinned flow threw', [err && err.message ? err.message : String(err)])
  }

  // ---- ALS XY-Wing notation (`als`): A/B/C groups, RC X/Y badges, Z rings, target ghosts, legend ----
  {
    const errs = []
    const alsText = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8')
    const alsCard = JSON.parse(alsText)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(alsText) + ', 760)')
    await sleep2(240)
    const st = await readState('figure')
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-notation-760.png')))
    const dom = await evalAsync(cdp, `(() => {
      const figure = document.querySelector('.chat figure');
      const svg = figure ? figure.querySelector('[data-sb-svg]') : null;
      if (!svg) return { error: 'no svg' };
      const all = (sel) => Array.from(figure.querySelectorAll(sel));
      const attr = (el, a) => el.getAttribute(a);
      const txt = (el) => el ? el.textContent : '';
      const legend = figure.querySelector('[data-sb-als-legend]');
      const center = (el) => { const b = el.getBBox(); return [b.x + b.width / 2, b.y + b.height / 2] };
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const cellEl = (cell) => svg.querySelector('[data-cell="' + cell + '"]');
      const groupDev = all('[data-sb-als-group]').map((el) => dist(center(el), center(cellEl(attr(el, 'data-sb-als-cell')))));
      const rcDev = all('[data-sb-als-rc]').map((el) => {
        const cand = svg.querySelector('text[data-sb-candidate="' + attr(el, 'data-sb-als-rc-candidate') + '"]');
        return cand ? dist(center(el), center(cand)) : 99;
      });
      const ghostDev = all('[data-sb-als-target-digit]').map((el) => {
        const g = svg.querySelector('text[data-sb-als-target-ghost="' + attr(el, 'data-sb-als-target-digit') + '"]');
        return g ? dist(center(el), center(g)) : 99;
      });
      const targetDev = (() => {
        const el = svg.querySelector('[data-sb-als-target="r4c3"]');
        return el ? dist(center(el), center(cellEl('r4c3'))) : 99;
      })();
      const targetDigits = all('[data-sb-als-target-digit]').map((el) => ({ digit: attr(el, 'data-sb-als-target-digit'), state: attr(el, 'data-sb-als-target-state') }));
      const cands = all('text[data-sb-candidate]');
      // group watermarks are painted before the candidate digits (so digits stay on top)
      const overlays = Array.from(svg.querySelector('g[pointer-events="none"]').children);
      const firstCandidate = overlays.findIndex((el) => el.hasAttribute('data-sb-candidate'));
      const lastLetter = overlays.reduce((last, el, i) => el.hasAttribute('data-sb-als-group-label') ? i : last, -1);
      const firstZ = overlays.findIndex((el) => el.hasAttribute('data-sb-als-z'));
      return {
        groups: all('[data-sb-als-group]').map((el) => attr(el, 'data-sb-als-group') + ':' + attr(el, 'data-sb-als-cell')),
        labels: all('[data-sb-als-group-label]').map((el) => txt(el).trim() + ':' + attr(el, 'data-sb-als-cell')),
        rc: all('[data-sb-als-rc]').map((el) => attr(el, 'data-sb-als-rc') + ':' + attr(el, 'data-sb-als-rc-candidate') + ':' + attr(el, 'data-sb-als-rc-group')),
        rcBadges: all('[data-sb-als-rc-tag]').map((el) => attr(el, 'data-sb-als-rc-tag') + ':' + attr(el, 'data-sb-als-rc-candidate')),
        z: all('[data-sb-als-z]').map((el) => attr(el, 'data-sb-als-z-candidate')),
        target: all('[data-sb-als-target]').map((el) => attr(el, 'data-sb-als-target')),
        targetDigits,
        targetGhosts: all('[data-sb-als-target-ghost]').map((el) => txt(el).trim()),
        targetStrikes: all('[data-sb-als-target-strike]').map((el) => attr(el, 'data-sb-als-target-strike')),
        targetGlyphs: all('[data-sb-als-target-glyph]').length,
        targetCands: cands.filter((el) => attr(el, 'data-sb-candidate').startsWith('r4c3:')).map((el) => attr(el, 'data-sb-candidate')),
        legend: legend ? {
          groupChips: all('[data-sb-als-legend-group]').map((el) => attr(el, 'data-sb-als-legend-group') + '=' + txt(el)),
          rcChips: all('[data-sb-als-legend-rc]').map((el) => attr(el, 'data-sb-als-legend-rc') + '=' + txt(el)),
          zChips: all('[data-sb-als-legend-z]').map((el) => txt(el)),
          targetChips: all('[data-sb-als-legend-target]').map((el) => txt(el)),
          why: all('[data-sb-als-legend-why]').map((el) => txt(el)),
          height: Math.round(legend.getBoundingClientRect().height),
        } : null,
        groupDev: Math.max(...groupDev),
        rcDev: Math.max(...rcDev),
        ghostDev: Math.max(...ghostDev),
        targetDev,
        layerOrder: { firstCandidate, lastLetter, firstZ },
        candCount: cands.length,
        figureOverflow: Math.max(0, figure.scrollWidth - figure.clientWidth),
      };
    })()`)
    classicAssert(errs, rendered && rendered.ok && rendered.hasFigure && !rendered.alert, 'ALS card renders: ' + JSON.stringify(rendered))
    classicAssert(errs, st && st.tag === '@Mefr#dca55633', 'ALS card tag is @Mefr#dca55633, got ' + JSON.stringify(st && st.tag))
    classicAssert(errs, st && st.idText === '编号 Mefr', 'classic meta id shown, got ' + JSON.stringify(st && st.idText))
    classicAssert(errs, st && st.givens.length === 23 && st.values.length === 30, '23 givens + 7 user values = 30 placed, got ' + JSON.stringify(st && [st.givens.length, st.values.length]))
    classicAssert(errs, st && st.candidates.length === 144, '144 candidate glyphs after removing r4c3:7,8 (146 → 144), got ' + JSON.stringify(st && st.candidates.length))
    classicAssert(errs, st && Array.isArray(st.candidates) && st.candidates.filter((c) => c[0].startsWith('r4c3:')).map((c) => c[0]).join(',') === 'r4c3:5,r4c3:9', 'target cell keeps only 5,9', errs)
    classicAssert(errs, dom && !dom.error, 'ALS DOM probe works: ' + (dom && dom.error))
    if (dom && !dom.error) {
      const wantA = ['r4c1', 'r4c4', 'r4c6', 'r4c8'].map((c) => 'A:' + c).sort()
      const wantB = ['r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3'].map((c) => 'B:' + c).sort()
      const wantC = ['r2c1', 'r2c2', 'r2c4', 'r2c7', 'r2c8', 'r2c9'].map((c) => 'C:' + c).sort()
      classicAssert(errs, dom.groups.slice().sort().join('|') === [...wantA, ...wantB, ...wantC].sort().join('|'), '16 ALS group cells = A 4 + B 6 + C 6, got ' + JSON.stringify(dom.groups))
      classicAssert(errs, dom.labels.length === 16 && dom.labels.every((x) => /^[ABC]:/.test(x)) && dom.labels.slice().sort().join('|') === [...wantA, ...wantB, ...wantC].sort().join('|'), 'each ALS cell has its A/B/C watermark letter, got ' + JSON.stringify(dom.labels))
      classicAssert(errs, dom.rc.slice().sort().join('|') === ['X:r2c4:5:C', 'X:r4c4:5:A', 'Y:r1c3:9:B', 'Y:r2c2:9:C'].sort().join('|'), '4 RC occurrences: X at r4c4:5 (A) & r2c4:5 (C); Y at r1c3:9 (B) & r2c2:9 (C), got ' + JSON.stringify(dom.rc))
      classicAssert(errs, dom.rcBadges.slice().sort().join('|') === ['X:r2c4:5', 'X:r4c4:5', 'Y:r1c3:9', 'Y:r2c2:9'].sort().join('|'), 'each RC occurrence carries a solid gold X/Y badge, got ' + JSON.stringify(dom.rcBadges))
      const wantZ = ['r1c3:8', 'r3c3:7', 'r3c3:8', 'r4c1:7', 'r4c1:8', 'r4c6:7', 'r4c8:8', 'r5c3:7', 'r6c3:8', 'r8c3:8'].sort().join('|')
      classicAssert(errs, dom.z.slice().sort().join('|') === wantZ, '10 Z rings = every 7/8 in A∪B, got ' + JSON.stringify(dom.z))
      classicAssert(errs, dom.target.join(',') === 'r4c3' && dom.targetCands.join(',') === 'r4c3:5,r4c3:9', 'target frame on r4c3; its 7/8 candidates are gone', errs)
      classicAssert(errs, dom.targetDigits.length === 2 && dom.targetDigits.every((d) => d.state === 'ghost') && dom.targetDigits.map((d) => d.digit).sort().join(',') === '7,8', 'ghost ×7 ×8 target marks (already eliminated), got ' + JSON.stringify(dom.targetDigits))
      classicAssert(errs, dom.targetGhosts.sort().join(',') === '7,8' && dom.targetStrikes.sort().join(',') === 'r4c3:7,r4c3:8' && dom.targetGlyphs === 0, 'ghost 7/8 drawn in their candidate slots with a red strike, got ' + JSON.stringify({ ghosts: dom.targetGhosts, strikes: dom.targetStrikes, glyphs: dom.targetGlyphs }))
      classicAssert(errs, dom.legend !== null, 'ALS legend is rendered under the board')
      if (dom.legend) {
        classicAssert(errs, dom.legend.groupChips.length === 3 && dom.legend.groupChips.every((x) => /^[ABC]=/.test(x)) && dom.legend.groupChips[0].includes('r4c1468 {12578}') && dom.legend.groupChips[1].includes('r135689c3 {2356789}') && dom.legend.groupChips[2].includes('r2c124789 {2345679}'), 'legend lists A/B/C cells + digit sets, got ' + JSON.stringify(dom.legend.groupChips))
        classicAssert(errs, dom.legend.rcChips.length === 2 && /X=5/.test(dom.legend.rcChips[0]) && dom.legend.rcChips[0].includes('r4c4 ↔ r2c4') && /Y=9/.test(dom.legend.rcChips[1]) && dom.legend.rcChips[1].includes('r1c3 ↔ r2c2'), 'legend X=5 (r4c4↔r2c4) / Y=9 (r1c3↔r2c2), got ' + JSON.stringify(dom.legend.rcChips))
        classicAssert(errs, dom.legend.zChips.length === 1 && /Z=7,8/.test(dom.legend.zChips[0]) && /红框/.test(dom.legend.zChips[0]) && /r4c3 看见 A\/B 中全部 Z/.test(dom.legend.zChips[0]), 'legend Z=7,8 red-box note, got ' + JSON.stringify(dom.legend.zChips))
        classicAssert(errs, dom.legend.targetChips.length === 1 && /删 r4c3:7、r4c3:8/.test(dom.legend.targetChips[0]), 'legend target eliminations, got ' + JSON.stringify(dom.legend.targetChips))
        classicAssert(errs, dom.legend.why.length === 1 && /A 必含 X（5）/.test(dom.legend.why[0]) && /B 必含 Y（9）/.test(dom.legend.why[0]) && /C 同时缺 X、Y/.test(dom.legend.why[0]) && /矛盾/.test(dom.legend.why[0]), 'legend spells out the ALS contradiction, got ' + JSON.stringify(dom.legend.why))
        classicAssert(errs, dom.legend.height > 50 && dom.legend.height < 180, 'legend is compact (2 group rows + link row + why line), got ' + dom.legend.height + 'px')
      }
      classicAssert(errs, dom.groupDev < 1.5, 'group outlines are centred on their cells, max déviation ' + dom.groupDev.toFixed(2) + 'px')
      classicAssert(errs, dom.rcDev < 1.5, 'RC rings are centred on their candidate glyphs, max deviation ' + dom.rcDev.toFixed(2) + 'px')
      classicAssert(errs, dom.ghostDev < 1.5 && dom.targetDev < 1.5, 'target frame/ghost rings sit on r4c3 and its 7/8 candidate slots, max deviation ' + JSON.stringify([dom.ghostDev.toFixed(2), dom.targetDev.toFixed(2)]))
      classicAssert(errs, dom.layerOrder.firstCandidate > dom.layerOrder.lastLetter && dom.layerOrder.firstCandidate > -1 && dom.layerOrder.firstZ > dom.layerOrder.firstCandidate, 'group tints/letters paint before candidate glyphs; RC/Z/target marks paint above candidates, got ' + JSON.stringify(dom.layerOrder))
      classicAssert(errs, dom.candCount === 144 && dom.figureOverflow === 0, '144 candidate glyphs, no horizontal overflow, got ' + JSON.stringify([dom.candCount, dom.figureOverflow]))
    }
    add('classic ALS XY-Wing notation: A/B/C group cells+watermarks, gold X/Y badges at RC candidates, red Z rings (10), target r4c3 frame + ghost ×7 ×8, legend & stateId', errs.length === 0, '16 group cells (A4/B6/C6); X=5 r4c4↔r2c4; Y=9 r1c3↔r2c2; Z=7,8 10 rings; r4c3 ghosts ×7 ×8; @Mefr#dca55633', errs)
  }

  // ---- ALS notation at 420px: same marks, legend wraps inside the card, no horizontal overflow ----
  {
    const errs = []
    const alsText = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8')
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(alsText) + ', 420)')
    await sleep2(240)
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-notation-420.png')))
    const probe = await evalAsync(cdp, `(() => {
      const figure = document.querySelector('.chat figure');
      if (!figure) return { error: 'no figure' };
      const legend = figure.querySelector('[data-sb-als-legend]');
      const groups = figure.querySelectorAll('[data-sb-als-group]').length;
      const rc = figure.querySelectorAll('[data-sb-als-rc]').length;
      const z = figure.querySelectorAll('[data-sb-als-z]').length;
      const ghosts = figure.querySelectorAll('[data-sb-als-target-ghost]').length;
      const svg = figure.querySelector('[data-sb-svg]');
      const fr = figure.getBoundingClientRect();
      const sr = svg ? svg.getBoundingClientRect() : null;
      return { legend: Boolean(legend), legendW: legend ? Math.round(legend.getBoundingClientRect().width) : 0, legendH: legend ? Math.round(legend.getBoundingClientRect().height) : 0, groups, rc, z, ghosts, figureOverflow: Math.max(0, figure.scrollWidth - figure.clientWidth), bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth), svgW: sr ? Math.round(sr.width) : 0, figW: Math.round(fr.width), tag: figure.querySelector('[data-sb-tag-value]') ? figure.querySelector('[data-sb-tag-value]').textContent : null };
    })()`)
    classicAssert(errs, rendered && rendered.ok && rendered.hasFigure, 'narrow ALS card renders')
    classicAssert(errs, probe && probe.legend && probe.groups === 16 && probe.rc === 4 && probe.z === 10 && probe.ghosts === 2, 'all ALS marks + legend present at 420px, got ' + JSON.stringify(probe))
    classicAssert(errs, probe && probe.figureOverflow === 0 && probe.bodyOverflow === 0, 'no horizontal overflow at 420px, got ' + JSON.stringify(probe && [probe.figureOverflow, probe.bodyOverflow]))
    classicAssert(errs, probe && probe.legendW <= probe.figW && probe.legendH < 260, 'legend wraps within the 420px card, got ' + JSON.stringify(probe && [probe.legendW, probe.figW, probe.legendH]))
    classicAssert(errs, probe && probe.tag === '@Mefr#dca55633', '420px tag @Mefr#dca55633, got ' + JSON.stringify(probe && probe.tag))
    add('classic ALS XY-Wing notation @420: A/B/C + RC + Z + ghost target + legend wrap inside the card, no horizontal overflow', errs.length === 0, '16 group cells, 4 RC, 10 Z, 2 ghosts; legend within card; @Mefr#dca55633', errs)
  }

  // ---- ALS notation dark theme: brightened A/B/C, RC, Z, target colours ----
  {
    const errs = []
    const alsText = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8')
    const rendered = await evalAsync(cdp, `(async () => {
      document.body.setAttribute('data-ds-dark-theme', '');
      document.documentElement.style.colorScheme = 'dark';
      try { window.scrollTo(0, 0) } catch {}
      return window.__renderCard(${JSON.stringify(alsText)}, 760);
    })()`)
    await sleep2(240)
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-dark-760.png')))
    const probe = await evalAsync(cdp, `(() => {
      const figure = document.querySelector('.chat figure');
      if (!figure) return { error: 'no figure' };
      const one = (sel, attr) => { const el = figure.querySelector(sel); return el ? el.getAttribute(attr) : null };
      return {
        aLetter: one('[data-sb-als-group-label="A"]', 'fill'),
        bLetter: one('[data-sb-als-group-label="B"]', 'fill'),
        cLetter: one('[data-sb-als-group-label="C"]', 'fill'),
        aStroke: one('[data-sb-als-group="A"]', 'stroke'),
        rcStroke: one('[data-sb-als-rc="X"]', 'stroke'),
        badgeFill: one('[data-sb-als-rc-tag="X"]', 'fill'),
        zStroke: one('[data-sb-als-z]', 'stroke'),
        targetStroke: one('[data-sb-als-target="r4c3"]', 'stroke'),
        ghostFill: one('[data-sb-als-target-ghost="7"]', 'fill'),
        strikeStroke: one('[data-sb-als-target-strike="r4c3:7"]', 'stroke'),
        legend: Boolean(figure.querySelector('[data-sb-als-legend]')),
        darkAttr: document.body.hasAttribute('data-ds-dark-theme'),
      };
    })()`)
    classicAssert(errs, rendered && rendered.ok && rendered.hasFigure, 'dark ALS card renders')
    classicAssert(errs, probe && probe.darkAttr && probe.legend, 'dark attr set + legend rendered')
    classicAssert(errs, probe && probe.aLetter === '#93c5fd' && probe.bLetter === '#86efac' && probe.cLetter === '#d8b4fe' && probe.aStroke === '#93c5fd', 'dark A/B/C = #93c5fd/#86efac/#d8b4fe, got ' + JSON.stringify(probe && [probe.aLetter, probe.bLetter, probe.cLetter, probe.aStroke]))
    classicAssert(errs, probe && probe.rcStroke === '#fbbf24' && probe.badgeFill === '#fbbf24', 'dark RC = #fbbf24, got ' + JSON.stringify(probe && [probe.rcStroke, probe.badgeFill]))
    classicAssert(errs, probe && probe.zStroke === '#fca5a5' && probe.targetStroke === '#f87171' && probe.ghostFill === '#f87171' && probe.strikeStroke === '#f87171', 'dark Z/target = #fca5a5/#f87171, got ' + JSON.stringify(probe && [probe.zStroke, probe.targetStroke, probe.ghostFill, probe.strikeStroke]))
    add('classic ALS XY-Wing notation dark theme: A/B/C/RC/Z/target switch to bright colours, legend stays readable', errs.length === 0, 'A #93c5fd · B #86efac · C #d8b4fe · RC #fbbf24 · Z #fca5a5 · target #f87171', errs)
    await evalAsync(cdp, `(() => { document.body.removeAttribute('data-ds-dark-theme'); document.documentElement.style.colorScheme = ''; return true })()`)
  }

  // ---- ALS notation in the right sidebar (760 + 420): board marks + legend fit, live sync is clean ----
  {
    const errs = []
    const alsCard = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8'))
    for (const width of [760, 420]) {
      const rendered = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(alsCard) + ', { width: ' + width + ', height: ' + (width === 760 ? 860 : 760) + ' })')
      await sleep2(220)
      shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-sidebar-' + width + '.png')))
      const probe = await evalAsync(cdp, `(() => {
        const shell = document.getElementById('sidebar-shell');
        if (!shell) return { error: 'no shell' };
        const fig = shell.querySelector('figure');
        if (!fig) return { error: 'no figure' };
        const legend = fig.querySelector('[data-sb-als-legend]');
        const board = fig.querySelector('[data-sb-svg]');
        const sr = shell.getBoundingClientRect();
        const lr = legend ? legend.getBoundingClientRect() : null;
        const br = board ? board.getBoundingClientRect() : null;
        return {
          groups: fig.querySelectorAll('[data-sb-als-group]').length,
          rc: fig.querySelectorAll('[data-sb-als-rc]').length,
          z: fig.querySelectorAll('[data-sb-als-z]').length,
          ghosts: fig.querySelectorAll('[data-sb-als-target-ghost]').length,
          legend: Boolean(legend),
          legendW: lr ? Math.round(lr.width) : 0,
          legendBottom: lr ? Math.round(lr.bottom - sr.top) : 0,
          shellH: Math.round(sr.height),
          legendInside: lr ? lr.bottom <= sr.bottom + 1 && lr.top >= sr.top : false,
          boardH: br ? Math.round(br.height) : 0,
          boardW: br ? Math.round(br.width) : 0,
          figureOverflow: Math.max(0, fig.scrollWidth - fig.clientWidth),
        };
      })()`)
      classicAssert(errs, rendered && rendered.ok, 'sidebar renders ALS card at ' + width + 'px, got ' + JSON.stringify(rendered))
      classicAssert(errs, probe && probe.groups === 16 && probe.rc === 4 && probe.z === 10 && probe.ghosts === 2 && probe.legend, 'sidebar @' + width + ' shows all ALS marks + legend, got ' + JSON.stringify(probe))
      classicAssert(errs, probe && probe.legendInside && probe.legendBottom <= probe.shellH && probe.figureOverflow === 0, 'sidebar @' + width + ': legend fully inside the pane, no horizontal overflow, got ' + JSON.stringify(probe))
      classicAssert(errs, probe && probe.boardH > 180 && probe.boardW > 180, 'sidebar @' + width + ': board keeps a usable size with the legend, got ' + JSON.stringify(probe && [probe.boardW, probe.boardH]))
    }
    add('classic ALS XY-Wing notation in sidebar: A/B/C + RC + Z + ghost target + legend fit 760/420 panes, board stays usable', errs.length === 0, '760 & 420: 16 groups, 4 RC, 10 Z, 2 ghosts; legend inside pane; board ≥ 180px', errs)
  }

  // ---- 5) no page errors ------------------------------------------------------
  {
    const errs = []
    const pageErrors = cdp.errorEvents.slice(errMark).map((e) => e.source + ': ' + e.text)
    classicAssert(errs, pageErrors.length === 0, 'no CDP exceptions/console errors: ' + pageErrors.slice(0, 5).join(' | '))
    // restore default light theme / viewport state for harness cleanliness
    add('classic errors', errs.length === 0, 'no CDP exceptions/console errors', errs)
  }

  const ok = checks.every((c) => c.ok)
  return { ok, checks, shots: shots.map((s) => ({ path: s.path, width: s.pngWidth, height: s.pngHeight, bytes: s.bytes })) }
}

/* ------------------------------------- multi-select marking + tag-with-cells (Mefr card) */

async function runVibeAutoRefChecks({ cdp, outDir }) {
  const seedText = fs.readFileSync(path.join(PLUGIN_ROOT, 'seed', 'Mefr.json'), 'utf8')
  const checks = []
  const shots = []
  const add = (id, ok, detail, errors) => checks.push({ id, ok: Boolean(ok), detail: detail || '', errors: errors || [] })
  const errMark = cdp.errorEvents.length
  const sleep2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const clickCell = async (cell) => {
    await evalAsync(cdp, `(() => {
      const el = document.querySelector('figure [data-cell="' + ${JSON.stringify(cell)} + '"]');
      if (!el) return false;
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return true;
    })()`)
    await sleep2(140)
  }
  const clickSel = async (sel) => {
    const ok = await evalAsync(cdp, `(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el || el.disabled) return false;
      if (typeof el.click === 'function') el.click();
      else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      return true;
    })()`)
    await sleep2(160)
    return ok
  }
  const readVibe = async () => evalAsync(cdp, `(() => {
    const f = document.querySelector('figure');
    const draft = String(window.__quoteDraft || '');
    const quotes = draft.match(/\\[[^\\]]*@[A-Za-z0-9_-]+#[0-9a-f]{8}\\]/g) || [];
    const tag = f && f.querySelector('[data-sb-tag-value]') ? f.querySelector('[data-sb-tag-value]').textContent : '';
    const refs = (window.__vibeRefs || []).map((p) => ({ stateId: p.stateId, selection: Array.isArray(p.selection) ? p.selection.slice() : [] }));
    const live = (window.__livePosts || []).map((p) => ({
      stateId: p.state && p.state.stateId, purpose: p.state && p.state.purpose, variant: p.state && p.state.variant,
      givens: p.state && p.state.givens ? Object.keys(p.state.givens).length : 0, sessionId: p.sessionId,
    }));
    const sel = [...document.querySelectorAll('figure [data-sb-selection]')].map((el) => el.getAttribute('data-sb-selection-cell')).sort();
    const fb = f ? f.querySelector('[data-sb-tag-feedback]') : null;
    const snapshots = (window.__snapshots || []).map((p) => ({
      purpose: p.purpose, stateId: p.stateId,
      selection: p.snapshot && Array.isArray(p.snapshot.selection) ? p.snapshot.selection.slice() : [],
      ref: p.snapshot && p.snapshot.ref, tag: p.snapshot && p.snapshot.tag,
    }));
    const active = document.activeElement;
    const activeTag = active ? String(active.tagName || '').toUpperCase() : '';
    const activeInFigure = Boolean(f && active && f.contains(active));
    return {
      tag, draft, quotes, selected: sel, snapshots,
      inserted: (window.__insertedTags || []).map((x) => ({ via: x.via, ref: x.ref || '', text: x.text || '', cells: Array.isArray(x.cells) ? x.cells.slice() : [], label: x.label || '' })),
      refs, live, feedback: fb ? fb.textContent : '', pinCount: document.querySelectorAll('[data-sb-pin]').length,
      multi: (f && f.querySelector('[data-sb-selected]') || {}).getAttribute ? f.querySelector('[data-sb-selected]').getAttribute('data-sb-multi-selection') : null,
      activeTag, activeInFigure, cardFocused: Boolean(f && f.matches(':focus-within')),
      toolbar: Boolean(f && f.querySelector('[data-sb-toolbar]')),
    };
  })()`)

  // Fresh render: latest card syncs live; nothing touches the composer.
  const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(seedText) + ', 760, { sessionId: "sess-vibe" })')
  await sleep2(700)
  const initial = await readVibe()
  {
    const errs = []
    classicAssert(errs, rendered && rendered.ok, 'vibe card rendered')
    classicAssert(errs, /^@Mefr#[0-9a-f]{8}$/.test(initial.tag || ''), 'base tag present, got ' + JSON.stringify(initial.tag))
    classicAssert(errs, initial.live.length >= 1, 'latest card posted its live state, got ' + JSON.stringify(initial.live))
    const lp = initial.live[initial.live.length - 1]
    classicAssert(errs, lp && lp.purpose === 'live' && lp.variant === 'classic' && lp.givens === 23 && lp.sessionId === 'sess-vibe', 'live post carries purpose=live, classic, 23 givens, sessionId, got ' + JSON.stringify(lp))
    classicAssert(errs, lp && initial.tag === '@Mefr#' + lp.stateId, 'live stateId matches the card tag, got ' + JSON.stringify({ tag: initial.tag, live: lp && lp.stateId }))
    classicAssert(errs, initial.draft === '' && initial.refs.length === 0 && initial.inserted.length === 0, 'nothing inserted before selection, got ' + JSON.stringify({ draft: initial.draft, refs: initial.refs.length, inserted: initial.inserted.length }))
    add('multi-mark: latest card one-way live sync; no composer quote before selection', errs.length === 0, 'live purpose=live/classic/23 givens; tag matches; draft/refs empty', errs)
  }

  // Single click selects a cell only; never inserts a quote.
  await clickCell('r1c2')
  await sleep2(650)
  const single = await readVibe()
  {
    const errs = []
    classicAssert(errs, JSON.stringify(single.selected) === JSON.stringify(['r1c2']), 'single click selects one cell, got ' + JSON.stringify(single.selected))
    classicAssert(errs, single.draft === '' && single.quotes.length === 0 && single.inserted.length === 0 && single.refs.length === 0, 'single-cell selection inserts no quote/reference, got ' + JSON.stringify({ draft: single.draft, inserted: single.inserted.length, refs: single.refs.length }))
    add('multi-mark: single select does not insert anything', errs.length === 0, 'selected r1c2; draft empty; 0 refs/inserts', errs)
  }
  await evalAsync(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })); true`)
  await sleep2(160)

  // Multi-select two cells = marking cells to focus on: NO auto quote / reference / focus steal.
  await clickSel('figure [data-sb-multi-toggle]')
  await clickCell('r2c1')
  await clickCell('r2c2')
  await sleep2(760)
  const two = await readVibe()
  {
    const errs = []
    classicAssert(errs, JSON.stringify(two.selected) === JSON.stringify(['r2c1', 'r2c2']) && two.multi === 'true', 'multi-select marks r2c1+r2c2, got ' + JSON.stringify({ selected: two.selected, multi: two.multi }))
    classicAssert(errs, two.draft === '' && two.quotes.length === 0 && two.inserted.length === 0 && two.refs.length === 0, 'multi-select inserts NO composer quote/reference (marking only), got ' + JSON.stringify({ draft: two.draft, inserted: two.inserted.length, refs: two.refs.length }))
    classicAssert(errs, two.activeTag !== 'INPUT' && two.activeTag !== 'TEXTAREA' && two.cardFocused === true, 'focus stays on the board (composer not focused), got ' + JSON.stringify({ activeTag: two.activeTag, activeInFigure: two.activeInFigure, cardFocused: two.cardFocused }))
    add('multi-mark: multi-select r2c1+r2c2 only marks cells — no auto quote/reference, focus + selection stay on the board', errs.length === 0, 'selected r2c1,r2c2; draft/refs/inserts empty; card keeps focus', errs)
  }

  // Add a third cell; still no composer activity.
  await clickCell('r2c3')
  await sleep2(700)
  const three = await readVibe()
  {
    const errs = []
    classicAssert(errs, JSON.stringify(three.selected) === JSON.stringify(['r2c1', 'r2c2', 'r2c3']), '3 cells marked, got ' + JSON.stringify(three.selected))
    classicAssert(errs, three.draft === '' && three.inserted.length === 0 && three.refs.length === 0, 'adding a cell does not insert anything, got ' + JSON.stringify({ draft: three.draft, inserted: three.inserted.length, refs: three.refs.length }))
    add('multi-mark: adding r2c3 keeps marking silently (no quote, no reference)', errs.length === 0, 'selected r2c1,r2c2,r2c3; draft empty; 0 inserts/refs', errs)
  }

  // 记录 with multi-selection → tag carries cells: @Mefr#stateId:record[r2c1,r2c2,r2c3]; snapshot.selection saved; selection stays.
  await clickSel('figure [data-sb-tag-action="record"]')
  await sleep2(420)
  const recTag = await readVibe()
  {
    const errs = []
    const expected = '@Mefr#' + initial.tag.slice(6) + ':record[r2c1,r2c2,r2c3]'
    const ins = recTag.inserted.filter((x) => x.via === 'reference').pop()
    classicAssert(errs, ins && ins.ref === expected && ins.cells.join(',') === 'r2c1,r2c2,r2c3' && ins.label.includes('r2c1,r2c2,r2c3'), '记录 tag includes the multi-selected cells, got ' + JSON.stringify(ins))
    classicAssert(errs, recTag.snapshots.length === 1 && recTag.snapshots[0].purpose === 'record' && JSON.stringify(recTag.snapshots[0].selection) === JSON.stringify(['r2c1', 'r2c2', 'r2c3']), 'record snapshot saves selection, got ' + JSON.stringify(recTag.snapshots))
    classicAssert(errs, JSON.stringify(recTag.selected) === JSON.stringify(['r2c1', 'r2c2', 'r2c3']) && recTag.multi === 'true' && /已插入「记录」tag/.test(recTag.feedback || ''), 'selection survives the tag click; feedback confirms insert, got ' + JSON.stringify({ sel: recTag.selected, multi: recTag.multi, fb: recTag.feedback }))
    classicAssert(errs, recTag.draft === '' && recTag.quotes.length === 0 && recTag.refs.length === 0, 'tag click inserts a reference chip, not a composer quote, got ' + JSON.stringify({ draft: recTag.draft, refs: recTag.refs.length }))
    add('tag-cells: 记录 with r2c1,r2c2,r2c3 marked → @Mefr#…:record[r2c1,r2c2,r2c3]; snapshot.selection saved; selection kept', errs.length === 0, 'ref = ' + expected + '; selection preserved; no composer quote', errs)
  }

  // 分析 with the same multi-selection → tag includes cells too; sorted regardless of click order.
  await clickSel('figure [data-sb-tag-action="analyze"]')
  await sleep2(420)
  const anTag = await readVibe()
  {
    const errs = []
    const expected = '@Mefr#' + initial.tag.slice(6) + ':analyze[r2c1,r2c2,r2c3]'
    const ins = anTag.inserted.filter((x) => x.via === 'reference').pop()
    classicAssert(errs, ins && ins.ref === expected && ins.cells.join(',') === 'r2c1,r2c2,r2c3', '分析 tag includes the marked cells, got ' + JSON.stringify(ins))
    const anSnap = anTag.snapshots[anTag.snapshots.length - 1]
    classicAssert(errs, anTag.snapshots.length === 2 && anSnap.purpose === 'analyze' && JSON.stringify(anSnap.selection) === JSON.stringify(['r2c1', 'r2c2', 'r2c3']), 'analyze snapshot saves selection, got ' + JSON.stringify(anTag.snapshots))
    classicAssert(errs, JSON.stringify(anTag.selected) === JSON.stringify(['r2c1', 'r2c2', 'r2c3']), 'selection still present after 分析, got ' + JSON.stringify(anTag.selected))
    add('tag-cells: 分析 with marked cells → @Mefr#…:analyze[r2c1,r2c2,r2c3]; snapshot.selection; selection kept', errs.length === 0, 'ref = ' + expected + '; snapshot selection 3 cells', errs)
  }
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-tag-cells-760.png')))

  // 提示 with an out-of-order multi-selection (r2c3 then r2c1) → cells sorted row-major; tag includes them.
  await clickCell('r2c2') // toggle r2c2 off → r2c1+r2c3
  await clickCell('r2c2') // back on (deterministic 3 cells regardless of prior state)
  await clickCell('r2c1') // toggle off
  await clickCell('r2c1') // back on
  await clickCell('r2c3') // toggle off
  await clickCell('r2c3') // back on
  await sleep2(160)
  await clickSel('figure [data-sb-tag-action="hint"]')
  await sleep2(420)
  const hintTag = await readVibe()
  {
    const errs = []
    const expected = '@Mefr#' + initial.tag.slice(6) + ':hint[r2c1,r2c2,r2c3]'
    const ins = hintTag.inserted.filter((x) => x.via === 'reference').pop()
    classicAssert(errs, ins && ins.ref === expected && ins.cells.join(',') === 'r2c1,r2c2,r2c3', '提示 tag includes the marked cells sorted row-major, got ' + JSON.stringify(ins))
    const hintSnap = hintTag.snapshots[hintTag.snapshots.length - 1]
    classicAssert(errs, hintTag.snapshots.length === 3 && hintSnap.purpose === 'hint' && JSON.stringify(hintSnap.selection) === JSON.stringify(['r2c1', 'r2c2', 'r2c3']), 'hint snapshot saves selection, got ' + JSON.stringify(hintTag.snapshots))
    classicAssert(errs, hintTag.selected.length === 3 && /已插入「提示」tag/.test(hintTag.feedback || ''), 'selection survives 提示; feedback confirms, got ' + JSON.stringify({ sel: hintTag.selected, fb: hintTag.feedback }))
    add('tag-cells: 提示 with marked cells → @Mefr#…:hint[r2c1,r2c2,r2c3] (cells sorted, snapshot.selection)', errs.length === 0, 'ref = ' + expected + '; selection 3 cells kept', errs)
  }

  // Single-cell selection → plain tag without cells (backward compatible).
  await evalAsync(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })); true`)
  await sleep2(140)
  await clickCell('r1c2')
  await sleep2(140)
  // single click on a filled cell switches highlight; click an empty cell to select it if needed
  await clickCell('r3c1')
  await sleep2(160)
  // leave multi-select off? multi is still on from before; Escape turned it off; ensure single plain selection
  await clickSel('figure [data-sb-tag-action="hint"]')
  await sleep2(420)
  const singleTag = await readVibe()
  {
    const errs = []
    const plain = '@Mefr#' + initial.tag.slice(6) + ':hint'
    const ins = singleTag.inserted.filter((x) => x.via === 'reference').pop()
    classicAssert(errs, ins && ins.ref === plain && ins.cells.length === 0, 'single-cell selection keeps the plain tag without [cells], got ' + JSON.stringify(ins))
    const singleSnap = singleTag.snapshots[singleTag.snapshots.length - 1]
    classicAssert(errs, singleTag.snapshots.length === 4 && singleSnap.purpose === 'hint' && singleSnap.selection.length === 0, 'single-cell snapshot has no selection array, got ' + JSON.stringify(singleTag.snapshots))
    add('tag-cells: single-cell / no multi-selection keeps plain @Mefr#…:hint (no [cells])', errs.length === 0, 'ref = ' + plain + '; no cells', errs)
  }

  // Fallback plain-text insertion (addReferences unavailable) also carries the cells.
  await evalAsync(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })); true`)
  await sleep2(160)
  await clickSel('figure [data-sb-multi-toggle]')
  await clickCell('r2c2')
  await clickCell('r2c4')
  await sleep2(180)
  await evalAsync(cdp, `(() => { window.__tagMode = 'fallback'; return true })()`)
  await clickSel('figure [data-sb-tag-action="analyze"]')
  await sleep2(420)
  const fallbackTag = await readVibe()
  {
    const errs = []
    const expected = '@Mefr#' + initial.tag.slice(6) + ':analyze[r2c2,r2c4]'
    const ins = fallbackTag.inserted.filter((x) => x.via === 'text').pop()
    classicAssert(errs, ins && ins.text.trim() === expected, 'fallback plain-text insertion keeps cells in the tag, got ' + JSON.stringify(ins))
    classicAssert(errs, fallbackTag.draft.trim() === expected && /已插入纯文本 tag/.test(fallbackTag.feedback || ''), 'draft gets the plain-text tag with cells; feedback says 纯文本, got ' + JSON.stringify({ draft: fallbackTag.draft, fb: fallbackTag.feedback }))
    classicAssert(errs, JSON.stringify(fallbackTag.selected) === JSON.stringify(['r2c2', 'r2c4']), 'selection survives fallback insertion, got ' + JSON.stringify(fallbackTag.selected))
    add('tag-cells: fallback plain-text tag also keeps [r2c2,r2c4]; draft + selection preserved', errs.length === 0, 'draft = ' + expected + '; selection 2 cells', errs)
  }

  {
    const errs = []
    const pageErrors = cdp.errorEvents.slice(errMark).map((e) => e.source + ': ' + e.text)
    classicAssert(errs, pageErrors.length === 0, 'no CDP exceptions/console errors during multi-mark/tag flow: ' + pageErrors.slice(0, 5).join(' | '))
    add('vibe errors', errs.length === 0, 'no CDP exceptions/console errors', errs)
  }
  return { ok: checks.every((c) => c.ok), checks, shots: shots.map((s) => ({ path: s.path, width: s.pngWidth, height: s.pngHeight, bytes: s.bytes })) }
}

async function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (err) {
    logErr('[FAIL] arguments: ' + err.message)
    logErr(usage())
    return 2
  }
  if (opts.help) {
    console.log(usage())
    return 0
  }

  const uiDir = __dirname
  const clientPath = path.join(PLUGIN_ROOT, 'client.js')
  if (!fs.existsSync(clientPath)) throw new Error('plugin client not found: ' + clientPath)

  // Specs
  let specPaths
  if (opts.classic) {
    specPaths = []
  } else if (opts.specs.length > 0) {
    specPaths = opts.specs.map((p) => path.resolve(process.cwd(), p))
  } else {
    specPaths = [path.join(PLUGIN_ROOT, 'examples', 'hint-H.json')]
    const fixturesDir = path.join(uiDir, 'fixtures')
    if (fs.existsSync(fixturesDir)) {
      for (const name of fs.readdirSync(fixturesDir).sort()) {
        if (name.endsWith('.json')) specPaths.push(path.join(fixturesDir, name))
      }
    }
  }
  const specs = []
  const seenNames = new Map()
  for (const specPath of specPaths) {
    if (!fs.existsSync(specPath)) throw new Error('spec file not found: ' + specPath)
    const text = fs.readFileSync(specPath, 'utf8')
    let raw
    try {
      raw = JSON.parse(text)
    } catch (err) {
      throw new Error('bad JSON in ' + specPath + ': ' + err.message)
    }
    let name = path.basename(specPath, path.extname(specPath))
    if (seenNames.has(name)) {
      const n = seenNames.get(name) + 1
      seenNames.set(name, n)
      name = name + '-' + String(n)
    } else {
      seenNames.set(name, 1)
    }
    specs.push({ path: specPath, name, text, raw })
  }

  const outDir = opts.out ? path.resolve(process.cwd(), opts.out) : path.join(WORKSPACE_ROOT, 'artifacts', 'ui-card')
  fs.mkdirSync(outDir, { recursive: true })
  const widths = opts.widths
  const hintH = specs.find((s) => s.name === 'hint-H')

  // Pure self-tests (always run in normal mode too)
  const selfTest = runSelfTests({ hintHRaw: hintH ? hintH.raw : undefined })
  if (opts.selfTest) {
    let failed = 0
    for (const c of selfTest.cases) {
      if (c.ok) log('[PASS] self-test / ' + c.name + (c.detail ? ' — ' + c.detail : ''))
      else {
        failed += 1
        log('[FAIL] self-test / ' + c.name)
        c.errors.slice(0, 12).forEach((e) => log('       ' + e))
      }
    }
    log('Self-test: ' + String(selfTest.cases.length) + ' cases, ' + String(failed) + ' failed')
    if (JSON_OUT) console.log(JSON.stringify({ ok: selfTest.ok, cases: selfTest.cases }, null, 2))
    return failed === 0 ? 0 : 1
  }

  const report = {
    ok: false, generatedAt: new Date().toISOString(), outDir, widths,
    specs: specs.map((s) => ({ name: s.name, path: s.path })),
    selfTest: { ok: selfTest.ok, cases: selfTest.cases },
    chrome: null, runs: [], showcase: [], pin: [], sidebar: [], dark: null, failures: [],
  }
  for (const c of selfTest.cases) {
    if (!c.ok) {
      const line = 'self-test / ' + c.name + (c.errors.length ? ': ' + c.errors[0] : '')
      report.failures.push(line)
    }
  }

  let deps = null
  let tmpRoot = null
  let profileDir = null
  let child = null
  let cdp = null
  let exitCode = 1

  const cleanup = async () => {
    if (cdp) {
      try {
        await Promise.race([cdp.send('Browser.close'), sleep(900)])
      } catch {}
      try {
        cdp.ws.close()
      } catch {}
      cdp = null
    }
    if (child) {
      await sleep(250)
      if (child.exitCode === null) {
        try {
          process.kill(-child.pid, 'SIGTERM')
        } catch {
          try { child.kill('SIGTERM') } catch {}
        }
        for (let i = 0; i < 25 && child.exitCode === null; i += 1) await sleep(100)
        if (child.exitCode === null) {
          try {
            process.kill(-child.pid, 'SIGKILL')
          } catch {
            try { child.kill('SIGKILL') } catch {}
          }
        }
      }
      child = null
    }
    if (!opts.keep) {
      await sleep(150)
      for (const dir of [tmpRoot, profileDir]) {
        if (!dir) continue
        try {
          fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 })
        } catch {}
      }
      tmpRoot = null
      profileDir = null
    }
  }

  try {
    // self-test failure still runs the browser, but the final exit is 1
    deps = ensureDeps()
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-ui-harness-'))
    profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-ui-profile-'))
    const built = await buildHarness({ deps, tmpRoot, clientPath, uiDir })
    const chromePath = findChrome(opts.chrome || null)

    const port = await getFreePort()
    const launched = await launchChrome(chromePath, port, profileDir)
    child = launched.child
    const version = await waitForCdp(port, child, launched.getStderr)
    report.chrome = { path: chromePath, port, browser: version.Browser || null }
    log('sudoku-board ui-check')
    log('  chrome : ' + chromePath + (version.Browser ? ' (' + version.Browser + ')' : '') + ' on port ' + String(port))
    log('  deps   : ' + deps.depsRoot)
    log('  build  : bundle ' + String(Math.round(built.bundleBytes / 1024)) + ' KB in ' + tmpRoot)
    log('  out    : ' + outDir)
    log('  specs  : ' + specs.map((s) => s.name).join(', '))
    log('  widths : ' + widths.join('px, ') + 'px')
    log('')
    for (const c of selfTest.cases) {
      if (c.ok) log('[PASS] self-test / ' + c.name + (c.detail ? ' — ' + c.detail : ''))
      else {
        log('[FAIL] self-test / ' + c.name + (c.errors.length ? ': ' + c.errors[0] : ''))
        c.errors.slice(0, 8).forEach((e) => log('       ' + e))
      }
    }
    log('')

    const pageTarget = await findPageTarget(port)
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true })
      ws.addEventListener('error', () => reject(new Error('CDP websocket failed to open')), { once: true })
    })
    cdp = new CDP(ws)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Log.enable')
    const probeSrc = fs.readFileSync(path.join(uiDir, 'probe.js'), 'utf8')
    const url = pathToFileURL(built.htmlPath).href
    const nav = await cdp.send('Page.navigate', { url })
    if (nav && nav.errorText) throw new Error('Page.navigate failed: ' + nav.errorText)
    try {
      await waitForHarness(cdp)
    } catch (err) {
      const loadErrors = cdp.errorEvents.map((e) => e.source + ': ' + e.text)
      throw new Error(err.message + (loadErrors.length ? ' — page errors: ' + loadErrors.join(' | ') : ''))
    }
    await sleep(120)

    if (opts.classic) {
      log('  mode   : classic (seed/Mefr.json)')
      const classicReport = await runClassicChecks({ cdp, outDir })
      const vibeReport = await runVibeAutoRefChecks({ cdp, outDir })
      classicReport.checks = classicReport.checks.concat(vibeReport.checks)
      classicReport.shots = classicReport.shots.concat(vibeReport.shots)
      classicReport.ok = classicReport.checks.every((c) => c.ok)
      report.classic = classicReport
      for (const check of classicReport.checks) {
        if (check.ok) log('[PASS] classic / ' + check.id + (check.detail ? ' — ' + check.detail : ''))
        else {
          log('[FAIL] classic / ' + check.id + (check.detail ? ' — ' + check.detail : ''))
          check.errors.slice(0, 12).forEach((e) => log('       ' + e))
          report.failures.push('classic / ' + check.id + ': ' + (check.errors[0] || 'failed'))
        }
      }
      for (const shot of classicReport.shots) log('       screenshot: ' + shot.path + ' (' + String(Math.round(shot.bytes / 1024)) + ' KB, ' + String(shot.width) + '×' + String(shot.height) + ')')
      const okCount = classicReport.checks.filter((c) => c.ok).length
      report.ok = selfTest.ok && classicReport.ok
      exitCode = report.ok ? 0 : 1
      log('')
      log((exitCode === 0 ? 'PASS: ' : 'FAIL: ') + String(okCount) + '/' + String(classicReport.checks.length) + ' classic checks, ' + String(classicReport.shots.length) + ' screenshots → ' + outDir)
      if (JSON_OUT) console.log(JSON.stringify(report, null, 2))
      return exitCode
    }

    // Always verify the H expectations on the built client too (self-test above
    // already covers synthetic + H geometry; this catches a different H file).
    for (const spec of specs) {
      let expected
      try {
        expected = expectedFromRaw(spec.raw)
      } catch (err) {
        report.failures.push(spec.name + ' / expectation: ' + err.message)
        log('[FAIL] ' + spec.name + ' / expectation — ' + err.message)
        continue
      }
      for (let wi = 0; wi < widths.length; wi += 1) {
        const width = widths[wi]
        expected.__requestedWidth = width
        const label = spec.name + ' @ ' + String(width) + 'px'
        const shotPath = path.join(outDir, spec.name + '-' + String(width) + '.png')
        const run = { label, spec: spec.name, width, screenshot: null, checks: [], ok: false }
        try {
          const doReset = wi === 0
          const { results, screenshot, snapshot } = await renderAndCheck({
            cdp, probeSrc, spec, expected, width, outPath: shotPath, doReset, clientPath,
          })
          run.screenshot = { path: shotPath, ...screenshot }
          run.checks = results
          run.ok = results.every((r) => r.ok)
          run.stats = {
            figure: snapshot.figure ? { width: snapshot.figure.rect.width, height: snapshot.figure.rect.height } : null,
            svg: snapshot.svg && snapshot.svg.rect ? { width: snapshot.svg.rect.width, height: snapshot.svg.rect.height } : null,
            texts: snapshot.texts ? snapshot.texts.length : 0,
            lines: snapshot.lines ? snapshot.lines.length : 0,
            borders: expected.borders.size,
          }
          for (const r of results) {
            if (r.ok) {
              log('[PASS] ' + label + ' / ' + r.id + (r.detail ? ' — ' + r.detail : ''))
            } else {
              const first = r.errors[0] || ''
              report.failures.push(label + ' / ' + r.id + ': ' + first)
              log('[FAIL] ' + label + ' / ' + r.id + ' — ' + (r.detail || '') + (r.detail ? '; ' : '') + r.errors.length + ' problem(s)')
              const show = r.errors.slice(0, 16)
              show.forEach((e) => log('       ' + e))
              if (r.errors.length > show.length) log('       … ' + String(r.errors.length - show.length) + ' more (see --json)')
            }
          }
          log('       screenshot: ' + shotPath + ' (' + String(Math.round(screenshot.bytes / 1024)) + ' KB, ' + String(screenshot.pngWidth) + '×' + String(screenshot.pngHeight) + ')')
        } catch (err) {
          const msg = err && err.message ? err.message : String(err)
          run.error = msg
          report.failures.push(label + ' / run: ' + msg)
          log('[FAIL] ' + label + ' / run — ' + msg)
          try {
            run.pageErrors = cdp.errorEvents.slice(-10)
          } catch {}
        }
        report.runs.push(run)
      }
    }

    // Optional showcase screenshots: selection + toolbar + one edit on the H example.
    if (hintH) {
      for (const width of [760, 420]) {
        const shotPath = path.join(outDir, 'interactive-toolbar-' + String(width) + '.png')
        try {
          const shot = await captureShowcase(cdp, { spec: hintH, width, outPath: shotPath, cell: 'r5c1' })
          report.showcase.push({ width, ...shot })
          log('[shot] interactive-toolbar @ ' + String(width) + 'px — ' + JSON.stringify(shot.info))
        } catch (err) {
          log('[warn] showcase @ ' + String(width) + 'px — ' + (err && err.message ? err.message : String(err)))
        }
      }
    }

    // Sticky pin checks: latest card pins above the scrollport top, older card
    // does not, and scroll back / 取消固定 / tap-board-to-return all behave.
    let pinChecksPass = true
    if (hintH) {
      for (const width of [760, 420]) {
        const expected = expectedFromRaw(hintH.raw)
        const pin = await runPinTest(cdp, { spec: hintH, width })
        const result = checkPin({ expected, pin, cdpErrors: pin.cdpErrors || [] })
        report.pin.push({ width, result })
        if (result.ok) {
          log('[PASS] pin @ ' + String(width) + 'px / ' + result.id + (result.detail ? ' — ' + result.detail : ''))
        } else {
          pinChecksPass = false
          report.failures.push('pin @ ' + String(width) + 'px / ' + result.id + ': ' + (result.errors[0] || ''))
          log('[FAIL] pin @ ' + String(width) + 'px / ' + result.id + ' — ' + (result.detail || '') + '; ' + result.errors.length + ' problem(s)')
          result.errors.slice(0, 16).forEach((e) => log('       ' + e))
        }
      }
      // Desktop (emulated 1400×900): larger default panel, button drag, zoom, keyboard edit.
      try {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
        await sleep(240)
        const expectedD = expectedFromRaw(hintH.raw)
        const pinD = await runPinDesktopTest(cdp, { spec: hintH, width: 760 })
        const resultD = checkPinDesktop({ expected: expectedD, pin: pinD, cdpErrors: pinD.cdpErrors || [] })
        report.pin.push({ width: 'desktop', result: resultD })
        if (resultD.ok) {
          log('[PASS] pin @ desktop 1400×900 / ' + resultD.id + (resultD.detail ? ' — ' + resultD.detail : ''))
        } else {
          pinChecksPass = false
          report.failures.push('pin @ desktop / ' + resultD.id + ': ' + (resultD.errors[0] || ''))
          log('[FAIL] pin @ desktop 1400×900 / ' + resultD.id + ' — ' + (resultD.detail || '') + '; ' + resultD.errors.length + ' problem(s)')
          resultD.errors.slice(0, 16).forEach((e) => log('       ' + e))
        }
      } catch (err) {
        pinChecksPass = false
        const msg = err && err.message ? err.message : String(err)
        report.failures.push('pin @ desktop: ' + msg)
        log('[FAIL] pin @ desktop 1400×900 — ' + msg)
      } finally {
        try { await cdp.send('Emulation.clearDeviceMetricsOverride') } catch { /* ignore */ }
        await sleep(240)
      }
    }

    // Right-sidebar editor checks: same interactive board component, narrow
    // sidebar pane, live sync to /sudoku-board/sidebar, tags + error retry.
    let sidebarChecksPass = true
    try {
      const seedCard = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'seed', 'current-board.json'), 'utf8'))
      const seedExpected = expectedFromRaw(seedCard)
      for (const width of [760, 420, 360]) {
        const sb = await runSidebarTest(cdp, { card: seedCard, expected: seedExpected, width })
        const result = checkSidebar({ expected: seedExpected, sidebar: sb, cdpErrors: sb.cdpErrors || [] })
        report.sidebar.push({ width, result })
        if (result.ok) {
          log('[PASS] sidebar @ ' + String(width) + 'px / ' + result.id + (result.detail ? ' — ' + result.detail : ''))
        } else {
          sidebarChecksPass = false
          report.failures.push('sidebar @ ' + String(width) + 'px / ' + result.id + ': ' + (result.errors[0] || ''))
          log('[FAIL] sidebar @ ' + String(width) + 'px / ' + result.id + ' — ' + (result.detail || '') + '; ' + result.errors.length + ' problem(s)')
          result.errors.slice(0, 16).forEach((e) => log('       ' + e))
        }
      }
      for (const width of [760, 420]) {
        try {
          const shotPath = path.join(outDir, 'sidebar-board-' + String(width) + '.png')
          const shot = await captureSidebarShowcase(cdp, { card: seedCard, width, outPath: shotPath })
          report.showcase.push({ kind: 'sidebar', width, ...shot })
          log('[shot] sidebar-board @ ' + String(width) + 'px — ' + JSON.stringify(shot.info))
        } catch (err) {
          log('[warn] sidebar showcase @ ' + String(width) + 'px — ' + (err && err.message ? err.message : String(err)))
        }
      }
    } catch (err) {
      sidebarChecksPass = false
      report.failures.push('sidebar checks: ' + (err && err.message ? err.message : String(err)))
      log('[FAIL] sidebar checks — ' + (err && err.message ? err.message : String(err)))
    }

    if (hintH) {
      for (const width of [760, 420]) {
        const shotPath = path.join(outDir, 'pinned-board-' + String(width) + '.png')
        try {
          const shot = await capturePinShowcase(cdp, { spec: hintH, width, outPath: shotPath })
          report.showcase.push({ kind: 'pin', width, ...shot })
          log('[shot] pinned-board @ ' + String(width) + 'px — ' + JSON.stringify(shot.info))
        } catch (err) {
          log('[warn] pin showcase @ ' + String(width) + 'px — ' + (err && err.message ? err.message : String(err)))
        }
        try {
          const miniPath = path.join(outDir, 'pinned-board-mini-' + String(width) + '.png')
          const miniShot = await capturePinMiniShowcase(cdp, { spec: hintH, width, outPath: miniPath })
          report.showcase.push({ kind: 'pin-mini', width, ...miniShot })
          log('[shot] pinned-board-mini @ ' + String(width) + 'px — ' + JSON.stringify(miniShot.info))
        } catch (err) {
          log('[warn] pin mini showcase @ ' + String(width) + 'px — ' + (err && err.message ? err.message : String(err)))
        }
        if (width === 420) {
          try {
            const editPath = path.join(outDir, 'pinned-board-edit-' + String(width) + '.png')
            const editShot = await capturePinEditShowcase(cdp, { spec: hintH, width, outPath: editPath })
            report.showcase.push({ kind: 'pin-edit', width, ...editShot })
            log('[shot] pinned-board-edit @ ' + String(width) + 'px — ' + JSON.stringify(editShot.info))
          } catch (err) {
            log('[warn] pin edit showcase @ ' + String(width) + 'px — ' + (err && err.message ? err.message : String(err)))
          }
        }
      }
    }

    // Dark-theme check: same board under body[data-ds-dark-theme], with a dark screenshot.
    let darkChecksPass = true
    if (hintH) {
      try {
        const darkPath = path.join(outDir, 'dark-mode-760.png')
        const dark = await runDarkCheck(cdp, { spec: hintH, outPath: darkPath })
        report.dark = dark
        if (dark.errors.length) {
          darkChecksPass = false
          report.failures.push('dark @ 760px / theme: ' + dark.errors[0])
          log('[FAIL] dark @ 760px / theme — ' + dark.errors.length + ' problem(s)')
          dark.errors.slice(0, 16).forEach((e) => log('       ' + e))
        } else {
          log('[PASS] dark @ 760px / theme — ' + (dark.notes || []).join('; '))
        }
        if (dark.screenshot) log('       screenshot: ' + darkPath + ' (' + String(Math.round(dark.screenshot.bytes / 1024)) + ' KB)')
      } catch (err) {
        darkChecksPass = false
        const msg = err && err.message ? err.message : String(err)
        report.failures.push('dark @ 760px: ' + msg)
        log('[FAIL] dark @ 760px — ' + msg)
      }
    }

    const allChecksPass = report.runs.every((r) => r.ok && r.checks.every((c) => c.ok)) && pinChecksPass && sidebarChecksPass && darkChecksPass
    exitCode = selfTest.ok && allChecksPass && report.runs.length > 0 ? 0 : 1
    report.ok = exitCode === 0

    log('')
    const checkCount = report.runs.reduce((n, r) => n + r.checks.length, 0)
    const passCount = report.runs.reduce((n, r) => n + r.checks.filter((c) => c.ok).length, 0)
    const shotCount = report.runs.filter((r) => r.screenshot).length
    const pinPass = report.pin.filter((x) => x.result && x.result.ok).length
    const pinTotal = report.pin.length
    const sidebarPass = report.sidebar.filter((x) => x.result && x.result.ok).length
    const sidebarTotal = report.sidebar.length
    if (exitCode === 0) {
      log('PASS: ' + String(report.runs.length) + ' runs, ' + String(checkCount) + ' checks, ' + String(shotCount) + ' screenshots, ' + String(pinPass) + '/' + String(pinTotal) + ' pin checks, ' + String(sidebarPass) + '/' + String(sidebarTotal) + ' sidebar checks → ' + outDir)
    } else {
      log('FAIL: ' + String(report.failures.length) + ' failure(s) across ' + String(report.runs.length) + ' runs (' + String(passCount) + '/' + String(checkCount) + ' checks passed, ' + String(pinPass) + '/' + String(pinTotal) + ' pin checks, ' + String(sidebarPass) + '/' + String(sidebarTotal) + ' sidebar checks); screenshots → ' + outDir)
      report.failures.slice(0, 30).forEach((f) => log('[FAIL] ' + f))
    }
  } catch (err) {
    const msg = err && err.message ? err.message : String(err)
    report.failures.push('setup: ' + msg)
    report.ok = false
    log('[FAIL] setup: ' + msg)
    if (process.env.UI_STACK) console.error(err && err.stack)
    exitCode = 1
  } finally {
    await cleanup()
    if (opts.keep) {
      const kept = []
      if (tmpRoot) kept.push('harness=' + tmpRoot)
      if (profileDir) kept.push('profile=' + profileDir)
      if (kept.length) log('[keep] ' + kept.join('  '))
    }
  }

  if (JSON_OUT) {
    console.log(JSON.stringify(report, null, 2))
  }
  return exitCode
}

main().then((code) => {
  process.exitCode = typeof code === 'number' ? code : 1
}).catch((err) => {
  console.error('[FAIL] uncaught: ' + (err && err.stack ? err.stack : String(err)))
  process.exitCode = 1
})
