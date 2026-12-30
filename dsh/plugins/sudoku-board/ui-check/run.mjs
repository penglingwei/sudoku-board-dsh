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
      await press('t');
      const modeKeyT = readTool();
      await press('r');
      const modeKeyR = readTool();
      await press('a');
      const modeKeyA = readTool();
      await press('s');
      const modeKeyS = readTool();
      await press('d');
      const modeKeyD = readTool();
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
      // numeric keys inside 颜色 mode pick a swatch (2 = magenta on the selected cell),
      // then shared 撤销 restores the paint; the value/tag/candidates never change.
      await press('2');
      const colorDigitApplied = {
        magentaPressed: (() => { const el = f.querySelector('[data-sb-option="color:m"]'); return el ? el.getAttribute('aria-pressed') === 'true' : null })(),
        valueStill: txt('[data-sb-value="' + cell + '"]'),
        tagUnchanged: txt('[data-sb-tag-value]') === tagBeforeColorDigit,
        candidateAbsent: !f.querySelector('[data-sb-candidate="' + cell + ':2"]'),
      };
      await press('z');
      const colorDigitIgnored = {
        valueStill: txt('[data-sb-value="' + cell + '"]'),
        tagUnchanged: txt('[data-sb-tag-value]') === tagBeforeColorDigit,
        candidateAbsent: !f.querySelector('[data-sb-candidate="' + cell + ':2"]'),
        undone: true,
        applied: colorDigitApplied,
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

      // 重做 (2026-12-27 late) = ONE click: appends a 重启 node at the end of the timeline
      // and restores 题目最初. No armed/confirm state: the label must stay 重做 and the
      // board/timeline must already show the restart after a single click; the earlier
      // steps stay in the timeline and the draft keeps the timeline (refresh survives).
      const resetBtn = f.querySelector('[data-sb-reset]');
      let resetLabel = null;
      let armedText = null;
      let armedFeedback = null;
      if (resetBtn) {
        resetLabel = resetBtn.textContent;
        resetBtn.click();
        await sleep(160);
        const after = f.querySelector('[data-sb-reset]');
        armedText = after ? after.textContent : null;
        armedFeedback = txt('[data-sb-tag-feedback]');
      }
      f = fig();
      let draftKept = false;
      let restartBlock = null;
      let timelineBlocks = [];
      try {
        draftKept = Object.keys(window.localStorage).some((key) => key.indexOf('sudoku-board:edit:v1:') === 0);
        const h = f.querySelector('[data-sb-history]');
        timelineBlocks = h ? Array.from(h.querySelectorAll('[data-sb-history-block]')).map((e) => ({
          label: e.getAttribute('data-sb-history-label'), kind: e.getAttribute('data-sb-history-kind'),
          current: e.getAttribute('data-sb-history-current') === 'true',
        })) : [];
        restartBlock = timelineBlocks[timelineBlocks.length - 1] || null;
      } catch (e) { draftKept = false; }
      const reset = {
        label: resetLabel,
        armedText, // label after the single click — must stay 重做 (no 再点一次重做)
        armedFeedback,
        feedback: txt('[data-sb-tag-feedback]'),
        tagValue: txt('[data-sb-tag-value]'),
        summary: txt('[data-sb-state]'),
        valuePresent: Boolean(f.querySelector('[data-sb-value="' + cell + '"]')),
        editedBadge: f.querySelectorAll('[data-sb-edited]').length,
        selectionCount: f.querySelectorAll('[data-sb-selection]').length,
        draftCleared: !draftKept,
        draftKept,
        restartBlock,
        timelineBlocks,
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
          multiPressed: (() => { const b = f.querySelector('[data-sb-multi-toggle]'); return b ? b.getAttribute('aria-pressed') : null })(),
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
      // Pointer gesture helper (Phase 0): pointerdown on a cell, optional hold, pointermove
      // over cells, pointerup, then the trailing click the browser emits on the release cell.
      const pressPointer = async (startCell, pid, pointerType, holdMs, moves, releaseCell) => {
        const el = f.querySelector('[data-cell="' + startCell + '"]');
        if (!el) return false;
        const b = el.getBoundingClientRect();
        const pt = (name) => {
          const e2 = f.querySelector('[data-cell="' + name + '"]');
          if (!e2) return null;
          const r2 = e2.getBoundingClientRect();
          return { x: r2.left + r2.width / 2, y: r2.top + r2.height / 2 };
        };
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: pid, pointerType, isPrimary: true, button: 0, buttons: 1, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }));
        if (holdMs) await sleep(holdMs);
        for (const name of (moves || [])) {
          const p2 = pt(name);
          if (!p2) continue;
          window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: pid, pointerType, isPrimary: true, buttons: 1, clientX: p2.x, clientY: p2.y }));
          await sleep(70);
        }
        const p3 = pt(releaseCell || startCell) || { x: b.left + b.width / 2, y: b.top + b.height / 2 };
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: pid, pointerType, isPrimary: true, button: 0, buttons: 0, clientX: p3.x, clientY: p3.y }));
        await sleep(40);
        const re = f.querySelector('[data-cell="' + (releaseCell || startCell) + '"]');
        if (re) { re.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); await sleep(75); }
        return true;
      };
      // Phase 0: mouse long press (500ms) on a FILLED given r6c3=7 → one-shot selection only:
      // 多选 button stays OFF, 高亮 stays 0, the trailing click is suppressed.
      // Highlight digit is read generically: the pressed option is highlight:N in 高亮,
      // candidate:N in 候选, digit:N in 填数 (the default MaEw edit flow sits in 候选 here).
      const pressedHighlightDigit = () => {
        for (const k of ['highlight', 'candidate', 'digit']) {
          for (let d = 1; d <= 9; d += 1) {
            const el = f.querySelector('[data-sb-option="' + k + ':' + d + '"]');
            if (el && el.getAttribute('aria-pressed') === 'true') return d;
          }
        }
        return null;
      };
      await pressPointer('r6c3', 61, 'mouse', 640);
      multi.longPressFilled = selInfo();
      // Highlight state is read from the rendered highlight layer: the default MaEw edit
      // flow sits in 候选 mode, where the pressed option is candidate:7 only when r6c3
      // holds candidate 7 — the value highlight on r6c3 is the reliable signal.
      multi.longPressFilledHl = (() => { const el = f.querySelector('[data-sb-highlight="value"][data-sb-highlight-cell="r6c3"]'); return el ? Number(el.getAttribute('data-sb-highlight-digit')) : null })();
      // hint-H fills r6c3=7 (slow tap must switch 高亮 to 7); the compact fixtures leave
      // r6c3 empty (slow tap keeps the sticky highlight — selection is still one-shot).
      multi.longPressFilledVal = (() => { const el = f.querySelector('text[data-sb-value="r6c3"]'); return el ? el.textContent : null })();
      // A plain click afterwards ends the one-shot selection (back to a single cell).
      await clickCell('r4c7');
      multi.afterLongPressClick = selInfo();
      await press('Escape');
      // Phase 0: mouse long-press r4c6 then drag r4c7 → r4c8 = one-shot 3-cell PATH (not a
      // rectangle); 多选 stays OFF, 高亮 stays 0; candidate 4 batches on all 3 and the
      // selection survives candidate toggles (highlight-switch rule only clears 多选 ON).
      await pressPointer('r4c6', 62, 'mouse', 640, ['r4c7', 'r4c8'], 'r4c8');
      multi.longPressDrag = selInfo();
      multi.longPressDragHl = pressedHighlightDigit();
      await press('4');
      f = fig();
      multi.dragCandidates = ['r4c6', 'r4c7', 'r4c8'].map((name) => Boolean(f.querySelector('[data-sb-candidate="' + name + ':4"]')));
      await press('4');
      f = fig();
      multi.dragCandidatesOff = ['r4c6', 'r4c7', 'r4c8'].map((name) => !f.querySelector('[data-sb-candidate="' + name + ':4"]'));
      multi.afterDragCandidates = selInfo();
      await press('Escape');
      // 多选 ON explicitly: plain clicks toggle membership; batch colour paints both; Escape exits.
      const multiBtnM = f.querySelector('[data-sb-multi-toggle]');
      if (multiBtnM) { multiBtnM.click(); await sleep(120); }
      await clickCell('r4c6');
      await clickCell('r4c7');
      multi.toggleOn = selInfo();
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

      return { cell, baseline, select, keyTabHints, modeKeyQ, modeKeyE, modeKeyT, modeKeyR, modeKeyA, modeKeyS, modeKeyD, modeKeyW, modeKeysKeptState, modeKeyInInput, keyboardCandidateOn, keyboardCandidateOff, candidate, keyboardFill, fill, color, colorDigitIgnored, border, candOnFilledBefore, candFilledState, candClearFilled, candDigitOnFilled, candClearKey, tag, reset, multi };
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
    // fresh cards now default to 高亮; showcase the candidate tool explicitly
    const candTab = document.querySelector('[data-sb-tool="candidate"]');
    if (candTab) { candTab.click(); await sleep(110); }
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
      highlightActive: tabEls.some((t) => t.key === 'highlight' && t.pressed === 'true'),
      optionsBeforeTabs: optsRow && tabsRow ? r(optsRow).bottom <= r(tabsRow).top + 1.5 : false,
      selectedText: selEl ? selEl.textContent : null,
      selectionCount: editPin1 ? editPin1.querySelectorAll('[data-sb-selection]').length : 0,
      actions: editPin1 ? editPin1.querySelectorAll('[data-sb-pin-action]').length : 0,
      zoomPercent: editPin1 && editPin1.querySelector('[data-sb-pin-zoom]') ? editPin1.querySelector('[data-sb-pin-zoom]').textContent : null,
      cardTag: tagBeforeEdit,
      inCards: cardEls.some((c) => editPin1 && c.contains(editPin1)),
    };
    // toggle candidate 4 in the floating editor (fresh card defaults to 高亮; switch to 候选 first)
    const candTabPin = editPin1 ? editPin1.querySelector('[data-sb-tool="candidate"]') : null;
    if (candTabPin) candTabPin.click();
    await sleep(130);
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
      highlightActive: Boolean(tb && tb.querySelector('[data-sb-tool="highlight"][aria-pressed="true"]')),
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
    await pressKey('t');
    const keyT = overlayMode();
    await pressKey('r');
    const keyR = overlayMode();
    await pressKey('w');
    const keyW = overlayMode();
    const editModeKeys = { q: keyQ, e: keyE, t: keyT, r: keyR, w: keyW };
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
        headRect: r(wrap.querySelector('[data-sb-sidebar-head]')),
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
          highlightActive: tabs.some((t) => t.key === 'highlight' && t.pressed === 'true'),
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
    // Mobile/touch (Phase 0, 2026-12-26): long-press (touch hold 500ms) r4c6 = ONE-SHOT
    // selection (多选 stays OFF, trailing tap suppressed); long-press + drag r4c6→r4c7
    // paints a 2-cell path; candidate 4 toggles on both; Backspace clears both; touching
    // outside KEEPS the 2-cell one-shot selection (persistent selection, 多选 still OFF).
    const selSnap = () => {
      const el = fig.querySelector('[data-sb-selected]');
      const mb = fig.querySelector('[data-sb-multi-toggle]');
      return {
        cells: Array.from(fig.querySelectorAll('[data-sb-selection]')).map((e) => e.getAttribute('data-sb-selection-cell')).filter(Boolean),
        count: fig.querySelectorAll('[data-sb-selection]').length,
        text: el ? el.textContent : null,
        multi: el ? el.getAttribute('data-sb-multi-selection') : null,
        multiPressed: mb ? mb.getAttribute('aria-pressed') : null,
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
    const ptOf = (name) => { const c = fig.querySelector('[data-cell="' + name + '"]'); const b = c.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
    const touchDown = (name, pid) => { const p = ptOf(name); fig.querySelector('[data-cell="' + name + '"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: p.x, clientY: p.y })); };
    const touchMove = (name, pid) => { const p = ptOf(name); window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, buttons: 1, clientX: p.x, clientY: p.y })); };
    const touchUp = (name, pid) => { const p = ptOf(name); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0, clientX: p.x, clientY: p.y })); };
    await pressKey('w');
    const touchSelection = { long: null, added: null, candidates: null, cleared: null, afterOutside: null };
    // 1) long-press only (no move) on r4c6 → one-shot single, 多选 OFF, trailing tap suppressed
    touchDown('r4c6', 77); await sleep(640); touchUp('r4c6', 77); await sleep(40);
    { const c = fig.querySelector('[data-cell="r4c6"]'); c.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); }
    await sleep(95);
    touchSelection.long = selSnap();
    // 2) long-press r4c6 + drag to r4c7 → 2-cell painted path, 多选 still OFF
    touchDown('r4c6', 78); await sleep(640); touchMove('r4c7', 78); await sleep(80); touchUp('r4c7', 78); await sleep(40);
    { const c = fig.querySelector('[data-cell="r4c7"]'); c.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); }
    await sleep(95);
    touchSelection.added = selSnap();
    await pressKey('4');
    touchSelection.candidates = ['r4c6', 'r4c7'].map((name) => Boolean(fig.querySelector('[data-sb-candidate="' + name + ':4"]')));
    await pressKey('Backspace');
    touchSelection.cleared = ['r4c6', 'r4c7'].map((name) => !fig.querySelector('[data-sb-candidate="' + name + ':4"]'));
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 79, pointerType: 'touch', button: 0 }));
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
    const candTab = document.querySelector('[data-sb-pin] [data-sb-tool="candidate"]');
    if (candTab) candTab.click();
    await sleep(120);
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
    const candTab = document.querySelector('[data-sb-tool="candidate"]');
    if (candTab) candTab.click();
    await sleep(100);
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
  // Determinism: park the real mouse pointer outside the card before capturing. The classic
  // chain check clicks a candidate with real CDP mouse events (line ~2931) and leaves the
  // cursor at that viewport point; when a later card mounts under the stationary cursor,
  // Chrome may (timing-dependent, also on the baseline client) dispatch mouseenter →
  // hovered → toolbar opens, so the rest-state capture would include an incidental toolbar.
  // Parking at (1,1) makes every classic resting screenshot deterministic (no hover).
  try { await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' }) } catch { /* ignore */ }
  await new Promise((resolve) => setTimeout(resolve, 140))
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
      classicAssert(errs, JSON.stringify(st.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'als']), 'classic tabs 填数/候选/着色/高亮/链/候选色/双色/ALS, got ' + JSON.stringify(st.tabs))
      classicAssert(errs, st.activeTab.join(',') === 'highlight', 'default tool is 高亮 (highlight)')
      classicAssert(errs, JSON.stringify(st.options.map((o) => o.k)) === JSON.stringify(['highlight:1', 'highlight:2', 'highlight:3', 'highlight:4', 'highlight:5', 'highlight:6', 'highlight:7', 'highlight:8', 'highlight:9', 'highlight:xy', 'highlight:clear']), 'default highlight options: 1–9 + XY + 清除 (11), got ' + JSON.stringify(st.options.map((o) => o.k)))
      classicAssert(errs, /r1c1 · 给定 5/.test(st.selected || ''), 'selected text shows 给定 5, got ' + JSON.stringify(st.selected))
      classicAssert(errs, st.options.some((o) => o.k === 'highlight:5' && !o.disabled), 'give 5 auto-highlight: 高亮:5 option present/enabled, got ' + JSON.stringify(st.options))
      classicAssert(errs, st.givens.length === 23, 'givens intact')
    }
    add('classic given: default 高亮 toolbar opens after clicking given 5 (1–9 + XY + 清除, auto-highlight 5), 8 tabs incl ALS builder', errs.length === 0, '8 tabs (incl ALS builder); 11 highlight options; selected r1c1 · 给定 5', errs)
  }
  // switch to candidate (W) to test locked given options / keys
  await pressKey('w'); await sleep2(100)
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
    add('classic given lock: clicking/keys cannot alter or clear a given', errs.length === 0, 'tag unchanged; r1c1=5; no candidate on given (candidate:3 on a locked given falls back to 高亮 3, no board edit)', errs)
  }

  // Re-select the given r1c1=5: clicking candidate:3 above now falls back to 高亮 3
  // (locked given selection → 1–9 = highlight, Phase 0.1), so re-click restores 高亮 5
  // for the auto-highlight check below.
  await clickCell('r1c1', 'figure'); await sleep2(140)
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
  await pressKey('r'); await sleep2(160)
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
  await pressKey('r'); await sleep2(140)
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
    classicAssert(errs, st && st.tabs.length === 8, 'still 8 tabs')
    add('classic keyboard: Q switches candidate → 填数', errs.length === 0, 'active digit; 8 tabs', errs)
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
  // E opens classic 着色; T (边界) stays ignored (no border tab in classic)
  await pressKey('e')
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.activeTab.join(',') === 'color', 'E switches to 着色 in classic, active ' + JSON.stringify(st && st.activeTab))
    classicAssert(errs, st && st.tabs.length === 8, 'still 8 tabs')
    classicAssert(errs, st && st.options.length === 10, '着色 shows 9 swatches + 无色, got ' + String(st && st.options.length))
    add('classic keyboard: E switches to 着色 (9 swatches + 无色)', errs.length === 0, 'active color; 8 tabs; 10 options', errs)
  }
  await pressKey('t')
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.activeTab.join(',') === 'color', 'T (边界) is ignored in classic (stays on 着色), active ' + JSON.stringify(st && st.activeTab))
    classicAssert(errs, st && st.tabs.length === 8 && !st.tabs.some((t) => t.key === 'border'), '8 tabs, no border tab appears in classic')
    add('classic keyboard: R ignored (no border tab in classic)', errs.length === 0, 'active color; 8 tabs', errs)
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
  await pressKey('r')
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
    // 续九 (2026-12-27 晚, correcting 续八): candidate cells containing the highlighted digit get
    // the pale highlight background again (「背景蓝色/浅灰色」); values + candidate cells both tinted.
    classicAssert(errs, JSON.stringify(hlInfo.candidates) === JSON.stringify(['r2c1']), '高亮 4 tints the r2c1 candidate cell with the pale highlight background (续九 restored), got ' + JSON.stringify(hlInfo.candidates))
    classicAssert(errs, hlInfo.rings === 4 && JSON.stringify(hlInfo.digits) === JSON.stringify(['4']), '4 value rings, all highlight nodes carry digit 4, got rings=' + hlInfo.rings + ' digits=' + JSON.stringify(hlInfo.digits))
    classicAssert(errs, String(hlInfo.candFill || '').toLowerCase() === '#0b4fbd', 'highlighted candidate r2c1:4 uses the accent colour, got ' + JSON.stringify(hlInfo.candFill))
    add('classic 高亮: H + 4 highlights 3 givens + user fill + candidate cell r2c1:4 (pale tint + accent), 4 rings', errs.length === 0, 'values 4/candidates 1 tint node/rings 4; candidate accent; pressed highlight:4; 11 options incl. XY', errs)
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
  await pressKey('a'); await sleep2(140)
  const linkStart = await evalAsync(cdp, `(() => {
    const tb = document.querySelector('figure [data-sb-toolbar]'); const hits = [...document.querySelectorAll('figure [data-sb-candidate-hit]')];
    const clearEl = tb ? tb.querySelector('[data-sb-option="link:clear"]') : null; const kindEl = tb ? tb.querySelector('[data-sb-option="linkkind:strong"]') : null; const undoEl = tb ? tb.querySelector('[data-sb-undo]') : null;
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
    classicAssert(errs, linkStart.activeTab === 'link' && JSON.stringify(linkStart.options) === JSON.stringify(['linkkind:strong', 'linkkind:weak', 'linkkind:auto', 'link:hide', 'link:clear', 'link:undo', 'link:grouped']), '链 shows 强链/弱链/自动 + 隐藏 + 清除 + 撤销 buttons, got ' + JSON.stringify(linkStart))
    classicAssert(errs, linkStart.hits >= 7 && JSON.stringify(linkStart.r1c4cands) === JSON.stringify(['3', '6']), 'candidate hit targets available for link endpoints (incl. r1c4:3/6), got ' + JSON.stringify(linkStart))
    classicAssert(errs, linkStart.clearFont === linkStart.kindFont && linkStart.clearWeight === linkStart.kindWeight && linkStart.kindFont !== null, '清除 text matches sibling options in size/weight (no longer smaller): clear ' + JSON.stringify({ f: linkStart.clearFont, w: linkStart.clearWeight }) + ' vs option ' + JSON.stringify({ f: linkStart.kindFont, w: linkStart.kindWeight }))
    classicAssert(errs, /^撤销/.test(linkStart.undoLabel || '') && /Z/.test(linkStart.undoLabel || ''), 'shared 撤销 button sits in the info row with a Z key badge, got ' + JSON.stringify(linkStart.undoLabel))
    classicAssert(errs, autoLinkInfo.activeTab === 'link' && autoLinkInfo.options === 7 && JSON.stringify(autoLinkInfo.pressed) === JSON.stringify(['linkkind:auto']), 'L defaults to 自动 (pressed), 7 options (强链/弱链/自动/隐藏/清除/撤销/分组), got ' + JSON.stringify(autoLinkInfo))
    classicAssert(errs, autoLinkInfo.links.length === 1 && autoLinkInfo.links[0].kind === 'strong' && autoLinkInfo.links[0].from === 'r1c4:3' && autoLinkInfo.links[0].to === 'r1c4:6' && autoLinkInfo.links[0].dash === null, 'auto: bivalue same-cell r1c4:3–r1c4:6 is a solid STRONG link (different digits), got ' + JSON.stringify(autoLinkInfo.links))
    classicAssert(errs, autoLinkInfo.links[0].shape === 'arc' && /Q/.test(autoLinkInfo.links[0].d || '') && !/L/.test(autoLinkInfo.links[0].d || ''), 'same-cell link r1c4:3–r1c4:6 is AUTO-drawn as an arc (quadratic Q path), got ' + JSON.stringify({ shape: autoLinkInfo.links[0].shape, d: autoLinkInfo.links[0].d }))
    classicAssert(errs, autoLinkInfo.links[0].stroke === '#0b4fbd' && autoLinkInfo.links[0].width === '3.2' && autoLinkInfo.source === 'r1c4:6' && autoLinkInfo.dots === 2, 'strong link blue/thick, source ring on r1c4:6, 2 dots, got ' + JSON.stringify(autoLinkInfo))
    classicAssert(errs, /强链/.test(autoLinkInfo.feedback || '') && /自动/.test(autoLinkInfo.feedback || ''), 'feedback announces 强链/自动, got ' + JSON.stringify(autoLinkInfo.feedback))
    add('classic 链: 自动 + 双值格强链 — click candidates r1c4:3 & r1c4:6 → solid blue STRONG link (different digits, same cell) drawn as an ARC; 清除 same font size as options', errs.length === 0, '7 buttons (强链/弱链/自动/隐藏/清除/撤销/分组; shared 撤销 in info row); auto pressed; 1 strong r1c4:3–r1c4:6 arc (Q path); blue 3.2; source r1c4:6; feedback 强链/自动; 清除 font = option font', errs)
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
    classicAssert(errs, weak && weak.kind === 'weak' && weak.dash && weak.stroke === '#a85a0f' && weak.width === '2.3', 'explicit 弱链 r2c1:4–r2c2:4 is dashed orange (2.3), got ' + JSON.stringify(weak))
    const strong = manualLinkInfo.links.find((l) => l.from === 'r3c1:7' && l.to === 'r3c2:7')
    classicAssert(errs, strong && strong.kind === 'strong' && !strong.dash && strong.stroke === '#0b4fbd' && strong.width === '3.2', 'explicit 强链 r3c1:7–r3c2:7 is solid blue thick, got ' + JSON.stringify(strong))
    classicAssert(errs, JSON.stringify(manualLinkInfo.pressed) === JSON.stringify(['linkkind:strong']) && manualLinkInfo.source === 'r3c2:7', '强链 button active, source ring on r3c2:7, got ' + JSON.stringify(manualLinkInfo))
    classicAssert(errs, weak && weak.shape === 'arc' && /Q/.test(weak.d || '') && !/L/.test(weak.d || '') && strong && strong.shape === 'arc' && /Q/.test(strong.d || '') && !/L/.test(strong.d || ''), 'all links are arcs now (续十六: 横着和竖着的链都要有一点弧度) — cross-cell links (r2c1:4–r2c2:4, r3c1:7–r3c2:7) use a gentle Q arc, no straight L; got ' + JSON.stringify({ weak: weak && { shape: weak.shape, d: weak.d }, strong: strong && { shape: strong.shape, d: strong.d } }))
    add('classic 链: 手动 弱链/强链 — 弱链 dashed orange, 强链 solid blue; 跨格链也带轻弧（同格链弧更明显，无直线 L）; explicit buttons pressed; 3 links; source advances', errs.length === 0, '3 links (strong bivalue arc, weak same-digit gentle arc, strong conjugate gentle arc); weak dashed 2.3 #c7771b; strong solid 3.2 #0b4fbd; source r3c2:7')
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
      undoDisabled: (tb && tb.querySelector('[data-sb-undo]')) ? tb.querySelector('[data-sb-undo]').disabled : null,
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
  // shared 撤销 (one unified history for ALL tools): undo 0 → back to the cleared 3 links;
  // undo again → back to before the last added link (2 links); 清除 works again after undo.
  const undoInfo = await evalAsync(cdp, `(() => { const b = document.querySelector('figure [data-sb-undo]'); return b ? { label: b.textContent, disabled: b.disabled, key: b.getAttribute('aria-keyshortcuts') } : null })()`)
  await clickSel('[data-sb-undo]', 'figure'); await sleep2(260)
  const linkUndoRestore = await readLinkVisibility()
  await clickSel('[data-sb-undo]', 'figure'); await sleep2(260)
  const linkUndoAdd = await readLinkVisibility()
  await clickSel('[data-sb-option="link:clear"]', 'figure'); await sleep2(220)
  const linkUndoCleaned = await readLinkVisibility()
  {
    const errs = []
    classicAssert(errs, undoInfo && /^撤销/.test(undoInfo.label || '') && undoInfo.disabled === false && undoInfo.key === 'Z', 'shared 撤销 button (Z, enabled) in the info row, got ' + JSON.stringify(undoInfo))
    classicAssert(errs, linkUndoRestore.links === 3 && linkUndoRestore.dots === 6 && linkUndoRestore.hideLabel === '隐藏' && linkUndoRestore.hidePressed === 'false' && linkUndoRestore.clearDisabled === false && /已撤销：清除全部链/.test(linkUndoRestore.feedback || '') && /已记入时间轴/.test(linkUndoRestore.feedback || ''), 'shared 撤销 after 0 clears: appends 撤销：清除全部链, restores the 3 links (6 dots) + resets hidden (view pref), got ' + JSON.stringify({ links: linkUndoRestore.links, hide: linkUndoRestore.hideLabel, fb: linkUndoRestore.feedback }))
    classicAssert(errs, linkUndoAdd.links === 2 && linkUndoAdd.dots === 4 && /已撤销：链 强 r3c1:7/.test(linkUndoAdd.feedback || ''), 'shared 撤销 again: steps back before the last added link (2 links remain), records 撤销：链 强 r3c1:7…; got ' + JSON.stringify({ links: linkUndoAdd.links, dots: linkUndoAdd.dots, fb: linkUndoAdd.feedback }))
    classicAssert(errs, linkUndoCleaned.links === 0 && linkUndoCleaned.source === null && linkUndoCleaned.clearDisabled === true && linkUndoCleaned.undoDisabled === false && linkUndoCleaned.hideLabel === '隐藏', '清除 after undo leaves 0 links, 清除 disabled, shared 撤销 still enabled (history retains previous nodes), got ' + JSON.stringify(linkUndoCleaned))
    add('classic 共享撤销 (统一历史): 链的添加/清除都进同一条历史；0 清除后点信息行「撤销」(Z) → 追加「撤销：清除全部链」并恢复 3 条链/复位隐藏；再撤销 → 追加「撤销：链 强…」回到 2 条链；清除后仍可继续撤销（撤销是可记录操作）', errs.length === 0, 'shared undo Z enabled; undo after 0 → 3 links/6 dots back + 已撤销：清除全部链 已记入时间轴; second undo → 2 links/4 dots + 已撤销：链 强 r3c1:7…; 清除 → 0 links, undo still enabled', errs)
  }
  // 候选色: brush colour → tap candidate glyph; same colour toggles off; 清除 clears
  await pressKey('s')
  await sleep2(120)
  const candColorStart = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); const tb = fig.querySelector('[data-sb-toolbar]'); const t = tb ? tb.querySelector('[data-sb-bilocal-toggle]') : null; const a = tb ? tb.querySelector('[data-sb-autosingle-toggle]') : null; const m = tb ? tb.querySelector('[data-sb-multi-toggle]') : null; return { activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null, options: tb ? tb.querySelectorAll('[data-sb-option]').length : 0, hits: fig.querySelectorAll('[data-sb-candidate-hit]').length, pressed: (tb ? tb.querySelector('[data-sb-option="candcolor:blue"]') : null)?.getAttribute('aria-pressed') || null, two: Boolean(tb && tb.querySelector('[data-sb-tool="two"]')), bilocal: Boolean(t && a && m && t.parentElement === m.parentElement && t.nextElementSibling === a && a.nextElementSibling === m) } })()`)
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
  await pressKey('r'); await sleep2(160)
  await pressKey('4'); await sleep2(200)
  const biWithHl4 = await evalAsync(cdp, `(() => { const svg = document.querySelector('figure svg[data-sb-svg]'); const tb = document.querySelector('figure [data-sb-toolbar]'); return { marks: svg.querySelectorAll('[data-sb-bilocal]').length, boxes: svg.querySelectorAll('[data-sb-bilocal-box]').length, hlValues: svg.querySelectorAll('[data-sb-highlight="value"]').length, hlRings: svg.querySelectorAll('[data-sb-highlight-ring]').length, activeTab: (tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null)?.getAttribute('data-sb-tool') || null, hl4: (tb ? tb.querySelector('[data-sb-option="highlight:4"]') : null)?.getAttribute('aria-pressed') || null } })()`)
  await pressKey('0'); await sleep2(160)
  await clickSel('[data-cell="r1c4"]', 'figure'); await sleep2(140)
  await pressKey('s'); await sleep2(160)
  const biAfterHl = await biRead()
  await pressKey('x'); await sleep2(180)
  const biKeyOff = await biRead()
  await pressKey('x'); await sleep2(180)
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
    classicAssert(errs, biKeyOff.pressed === 'false' && biKeyOff.marks.length === 0 && biKeyOff.boxes.length === 0 && biKeyOff.colored === 0 && biKeyOff.clearDisabled === true, 'X toggles 双值 off (removes only white candidate colours; no other colours remain), got ' + JSON.stringify(biKeyOff))
    classicAssert(errs, biKeyOn.pressed === 'true' && biKeyOn.marks.length === biExpected.length && biKeyOn.boxes.length === biExpected.length && biKeyOn.clearDisabled === true, 'X toggles 双值 back on (all bi-local candidates white-boxed); K 清除 stays disabled (whites only), got ' + JSON.stringify({ pressed: biKeyOn.pressed, marks: biKeyOn.marks.length, boxes: biKeyOn.boxes.length, clear: biKeyOn.clearDisabled }))
    classicAssert(errs, biOff.pressed === 'false' && biOff.marks.length === 0 && biOff.boxes.length === 0 && biOff.colored === 0 && biOff.highlights === 0, 'clicking 双值 again removes the white boxes (annotation off), got ' + JSON.stringify({ pressed: biOff.pressed, marks: biOff.marks.length }))
    add('classic 双值格（候选色）: 同一数字在行/列/宫恰 2 格候选 → 候选色 white：只给这些候选数字加白色背景方框；属于候选色标注（K → 双值 / X，续十七），与高亮独立；再点取消', errs.length === 0, biExpected.length + ' bi-local candidates white-boxed in 候选色 K; independent from 高亮 4; X off/on; second click off; no tint nodes', errs)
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
  await pressKey('s'); await sleep2(160)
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
      navy: bfs('r1c4:3', 'navy', 'yellow'),
      pine: bfs('r3c1:7', 'pine', 'pink'),
      hits: hitIds,
      nonStrong: hitIds.find((id) => !strongNodes.has(id)) || '',
    };
  })()`)
  const twoFillOf = { navy: '#123F9E', yellow: '#FFE066', pine: '#0A5544', pink: '#86F58E', plum: '#6B24C9', green: '#FFB8DC', red: '#991B1B', sky: '#7DD3FC', blue: '#86c2f6', orange: '#f7b96b', magenta: '#f2a0d2', purple: '#b59bf0', lime: '#b2de78', white: '#ffffff' }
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
  await clickPreset('pine-pink')
  const twoGreenSel = await twoRead()
  await clickPreset('navy-yellow')
  await clickCand('r1c4:3')
  const twoOne = await twoRead()
  // highlight independence: H+4 stays while switching back to 双色; then H+0 clears only highlight/selection
  await pressKey('r'); await sleep2(160)
  await pressKey('4'); await sleep2(220)
  const twoHl = await twoRead()
  await clickSel('[data-sb-tool="two"]', 'figure'); await sleep2(180)
  const twoAfterHl = await twoRead()
  await clickSel('[data-sb-tool="highlight"]', 'figure'); await sleep2(120)
  await pressKey('0'); await sleep2(160)
  await clickCell('r3c2', 'figure'); await sleep2(140)
  await clickSel('[data-sb-tool="two"]', 'figure'); await sleep2(180)
  await clickPreset('pine-pink')
  await clickCand('r3c1:7')
  const twoBoth = await twoRead()
  shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-strongcolor-760.png')))
  // ---- 2026-12-26 颜色对点击优先级「先选中」>「隐藏」----
  // (1) 已显示但未选中的颜色对（navy；当前选中 pine）→ 先选中它：网保持显示、不隐藏
  await clickPreset('navy-yellow')
  const twoSelectShown = await twoRead()
  // (2) 再点已选中且显示中的 navy → 才隐藏并清掉选中（起点保留）；pine 仍显示、未选中
  await clickPreset('navy-yellow')
  const twoHideSelected = await twoRead()
  // (3) 点已隐藏且未选中的 navy → 重新显示并选中
  await clickPreset('navy-yellow')
  const twoShowAgain = await twoRead()
  // (4) 再点已选中且显示中的 navy → 隐藏并清掉选中（navy active=false；pine 仍显示）
  await clickPreset('navy-yellow')
  const twoHideActive = await twoRead()
  // (5) 再点已隐藏的 navy → 显示并选中（两张网恢复，navy active）
  await clickPreset('navy-yellow')
  const twoShowActive = await twoRead()
  // (6) 已显示但未选中的 pine（当前选中 navy）→ 点击先选中 pine（不隐藏）；两张网都在
  await clickPreset('pine-pink')
  const twoSelectPine = await twoRead()
  // (7) 再点已选中且显示中的 pine → 隐藏 pine 并清掉选中（navy 仍显示、但 active 清掉）
  await clickPreset('pine-pink')
  const twoHideOther = await twoRead()
  // (8) 点已隐藏的 pine → 重新显示并选中
  await clickPreset('pine-pink')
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
  // cancel ONE network by clicking its start candidate again (active pine-pink); blue/orange stays
  await clickCand('r3c1:7')
  const twoRemovedOne = await twoRead()
  // re-add it, then hide with start retained and show again
  await clickCand('r3c1:7')
  const twoAgain = await twoRead()
  await clickPreset('pine-pink')
  const twoHideStart = await twoRead()
  await clickPreset('pine-pink')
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
  await clickPreset('pine-pink')
  const twoWhitesShown = await twoRead()
  await clickPreset('pine-pink')
  const twoNetsBack = await twoRead()
  // cleanup: turn 双值 auto off (removes whites), cancel both nets via their start candidates
  await clickSel('[data-sb-bilocal-toggle]', 'figure'); await sleep2(240)
  await clickCand('r3c1:7')
  // 先点未选中的 navy（显示中）→ 只选中它、不隐藏；再点起点候选取消该网
  await clickPreset('navy-yellow')
  await clickCand('r1c4:3')
  const twoFinal = await twoRead()
  {
    const errs = []
    const planBlue = twoInfo.navy
    const planGreen = twoInfo.pine
    const twoIds = (read) => read.boxes.filter((b) => b.net).map((b) => b.id)
    const netBoxes = (read, net) => read.boxes.filter((b) => b.net === net)
    const presetsOf = (read) => read.presets.map((p) => [p.id, p.start, p.pressed, p.hidden, p.active])
    classicAssert(errs, planBlue.nodes.length === 2 && planBlue.nodes.indexOf('r1c4:3') >= 0 && planBlue.nodes.indexOf('r1c4:6') >= 0, 'r1c4:3 start network = bivalue r1c4 {3,6} only, got ' + JSON.stringify(planBlue.nodes))
    classicAssert(errs, planGreen.nodes.length === 2 && planGreen.nodes.indexOf('r3c1:7') >= 0 && planGreen.nodes.indexOf('r3c2:7') >= 0, 'r3c1:7 start network = {r3c1:7,r3c2:7} only, got ' + JSON.stringify(planGreen.nodes))
    classicAssert(errs, Boolean(twoInfo.nonStrong), 'there is a candidate outside the strong graph for the invalid-start check, got ' + JSON.stringify(twoInfo.nonStrong))
    // empty tab: 3 preset pair buttons only, no 清除; default selected navy-yellow (unset, not pressed)
    classicAssert(errs, twoEmpty.activeTab === 'two' && JSON.stringify(twoEmpty.options) === JSON.stringify(['two:pair:navy-yellow', 'two:pair:pine-pink', 'two:pair:plum-green', 'two:pair:red-sky']) && twoEmpty.clearPresent === false, '双色 is its own tab: exactly the 4 preset pairs, NO 清除 button, got ' + JSON.stringify({ tab: twoEmpty.activeTab, opts: twoEmpty.options, clear: twoEmpty.clearPresent }))
    classicAssert(errs, JSON.stringify(presetsOf(twoEmpty)) === JSON.stringify([['navy-yellow', '', 'false', 'false', 'true'], ['pine-pink', '', 'false', 'false', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && twoEmpty.boxes.length === 0, 'empty 双色: no starts/boxes; first pair selected but not pressed (nothing shown), got ' + JSON.stringify(presetsOf(twoEmpty)))
    classicAssert(errs, /双色 · 夜航蓝\/亮黄：未设起点/.test(twoEmpty.note || '') && /点盘面候选数/.test(twoEmpty.note || '') && /再点该颜色对可隐藏/.test(twoEmpty.note || ''), 'empty 双色 note explains the selected unset pair + candidate-start/toggle workflow, got ' + JSON.stringify(twoEmpty.note))
    classicAssert(errs, (twoGreenSel.presets.find((p) => p.id === 'pine-pink') || {}).active === 'true' && (twoGreenSel.presets.find((p) => p.id === 'pine-pink') || {}).pressed === 'false' && /双色 · 深绿\/亮绿：未设起点/.test(twoGreenSel.note || '') && twoGreenSel.boxes.length === 0, 'clicking an unset pair selects it for editing (not pressed; no network yet), got ' + JSON.stringify({ presets: presetsOf(twoGreenSel), note: twoGreenSel.note }))
    // one network
    classicAssert(errs, JSON.stringify(twoOne.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'navy-yellow'])) && twoOne.boxes.every((b) => b.fill === twoFillOf[b.color]), 'start r1c4:3 colours ONLY the blue/orange network (r3c1/r3c2 unboxed), got ' + JSON.stringify(twoOne.boxes.map((b) => [b.id, b.color, b.net])))
    classicAssert(errs, JSON.stringify(presetsOf(twoOne)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'true'], ['pine-pink', '', 'false', 'false', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]), 'blue/orange pair pressed+active with start r1c4:3; unset pairs off, got ' + JSON.stringify(presetsOf(twoOne)))
    classicAssert(errs, twoOne.glyphs.every((g) => g.weight === '800' && g.net === 'navy-yellow' && g.fill === (g.color === 'navy' ? '#ffffff' : '#16202c')) && twoOne.glyphs.length === 2, 'network glyphs use A white ink / B dark ink + 800 + data-sb-two-net, got ' + JSON.stringify(twoOne.glyphs))
    classicAssert(errs, /双色 · 夜航蓝\/亮黄/.test(twoOne.note || '') && /起点 r1c4:3/.test(twoOne.note || '') && /夜航蓝 1 \/ 亮黄 1/.test(twoOne.note || '') && /自|起点 r1c4:3/.test(twoOne.feedback || '') && /夜航蓝 1/.test(twoOne.feedback || '') && /亮黄 1/.test(twoOne.feedback || ''), 'note/feedback name the preset, start candidate and A/B counts, got ' + JSON.stringify({ note: twoOne.note, feedback: twoOne.feedback }))
    classicAssert(errs, JSON.stringify(twoOne.selected) === JSON.stringify(['r3c2']) && twoOne.highlights === 0, 'candidate-start tap keeps the existing cell selection and adds no highlight nodes, got ' + JSON.stringify({ sel: twoOne.selected, hl: twoOne.highlights }))
    // highlight independence
    classicAssert(errs, twoHl.activeTab === 'highlight' && twoHl.hlValues === 4 && twoHl.hlRings === 4 && twoHl.boxes.length === 2 && twoHl.boxes.every((b) => b.net === 'navy-yellow'), '高亮 4 keeps the 2 network boxes (independent from 高亮), got ' + JSON.stringify({ boxes: twoHl.boxes.length, hl: twoHl.hlValues, tab: twoHl.activeTab }))
    classicAssert(errs, twoAfterHl.activeTab === 'two' && twoAfterHl.boxes.length === 2 && twoAfterHl.presets.find((p) => p.id === 'navy-yellow').start === 'r1c4:3' && twoAfterHl.hlValues === 4, 'switching 高亮 4 → 双色 keeps both the network/start and the highlight, got ' + JSON.stringify({ tab: twoAfterHl.activeTab, boxes: twoAfterHl.boxes.length, presets: presetsOf(twoAfterHl), hl: twoAfterHl.hlValues }))
    // two networks (blue/orange + green/magenta) coexist
    const bothExpect = planBlue.nodes.map((id) => [id, planBlue.colors[id], 'navy-yellow']).concat(planGreen.nodes.map((id) => [id, planGreen.colors[id], 'pine-pink'])).sort((a, b) => a[0].localeCompare(b[0]))
    classicAssert(errs, JSON.stringify(twoBoth.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect), 'two presets → two networks at once (blue/orange from r1c4:3 + green/magenta from r3c1:7), got ' + JSON.stringify(twoBoth.boxes.map((b) => [b.id, b.color, b.net])))
    classicAssert(errs, JSON.stringify(presetsOf(twoBoth)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', 'r3c1:7', 'true', 'false', 'true'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]), 'both started pairs pressed (shown); pine-pink is the active pair, got ' + JSON.stringify(presetsOf(twoBoth)))
    classicAssert(errs, netBoxes(twoBoth, 'navy-yellow').length === 2 && netBoxes(twoBoth, 'pine-pink').length === 2 && twoBoth.boxes.every((b) => b.fill === twoFillOf[b.color]), 'both networks render with their own pair fills (blue/orange + green/magenta), got ' + JSON.stringify(twoBoth.boxes))
    classicAssert(errs, /双色 · 深绿\/亮绿/.test(twoBoth.note || '') && /起点 r3c1:7/.test(twoBoth.note || '') && /深绿 1 \/ 亮绿 1/.test(twoBoth.note || '') && /起点 r3c1:7/.test(twoBoth.feedback || '') && /深绿 1/.test(twoBoth.feedback || '') && /亮绿 1/.test(twoBoth.feedback || ''), 'selected-pair note/feedback name green/magenta + r3c1:7 + counts, got ' + JSON.stringify({ note: twoBoth.note, feedback: twoBoth.feedback }))
    // ---- 2026-12-26 颜色对点击：先选中 > 隐藏 ----
    // (1) 已显示但未选中的 navy 被点 → 先选中它（不隐藏）：两张网都还在，navy=active+pressed，pine=显示未选中
    classicAssert(errs, JSON.stringify(twoSelectShown.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && JSON.stringify(presetsOf(twoSelectShown)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'true'], ['pine-pink', 'r3c1:7', 'true', 'false', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已选中「夜航蓝\/亮黄」双色网/.test(twoSelectShown.feedback || '') && /保留显示/.test(twoSelectShown.feedback || '') && /再点该颜色对才隐藏/.test(twoSelectShown.feedback || ''), 'NEW priority select-first: clicking a SHOWN but unselected pair selects it and does NOT hide it; both nets stay, navy active, got ' + JSON.stringify({ presets: presetsOf(twoSelectShown), fb: twoSelectShown.feedback }))
    // (2) 再点已选中且显示中的 navy → 才隐藏并清掉选中（起点保留）；pine 仍显示未选中；note=通用提示 + 已隐藏 1 个
    classicAssert(errs, JSON.stringify(twoHideSelected.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planGreen.nodes.map((id) => [id, planGreen.colors[id], 'pine-pink'])) && JSON.stringify(presetsOf(twoHideSelected)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'false', 'true', 'false'], ['pine-pink', 'r3c1:7', 'true', 'false', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已隐藏「夜航蓝\/亮黄」双色网/.test(twoHideSelected.feedback || '') && /起点 r1c4:3 保留/.test(twoHideSelected.feedback || '') && /再点该颜色对重新显示并选中/.test(twoHideSelected.feedback || '') && /已隐藏 1 个颜色对/.test(twoHideSelected.note || '') && /点颜色对显示并选中/.test(twoHideSelected.note || '') && JSON.stringify(twoHideSelected.selected) === JSON.stringify(['r3c2']), 'clicking the SELECTED shown pair hides it and clears the selection (start kept); pine stays shown, note mentions re-show+select, got ' + JSON.stringify({ presets: presetsOf(twoHideSelected), fb: twoHideSelected.feedback, note: twoHideSelected.note }))
    // (3) 点已隐藏且未选中的 navy → 重新显示并选中
    classicAssert(errs, JSON.stringify(twoShowAgain.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && JSON.stringify(presetsOf(twoShowAgain)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'true'], ['pine-pink', 'r3c1:7', 'true', 'false', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已显示并选中「夜航蓝\/亮黄」双色网/.test(twoShowAgain.feedback || ''), 'clicking the hidden pair shows the same network (start retained) and selects it, got ' + JSON.stringify({ presets: presetsOf(twoShowAgain), fb: twoShowAgain.feedback }))
    // (4) 再点已选中且显示中的 navy → 隐藏并清掉选中；note 说明「先选中」规则 + 已隐藏 1 个
    classicAssert(errs, JSON.stringify(twoHideActive.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planGreen.nodes.map((id) => [id, planGreen.colors[id], 'pine-pink'])) && JSON.stringify(presetsOf(twoHideActive)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'false', 'true', 'false'], ['pine-pink', 'r3c1:7', 'true', 'false', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /点未选中的颜色对先选中它/.test(twoHideActive.note || '') && /再点已选中且显示中的颜色对才隐藏/.test(twoHideActive.note || '') && /已隐藏 1 个颜色对/.test(twoHideActive.note || ''), 'hiding the SELECTED pair clears the active selection while the other network stays shown; generic note explains select-first + hide-when-selected, got ' + JSON.stringify({ presets: presetsOf(twoHideActive), note: twoHideActive.note }))
    // (5) 再点已隐藏的 navy → 显示并选中（两张网恢复）
    classicAssert(errs, JSON.stringify(twoShowActive.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && twoShowActive.presets.find((p) => p.id === 'navy-yellow').active === 'true' && twoShowActive.presets.find((p) => p.id === 'navy-yellow').pressed === 'true' && /双色 · 夜航蓝\/亮黄/.test(twoShowActive.note || '') && /已显示并选中「夜航蓝\/亮黄」/.test(twoShowActive.feedback || ''), 'showing a hidden pair makes it active again (candidate taps edit it); both nets shown, got ' + JSON.stringify({ presets: presetsOf(twoShowActive), note: twoShowActive.note, fb: twoShowActive.feedback }))
    // (6) 已显示但未选中的 pine 被点 → 先选中 pine（不隐藏）：两张网都在，pine=active+pressed，navy=显示未选中
    classicAssert(errs, JSON.stringify(twoSelectPine.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && JSON.stringify(presetsOf(twoSelectPine)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', 'r3c1:7', 'true', 'false', 'true'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已选中「深绿\/亮绿」双色网/.test(twoSelectPine.feedback || '') && /保留显示/.test(twoSelectPine.feedback || '') && /双色 · 深绿\/亮绿/.test(twoSelectPine.note || '') && /起点 r3c1:7/.test(twoSelectPine.note || ''), 'clicking the other SHOWN unselected pair (pine-pink) selects it WITHOUT hiding it; both nets stay, got ' + JSON.stringify({ presets: presetsOf(twoSelectPine), fb: twoSelectPine.feedback, note: twoSelectPine.note }))
    // (7) 再点已选中且显示中的 pine → 才隐藏 pine 并清掉选中（navy 仍显示未选中）
    classicAssert(errs, JSON.stringify(twoHideOther.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'navy-yellow'])) && JSON.stringify(presetsOf(twoHideOther)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', 'r3c1:7', 'false', 'true', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已隐藏「深绿\/亮绿」/.test(twoHideOther.feedback || '') && /起点 r3c1:7 保留/.test(twoHideOther.feedback || ''), 'clicking the selected shown pine-pink hides ONLY it and clears the selection; navy stays shown but unselected, start kept, got ' + JSON.stringify({ presets: presetsOf(twoHideOther), fb: twoHideOther.feedback }))
    // (8) 点已隐藏的 pine → 重新显示并选中
    classicAssert(errs, JSON.stringify(twoActiveGreen.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && twoActiveGreen.presets.find((p) => p.id === 'pine-pink').active === 'true' && twoActiveGreen.presets.find((p) => p.id === 'pine-pink').pressed === 'true' && /已显示并选中「深绿\/亮绿」/.test(twoActiveGreen.feedback || ''), 'clicking the hidden pine-pink again restores its network and selects it, got ' + JSON.stringify({ presets: presetsOf(twoActiveGreen), fb: twoActiveGreen.feedback }))
    // reactive: candidate change breaks only green/magenta; start stays; restore brings it back
    classicAssert(errs, cand7BeforeTwo && cand7BeforeTwo.pressed === 'true' && cand7BeforeTwo.disabled === false, 'r3c2 has candidate 7 pressed before toggling it off, got ' + JSON.stringify(cand7BeforeTwo))
    classicAssert(errs, JSON.stringify(twoAfterOff.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'navy-yellow'])) && JSON.stringify(presetsOf(twoAfterOff)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', 'r3c1:7', 'true', 'false', 'true'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]), 'candidate change recomputes networks: green/magenta boxes vanish, blue/orange stays, start r3c1:7 stays recorded + pressed (shown intent), got ' + JSON.stringify({ boxes: twoAfterOff.boxes.map((b) => [b.id, b.color, b.net]), presets: presetsOf(twoAfterOff) }))
    classicAssert(errs, /双色 · 深绿\/亮绿/.test(twoAfterOff.note || '') && /不在强关系网中/.test(twoAfterOff.note || '') && /网络暂不显示/.test(twoAfterOff.note || '') && /再点 r3c1:7 取消/.test(twoAfterOff.note || ''), 'note explains the stale start is currently hidden and how to cancel it, got ' + JSON.stringify(twoAfterOff.note))
    classicAssert(errs, JSON.stringify(twoAfterOn.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && /深绿 1 \/ 亮绿 1/.test(twoAfterOn.note || ''), 'candidate 7 back → green/magenta network returns automatically, got ' + JSON.stringify(twoAfterOn.boxes.map((b) => [b.id, b.color, b.net])))
    // invalid start rejected
    classicAssert(errs, JSON.stringify(presetsOf(twoBad)) === JSON.stringify(presetsOf(twoAfterOn)) && JSON.stringify(twoBad.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(twoAfterOn.boxes.map((b) => [b.id, b.color, b.net])) && /不在强关系网中/.test(twoBad.feedback || '') && /未设置起点/.test(twoBad.feedback || ''), 'candidate outside the strong graph (' + twoInfo.nonStrong + ') is rejected: no start change, no boxes, feedback explains, got ' + JSON.stringify({ feedback: twoBad.feedback, presets: presetsOf(twoBad) }))
    // cancel one network by clicking its start candidate again
    classicAssert(errs, JSON.stringify(twoRemovedOne.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'navy-yellow'])) && JSON.stringify(presetsOf(twoRemovedOne)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', '', 'false', 'false', 'true'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已取消「深绿\/亮绿」双色网/.test(twoRemovedOne.feedback || '') && /双色 · 深绿\/亮绿：未设起点/.test(twoRemovedOne.note || ''), 'clicking the same start candidate (r3c1:7) cancels only the green/magenta network; blue/orange stays; pair stays selected unset, got ' + JSON.stringify({ boxes: twoRemovedOne.boxes.map((b) => [b.id, b.net]), presets: presetsOf(twoRemovedOne), feedback: twoRemovedOne.feedback }))
    classicAssert(errs, JSON.stringify(twoAgain.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && twoAgain.presets.find((p) => p.id === 'pine-pink').start === 'r3c1:7' && twoAgain.presets.find((p) => p.id === 'pine-pink').pressed === 'true', 'clicking r3c1:7 again re-creates the green/magenta network on the selected pair, got ' + JSON.stringify({ presets: presetsOf(twoAgain), boxes: twoAgain.boxes.map((b) => [b.id, b.net]) }))
    // hide with start retained, show restores it
    classicAssert(errs, JSON.stringify(twoHideStart.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(planBlue.nodes.map((id) => [id, planBlue.colors[id], 'navy-yellow'])) && JSON.stringify(presetsOf(twoHideStart)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', 'r3c1:7', 'false', 'true', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已隐藏「深绿\/亮绿」/.test(twoHideStart.feedback || ''), 'hiding a pair hides its network but retains its start (r3c1:7); blue/orange stays, got ' + JSON.stringify({ presets: presetsOf(twoHideStart), feedback: twoHideStart.feedback }))
    classicAssert(errs, JSON.stringify(twoRestored.boxes.map((b) => [b.id, b.color, b.net])) === JSON.stringify(bothExpect) && JSON.stringify(presetsOf(twoRestored)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', 'r3c1:7', 'true', 'false', 'true'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已显示并选中「深绿\/亮绿」/.test(twoRestored.feedback || ''), 'clicking the hidden pair again restores its network with the retained start and selects it, got ' + JSON.stringify({ presets: presetsOf(twoRestored), feedback: twoRestored.feedback }))
    // ---- 候选色 K 清除 = clear ONLY candidate-number colours; 双值 whites + 双色 nets stay ----
    const bothIds = JSON.stringify(bothExpect)
    classicAssert(errs, twoWithBi.activeTab === 'two' && twoWithBi.biPressed === 'true' && /已开启双值格自动白框/.test(twoWithBi.feedback || '') && /2 个候选 white/.test(twoWithBi.feedback || '') && JSON.stringify(twoWithBi.boxes.map((b) => [b.id, b.color, b.net])) === bothIds, '双值 auto enabled with both nets shown: 2 white candidates (r3c1:7/r3c2:7, covered by the green/magenta net) + 4 net boxes; feedback says 2 个候选 white, got ' + JSON.stringify({ bi: twoWithBi.biPressed, fb: twoWithBi.feedback, boxes: twoWithBi.boxes.map((b) => [b.id, b.color, b.net]) }))
    classicAssert(errs, twoKOnlyBi.activeTab === 'candcolor' && twoKOnlyBi.biPressed === 'true' && twoKOnlyBi.candClearDisabled === true && /清除只清候选色/.test(twoKOnlyBi.note || '') && /双值白框\/双色网保留/.test(twoKOnlyBi.note || '') && /双色网 2 个不受影响/.test(twoKOnlyBi.note || '') && JSON.stringify(twoKOnlyBi.boxes.map((b) => [b.id, b.color, b.net])) === bothIds && /双值格自动/.test(twoKOnlyBi.note || ''), '候选色 K with ONLY 2 white 双值 boxes + 2 双色 nets: 清除 DISABLED (must not clear 双值/双色); note says 清除 only clears candidate colours and 2 双色网 unaffected, got ' + JSON.stringify({ clear: twoKOnlyBi.candClearDisabled, note: twoKOnlyBi.note, boxes: twoKOnlyBi.boxes.map((b) => [b.id, b.color]) }))
    classicAssert(errs, twoKManual.activeTab === 'candcolor' && twoKManual.biPressed === 'true' && twoKManual.candClearDisabled === false && twoKManual.boxes.some((b) => b.id === 'r2c1:4' && b.color === 'blue') && netBoxes(twoKManual, 'navy-yellow').length === 2 && netBoxes(twoKManual, 'pine-pink').length === 2 && /3 个候选色/.test(twoKManual.note || '') && /候选 r2c1:4 → 蓝色/.test(twoKManual.feedback || ''), 'manual blue r2c1:4 on top of whites+nets → 清除 enabled (only the manual colour is clearable); 3 个候选色 in note, got ' + JSON.stringify({ clear: twoKManual.candClearDisabled, note: twoKManual.note, feedback: twoKManual.feedback, boxes: twoKManual.boxes.map((b) => [b.id, b.color]) }))
    classicAssert(errs, twoKCleared.activeTab === 'candcolor' && twoKCleared.biPressed === 'true' && twoKCleared.candClearDisabled === true && !twoKCleared.boxes.some((b) => b.id === 'r2c1:4') && netBoxes(twoKCleared, 'navy-yellow').length === 2 && netBoxes(twoKCleared, 'pine-pink').length === 2 && /已清除 1 个候选色/.test(twoKCleared.feedback || '') && /双值白框与双色网保留/.test(twoKCleared.feedback || '') && /2 个候选色/.test(twoKCleared.note || ''), 'K 清除 removes ONLY the manual blue r2c1:4: 2 双色 nets stay, 双值 auto stays ON (biPressed=true), 2 white boxes stay in candColors, 清除 disables itself; feedback says 已清除 1 个候选色（双值白框与双色网保留）, got ' + JSON.stringify({ boxes: twoKCleared.boxes.map((b) => [b.id, b.color, b.net]), bi: twoKCleared.biPressed, clear: twoKCleared.candClearDisabled, feedback: twoKCleared.feedback, note: twoKCleared.note }))
    classicAssert(errs, twoAfterKClear.activeTab === 'two' && twoAfterKClear.biPressed === 'true' && JSON.stringify(twoAfterKClear.boxes.map((b) => [b.id, b.color, b.net])) === bothIds && JSON.stringify(twoAfterKClear.presets.map((p) => [p.id, p.start, p.pressed, p.hidden])) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false'], ['pine-pink', 'r3c1:7', 'true', 'false'], ['plum-green', '', 'false', 'false'], ['red-sky', '', 'false', 'false']]), 'after K 清除 both 双色 nets (starts + shown) and 双值 auto are intact, got ' + JSON.stringify({ presets: presetsOf(twoAfterKClear), boxes: twoAfterKClear.boxes.map((b) => [b.id, b.net]), bi: twoAfterKClear.biPressed }))
    // hiding the green/magenta net reveals the PRESERVED white boxes (r3c1:7 / r3c2:7) next to the blue/orange net
    const whitesShownIds = twoWhitesShown.boxes.filter((b) => b.color === 'white').map((b) => b.id).sort()
    classicAssert(errs, JSON.stringify(whitesShownIds) === JSON.stringify(['r3c1:7', 'r3c2:7']) && netBoxes(twoWhitesShown, 'navy-yellow').length === 2 && twoWhitesShown.boxes.every((b) => b.color === 'white' || b.net === 'navy-yellow') && twoWhitesShown.biPressed === 'true' && JSON.stringify(twoWhitesShown.presets.map((p) => [p.id, p.start, p.pressed, p.hidden, p.active])) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', 'r3c1:7', 'false', 'true', 'false'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]) && /已隐藏 1 个颜色对/.test(twoWhitesShown.note || ''), 'hiding green/magenta (start r3c1:7 kept) reveals the preserved 双值 white boxes r3c1:7/r3c2:7 + blue/orange net; green/magenta hidden+pressed=false+active=false, got ' + JSON.stringify({ boxes: twoWhitesShown.boxes.map((b) => [b.id, b.color, b.net]), presets: presetsOf(twoWhitesShown), note: twoWhitesShown.note }))
    classicAssert(errs, twoNetsBack.biPressed === 'true' && JSON.stringify(twoNetsBack.boxes.map((b) => [b.id, b.color, b.net])) === bothIds && JSON.stringify(presetsOf(twoNetsBack)) === JSON.stringify([['navy-yellow', 'r1c4:3', 'true', 'false', 'false'], ['pine-pink', 'r3c1:7', 'true', 'false', 'true'], ['plum-green', '', 'false', 'false', 'false'], ['red-sky', '', 'false', 'false', 'false']]), 'showing green/magenta again overlays its net over the preserved whites; both nets shown, green/magenta active, got ' + JSON.stringify({ presets: presetsOf(twoNetsBack), boxes: twoNetsBack.boxes.map((b) => [b.id, b.color, b.net]) }))
    classicAssert(errs, twoFinal.activeTab === 'two' && twoFinal.boxes.length === 0 && twoFinal.glyphs.length === 0 && twoFinal.biPressed === 'false' && twoFinal.clearPresent === false && JSON.stringify(twoFinal.presets.map((p) => [p.id, p.start, p.pressed, p.hidden])) === JSON.stringify([['navy-yellow', '', 'false', 'false'], ['pine-pink', '', 'false', 'false'], ['plum-green', '', 'false', 'false'], ['red-sky', '', 'false', 'false']]) && twoFinal.options.length === 4 && /双色 · 夜航蓝\/亮黄：未设起点/.test(twoFinal.note || ''), 'cleanup: 双值 auto off (whites removed) + both nets cancelled via their start candidates; no boxes, no starts, no 清除 button in 双色, got ' + JSON.stringify({ presets: presetsOf(twoFinal), bi: twoFinal.biPressed, boxes: twoFinal.boxes.length, note: twoFinal.note }))
    add('classic 双色: 独立页签（T）— 4 个高对比预设颜色对（夜航蓝/亮黄、深绿/亮绿、紫/亮粉、中国红/晴空蓝），各配 1 个候选数起点；点颜色对「先选中」：点未选中的先选中它（已显示的保持显示、已隐藏的重新显示，不先隐藏），再点已选中且显示中的才隐藏并清掉选中（隐藏保留起点，再点恢复并选中；无清除按钮）；再点同候选取消该网；多网并存、网内覆盖/网外保留；盘面变化自动重算（失强关系网隐藏、恢复自动回来）；与高亮独立；候选色 K 的「清除」只清候选色，保留双色网与双值白框（并保持双值自动开启）', errs.length === 0, '4 preset pairs, no 清除; one net 2 boxes; two nets 4 boxes (navy/yellow + pine/pink); pair click selects first (clicking a shown but unselected pair selects it, keeps its net shown — then a second click on the selected shown pair hides it and clears selection, start kept; clicking a hidden pair re-shows + selects); cancel via same start; reactive stale start hides/returns; invalid start rejected; independent from 高亮 4; K 清除 disabled with only whites+nets, enabled with manual blue, removes only the manual colour, keeps both nets + 2 whites + auto-follow; hidden net reveals preserved whites', errs)
  }
  // 多选: toggle on, tap two cells, batch paint both, then drag r1c1→r1c3 (paints r1c1+r1c3; no rectangle) and exit multi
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
    classicAssert(errs, multiOn.pressed === 'true' && /^多选(V)?$/.test(multiOn.label), '多选 toggle on, got ' + JSON.stringify(multiOn))
    classicAssert(errs, JSON.stringify(multiSel.cells) === JSON.stringify(['r2c1', 'r2c2']) && String(multiSel.count || '').includes('2 格'), 'tapping two cells in 多选 selects both, got ' + JSON.stringify(multiSel))
    classicAssert(errs, multiPaint.r2c1 === '#89d4ac' && multiPaint.r2c2 === '#89d4ac', '着色 swatch paints BOTH selected cells, got ' + JSON.stringify(multiPaint))
    classicAssert(errs, JSON.stringify(dragSel.cells) === JSON.stringify(['r1c1', 'r1c3', 'r2c1', 'r2c2']), 'drag r1c1→r1c3 in 多选 paints r1c1 + r1c3 into the existing selection (path, no rectangle; r1c2 NOT selected), got ' + JSON.stringify(dragSel))
    classicAssert(errs, multiOff.pressed === 'false', 'clicking 多选 again turns multi off, got ' + JSON.stringify(multiOff))
    add('classic 多选: toggle on → tap r2c1+r2c2 → 着色 paints both → drag r1c1→r1c3 paints r1c1+r1c3 (path, not a rectangle; r1c2 skipped) → toggle off', errs.length === 0, 'selected 2; both #89d4ac; drag adds r1c1+r1c3 → 4 cells; pressed false', errs)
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
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true, cancelable: true }));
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
    // 5) XY highlight is also sticky: R + Y (续十七; XY moved X → Y) → outside pointerdown keeps XY + toolbar; 0 clears.
    fig().focus();
    await sleep(100);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true, cancelable: true }));
    await sleep(80);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', code: 'KeyY', bubbles: true, cancelable: true }));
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
    classicAssert(errs, fpState('xyBefore').pressedHl === 'highlight:xy' && JSON.stringify(fpState('xyBefore').xyCells) === JSON.stringify(['r1c4']) && fpState('xyBefore').xyRings === 1, 'R+Y highlights the bivalue cell r1c4 with an XY ring, got ' + JSON.stringify(fp.xyBefore))
    classicAssert(errs, fpState('xyAfterOutside').pressedHl === 'highlight:xy' && JSON.stringify(fpState('xyAfterOutside').xyCells) === JSON.stringify(['r1c4']) && fpState('xyAfterOutside').xyRings === 1 && fpState('xyAfterOutside').toolbar === 1, 'XY highlight + toolbar survive an outside click, got ' + JSON.stringify(fp.xyAfterOutside))
    classicAssert(errs, fpState('xyCleared').pressedHl === null && fpState('xyCleared').xyCells.length === 0 && fpState('xyCleared').xyRings === 0 && fpState('xyCleared').toolbar === 0, '0 clears XY and lets the toolbar collapse, got ' + JSON.stringify(fp.xyCleared))
    add('classic 高亮失焦: H+4、选已填 r1c1 自动高亮 5、XY 在 blur / 点外部后保持（高亮+工具条），选区保留；0 才清', errs.length === 0, 'R4: 4 values/4 rings; auto 5: 3 values/3 rings + r1c1; XY: r1c4 + ring; all survive outside; 0 clears', errs)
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
  await pressKey('r'); await sleep2(140)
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
    const state = () => { const f = fig(); const b = f.querySelector('[data-sb-multi-toggle]'); const tb = f.querySelector('[data-sb-toolbar]'); const sv = svg(); const pressed = tb ? tb.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]') : null; return { multiPressed: b ? b.getAttribute('aria-pressed') : null, selectedCells: [...f.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('data-sb-selection-cell')).sort(), pressedHl: pressed ? pressed.getAttribute('data-sb-option') : null, hlValues: [...sv.querySelectorAll('[data-sb-highlight="value"]')].map((e) => e.getAttribute('data-sb-highlight-cell')).sort(), hlRings: sv.querySelectorAll('[data-sb-highlight-ring]').length, selFills: [...f.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('fill')).sort(), selOutline: (() => { const o = f.querySelector('[data-sb-selection-outline]'); return o ? o.getAttribute('stroke') + '/' + o.getAttribute('stroke-width') : null })(), wash24: [...sv.querySelectorAll('[fill]')].filter((e) => (e.getAttribute('fill') || '').replace(/\s/g, '') === 'rgba(11,79,189,.24)').length, toolbar: f.querySelectorAll('[data-sb-toolbar]').length }; };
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
    // 2026-12-27 晚（续六）: 多选 ON 下点已填格也直接选中（蓝色选中态，不再只是浅高亮/未选格）；
    // 高亮切换按规则取消旧的多选框；选中 fill 统一 .24，高亮值格不再叠色（fill 仍 .24）。
    classicAssert(errs, JSON.stringify(s('addFilled').selectedCells) === JSON.stringify(['r1c1']) && s('addFilled').multiPressed === 'true' && s('addFilled').pressedHl === 'highlight:5' && JSON.stringify(s('addFilled').hlValues) === JSON.stringify(five) && s('addFilled').hlRings === 3 && JSON.stringify(s('addFilled').selFills) === JSON.stringify(['none']) && s('addFilled').selOutline === '#0b4fbd/3.2' && s('addFilled').wash24 === 0, 'clicking filled r1c1=5 while multi-selecting switches focus 4→5, cancels the old multi boxes (多选 stays on) and selects the clicked cell (border-only: rect fill=none + #0b4fbd 3.2 outline, no .24 fill, no tint stacking), got ' + JSON.stringify(s('addFilled')))
    classicAssert(errs, JSON.stringify(s('toggleOff').selectedCells) === JSON.stringify(['r1c1', 'r2c1']) && s('toggleOff').multiPressed === 'true' && s('toggleOff').pressedHl === 'highlight:5' && s('toggleOff').hlRings === 3 && JSON.stringify(s('toggleOff').selFills) === JSON.stringify(['none', 'none']) && s('toggleOff').selOutline === '#0b4fbd/3.2' && s('toggleOff').wash24 === 0, 'clicking empty r2c1 after the highlight switch adds a box (r1c1 stays selected, both border-only fill=none + merged outline, no .24 fill) and keeps 高亮 5, got ' + JSON.stringify(s('toggleOff')))
    classicAssert(errs, JSON.stringify(s('escape').selectedCells) === JSON.stringify([]) && s('escape').multiPressed === 'false' && s('escape').pressedHl === 'highlight:5' && JSON.stringify(s('escape').hlValues) === JSON.stringify(five), 'Escape exits multi/selection but keeps 高亮 5 (0/清除 clears), got ' + JSON.stringify(s('escape')))
    classicAssert(errs, s('cleared').pressedHl === null && s('cleared').hlValues.length === 0 && s('cleared').hlRings === 0 && s('cleared').selectedCells.length === 0, '0 clears the sticky highlight + selection, got ' + JSON.stringify(s('cleared')))
    add('classic 高亮保持: 选空格（单选/多选加选/取消）都不清高亮；多选下点已填 5 切到 5、旧多选框取消、点中的 r1c1 直接选中（只蓝框：rect fill=none + 蓝边 3.2，无 .24 淡蓝底）；之后点空格加框仍保持 5（两格 fill=none）；Escape 只退出多选并保留高亮；0/清除才清', errs.length === 0, 'single empty keeps 4; multi +empty keeps 4; filled r1c1 switches 4→5 + cancels old boxes + selects r1c1 (fill none + outline); empty click adds r2c1 (both fill none) keeps 5; Escape keeps 5; 0 clears', errs)
  }
  await pressKey('0'); await sleep2(140)
  const errsReset = []

  // 重做 (2026-12-27 late) = ONE click: appends a 重启 node at the END of the current
  // timeline and restores 题目最初; earlier steps stay (timeline visible, 重启 current);
  // no two-step confirm / armed label; the draft keeps the timeline so refresh survives.
  const resetInfo = async () => evalAsync(cdp, `(() => {
    const fig = document.querySelector('figure');
    const btn = fig.querySelector('[data-sb-reset]');
    const svg = fig.querySelector('svg[data-sb-svg]');
    const fb = fig.querySelector('[data-sb-tag-feedback]');
    const tv = fig.querySelector('[data-sb-tag-value]');
    const bar = fig.querySelector('[data-sb-history]');
    const blocks = bar ? [...bar.querySelectorAll('[data-sb-history-block]')] : [];
    const last = blocks[blocks.length - 1];
    return {
      label: btn ? btn.textContent : null, disabled: btn ? btn.disabled : null, title: btn ? btn.title : '',
      feedback: fb ? fb.textContent : '', values: svg.querySelectorAll('text[data-sb-value]').length,
      bar: Boolean(bar), tag: tv ? tv.textContent : null,
      blocks: blocks.map((b) => ({ label: b.getAttribute('data-sb-history-label'), kind: b.getAttribute('data-sb-history-kind'), current: b.getAttribute('data-sb-history-current') === 'true' })),
      lastBlock: last ? { label: last.getAttribute('data-sb-history-label'), kind: last.getAttribute('data-sb-history-kind'), current: last.getAttribute('data-sb-history-current') === 'true' } : null,
      steps: bar ? Number(bar.getAttribute('data-sb-history-steps')) : null,
      draft: Object.keys(localStorage).filter((k) => k.indexOf('sudoku-board:edit') === 0),
    };
  })()`)
  const preReset = await resetInfo()
  classicAssert(errsReset, /^重做(B)?$/.test(preReset.label) && preReset.disabled === false && /重启/.test(preReset.title) && /题目最初/.test(preReset.title) && preReset.bar === true && preReset.steps > 0, '重做 button present (label 重做, enabled, title explains the 重启 timeline node + 题目最初; timeline visible before reset); got ' + JSON.stringify(preReset))
  classicAssert(errsReset, await clickSel('[data-sb-reset]', 'figure'), '重做 click (single click, no confirm)')
  await sleep2(320)
  const postReset = await resetInfo()
  classicAssert(errsReset, /^重做(B)?$/.test(postReset.label) && postReset.disabled === true && postReset.bar === true && postReset.values === 23 && postReset.steps === preReset.steps + 1 && /已重做/.test(postReset.feedback) && /重启/.test(postReset.feedback) && !/再点一次/.test(postReset.feedback) && postReset.lastBlock && postReset.lastBlock.label === '重启' && postReset.lastBlock.kind === 'restart' && postReset.lastBlock.current === true && postReset.draft.some((k) => k.indexOf('sudoku-board:edit:v1:') === 0), 'single 重做 click immediately restores 题目最初 (23 givens) + appends the 重启 block at the timeline END (current, kind restart; earlier steps kept; label stays 重做; no 再点一次 confirm; draft keeps the timeline); got ' + JSON.stringify(postReset))
  st = await readState('figure')
  {
    const errs = []
    classicAssert(errs, st && st.tag === baseTag, 'reset restores base tag, got ' + JSON.stringify(st && st.tag))
    classicAssert(errs, st && st.givens.length === 23 && st.values.length === 23, 'reset leaves only the 23 givens')
    classicAssert(errs, st && !st.values.some((v) => v[0] === 'r1c2'), 'user fill removed by reset')
    const cleared = await evalAsync(cdp, `(() => { const fig = document.querySelector('figure'); return { links: fig.querySelectorAll('[data-sb-link]').length, colored: fig.querySelectorAll('[data-sb-cand-color]').length, selections: fig.querySelectorAll('[data-sb-selection]').length, r1c2: (fig.querySelector('[data-cell="r1c2"]') || {}).getAttribute ? fig.querySelector('[data-cell="r1c2"]').getAttribute('fill') : null } })()`)
    classicAssert(errs, cleared.links === 0 && cleared.colored === 0 && cleared.selections === 0, 'reset clears links, candidate colours and selection, got ' + JSON.stringify(cleared))
    add('classic 重做: 单次点击 = 时间轴末尾追加「重启」并回题目最初（无二次确认/按钮文字始终 重做；前面的步骤保留、重启为当前块；填数/候选/链/候选色/选区清空；草稿保留时间轴；干净后按钮禁用）', errsReset.length === 0 && errs.length === 0, 'tag back to ' + baseTag + '; 0 links/colours/selections; last block 重启', errsReset.concat(errs))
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
    await key('r')
    const digit4HlTab = await readHlOnly()
    await key('q')
    await key('4')
    const digit4Off = await readHlOnly()
    await key('w')
    await key('6')
    const cand6 = await readHlOnly()
    await key('r')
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
      classicAssert(errs, JSON.stringify(sbState.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'als']), 'sidebar classic tabs 8 incl ALS, got ' + JSON.stringify(sbState.tabs))
      classicAssert(errs, sbState.hasTagValueNode === false && !/@Mefr#/.test(sbState.metaText), 'sidebar hides @Mefr# tag')
      classicAssert(errs, sbState.toolbarCount === 1 && sbState.toolbarRows.options === 1 && sbState.toolbarRows.tabs === 1 && sbState.toolbarRows.info === 1 && sbState.toolbarRows.note === 1, 'sidebar fixed 4 rows, got ' + JSON.stringify(sbState.toolbarRows))
      classicAssert(errs, (/快捷键 Q\/W\/E\/R\/A\/S\/D\/F 切工具/.test(sbState.noteText || '') && !/边界/.test(sbState.noteText || '')) || /高亮：/.test(sbState.noteText || ''), 'sidebar note shows the default 高亮 tool note (or the Q/W/E/H/L/K/T/A shortcut hint), got ' + JSON.stringify(sbState.noteText))
      classicAssert(errs, sbState.options.filter((o) => !o.k.endsWith(':clear')).every((o) => !o.disabled), 'digit/candidate options stay enabled without selection (clicks no-op), got ' + JSON.stringify(sbState.options.filter((o) => !o.k.endsWith(':clear') && o.disabled)))
    }
    classicAssert(errs, sbMetrics && sbMetrics.shell.sw <= sbMetrics.shell.w + 1 && sbMetrics.shell.sh <= sbMetrics.shell.h + 1, 'no sidebar overflow ' + JSON.stringify(sbMetrics && sbMetrics.shell))
    classicAssert(errs, sbMetrics && sbMetrics.figure && sbMetrics.figure.right <= sbMetrics.shell.right + 1 && sbMetrics.figure.left >= sbMetrics.shell.left - 1, 'figure within shell width, figure=' + JSON.stringify(sbMetrics && sbMetrics.figure) + ' shell=' + JSON.stringify(sbMetrics && sbMetrics.shell))
    classicAssert(errs, sbMetrics && sbMetrics.svg && sbMetrics.svg.w > 300 && sbMetrics.svg.h > 300, 'board fills sidebar, got ' + JSON.stringify(sbMetrics && sbMetrics.svg))
    add('classic sidebar 760: givens/boxes/8 tabs/4 fixed rows, hides @Mefr#, fits', errs.length === 0, 'svg ' + JSON.stringify(sbMetrics && sbMetrics.svg && [sbMetrics.svg.w, sbMetrics.svg.h]) + '; 4 rows; note Q/W/E/H/L/K/T/A', errs)
  }
  // sidebar edit: click r1c2 → switch to candidate (default is 高亮) → candidate 2 → live sync; then q + digit 4 → live sync
  await clickCell('r1c2', sbRoot)
  await pressKey('w')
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
  // sidebar record = save snapshot + insert tag + 同步当前盘; the recording sidebar must
  // NOT remount on the current-card updatedAt bump it caused (keep local timeline/history);
  // other sidebars (2b below, external updatedAt) still auto-follow.
  const sbRecBefore = await evalAsync(cdp, `(() => {
    const root = document.querySelector('[data-sb-sidebar="ready"]');
    const fig = root ? root.querySelector('figure') : null;
    const bar = fig ? fig.querySelector('[data-sb-history]') : null;
    const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
    const svg = fig ? fig.querySelector('svg[data-sb-svg]') : null;
    const el = svg ? svg.querySelector('text[data-sb-value="r1c2"]') : null;
    return { updatedAt: window.__sidebarState.updatedAt, gets: window.__sidebarState.gets, hist: { count: nodes.length, labels: nodes.map((n) => n.getAttribute('data-sb-history-label')), current: bar ? bar.getAttribute('data-sb-history-current') : null }, r1c2: el ? el.textContent : null };
  })()`)
  const sbTagRes = await evalAsync(cdp, `(() => {
    const root = document.querySelector('[data-sb-sidebar="ready"]');
    window.__insertedTags.length = 0; window.__snapshots.length = 0;
    const btn = root.querySelector('[data-sb-tag-action="record"]'); if (!btn) return { error: 'no sidebar record button' };
    btn.click();
    return new Promise((resolve) => setTimeout(() => {
      const fb = root.querySelector('[data-sb-tag-feedback]');
      const fig = root.querySelector('figure');
      const bar = fig ? fig.querySelector('[data-sb-history]') : null;
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const svg = fig ? fig.querySelector('svg[data-sb-svg]') : null;
      const el = svg ? svg.querySelector('text[data-sb-value="r1c2"]') : null;
      resolve({ inserted: window.__insertedTags.map((x) => ({ ...x })), snapshots: window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))), feedback: fb ? fb.textContent : null, updatedAt: window.__sidebarState.updatedAt, gets: window.__sidebarState.gets, hist: { count: nodes.length, labels: nodes.map((n) => n.getAttribute('data-sb-history-label')), current: bar ? bar.getAttribute('data-sb-history-current') : null }, r1c2: el ? el.textContent : null });
    }, 260));
  })()`)
  await sleep2(1750)
  const sbRecLater = await evalAsync(cdp, `(() => {
    const root = document.querySelector('[data-sb-sidebar="ready"]');
    const fig = root ? root.querySelector('figure') : null;
    const bar = fig ? fig.querySelector('[data-sb-history]') : null;
    const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
    const svg = fig ? fig.querySelector('svg[data-sb-svg]') : null;
    const el = svg ? svg.querySelector('text[data-sb-value="r1c2"]') : null;
    return { gets: window.__sidebarState.gets, updatedAt: window.__sidebarState.updatedAt, r1c2: el ? el.textContent : null, hist: { count: nodes.length, labels: nodes.map((n) => n.getAttribute('data-sb-history-label')), current: bar ? bar.getAttribute('data-sb-history-current') : null } };
  })()`)
  {
    const errs = []
    const ins = sbTagRes && sbTagRes.inserted && sbTagRes.inserted[0]
    const snap = sbTagRes && sbTagRes.snapshots && sbTagRes.snapshots[0] && sbTagRes.snapshots[0].snapshot
    classicAssert(errs, ins && ins.via === 'reference' && /^@Mefr#[0-9a-f]{8}:record$/.test(ins.ref || ''), 'sidebar record inserts @Mefr#…:record, got ' + JSON.stringify(ins))
    classicAssert(errs, snap && snap.variant === 'classic' && Object.keys(snap.givens || {}).length === 23 && snap.values.r1c2 === 4, 'sidebar record snapshot carries classic/givens/fill')
    classicAssert(errs, sbTagRes && sbTagRes.snapshots && sbTagRes.snapshots[0] && sbTagRes.snapshots[0].sessionId === 'sess-ui', 'sidebar record POST carries its sessionId for the Host mirror, got ' + JSON.stringify(sbTagRes && sbTagRes.snapshots && sbTagRes.snapshots[0] && sbTagRes.snapshots[0].sessionId))
    classicAssert(errs, /已插入/.test(sbTagRes && sbTagRes.feedback || '') && /已同步当前盘/.test(sbTagRes && sbTagRes.feedback || ''), 'sidebar record feedback says 已插入 + 已同步当前盘, got ' + JSON.stringify(sbTagRes && sbTagRes.feedback))
    classicAssert(errs, sbRecBefore && sbTagRes && sbRecBefore.updatedAt !== sbTagRes.updatedAt && sbTagRes.updatedAt !== '', 'record sync bumps current-card.updatedAt (harness mimics Host), got before=' + JSON.stringify(sbRecBefore && sbRecBefore.updatedAt) + ' after=' + JSON.stringify(sbTagRes && sbTagRes.updatedAt))
    classicAssert(errs, sbRecBefore && sbTagRes && sbRecBefore.hist.count >= 2 && sbTagRes.hist.count === sbRecBefore.hist.count && JSON.stringify(sbTagRes.hist.labels) === JSON.stringify(sbRecBefore.hist.labels) && sbTagRes.r1c2 === '4', 'own record: sidebar does NOT remount immediately (timeline labels kept, r1c2=4); before=' + JSON.stringify(sbRecBefore && sbRecBefore.hist) + ' after=' + JSON.stringify(sbTagRes && sbTagRes.hist))
    classicAssert(errs, sbRecLater && sbTagRes && sbRecLater.gets > sbTagRes.gets && sbRecLater.hist.count === sbRecBefore.hist.count && JSON.stringify(sbRecLater.hist.labels) === JSON.stringify(sbRecBefore.hist.labels) && sbRecLater.hist.current === sbRecBefore.hist.current && sbRecLater.r1c2 === '4' && sbRecLater.updatedAt === sbTagRes.updatedAt, 'own record: polling ran but self-sync was ignored — local timeline/state kept (no remount); got ' + JSON.stringify({ gets: sbRecLater && sbRecLater.gets, beforeGets: sbTagRes && sbTagRes.gets, hist: sbRecLater && sbRecLater.hist, beforeHist: sbRecBefore && sbRecBefore.hist, r1c2: sbRecLater && sbRecLater.r1c2 }))
    add('classic sidebar 记录 = 同步当前盘: 侧栏点记录 → 保存快照+插 tag+POST 带 sessionId，反馈「已同步当前盘」；Host 同步 current-card 后轮询看到 updatedAt 变化但这是自己的 record（self-sync guard 忽略一次），侧栏不重挂、本地时间轴/选区/已改状态保留；其他设备/聊天卡 record 的 updatedAt 变化仍走下面的自动跟随', errs.length === 0, 'snapshot+tag; sessionId sess-ui; feedback 已插入+已同步当前盘; updatedAt bumped; timeline labels count/current kept immediately & after 1.75s poll (gets grew); r1c2=4 kept', errs)
  }

  // 分析/提示 also save + sync current-card: sidebar records their refs, feedback says
  // 已同步当前盘, current-card.updatedAt bumps, and the self-sync guard keeps this pane's
  // timeline/state (no remount) after polling.
  {
    const errs = []
    const sbMore = await evalAsync(cdp, `(() => {
      const root = document.querySelector('[data-sb-sidebar="ready"]');
      window.__insertedTags.length = 0; window.__snapshots.length = 0;
      const read = () => {
        const fig = root.querySelector('figure');
        const bar = fig ? fig.querySelector('[data-sb-history]') : null;
        const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
        const svg = fig ? fig.querySelector('svg[data-sb-svg]') : null;
        const el = svg ? svg.querySelector('text[data-sb-value="r1c2"]') : null;
        return { hist: { count: nodes.length, labels: nodes.map((n) => n.getAttribute('data-sb-history-label')), current: bar ? bar.getAttribute('data-sb-history-current') : null }, r1c2: el ? el.textContent : null };
      };
      const click = (purpose) => new Promise((resolve) => {
        const b = root.querySelector('[data-sb-tag-action="' + purpose + '"]');
        if (!b) return resolve({ purpose, error: 'no ' + purpose + ' button' });
        b.click();
        setTimeout(() => { const fb = root.querySelector('[data-sb-tag-feedback]'); resolve({ purpose, feedback: fb ? fb.textContent : null, updatedAt: window.__sidebarState.updatedAt, gets: window.__sidebarState.gets }); }, 260);
      });
      return (async () => {
        const a = await click('analyze');
        const h = await click('hint');
        return { analyze: a, hint: h, inserted: window.__insertedTags.map((x) => ({ ...x })), snapshots: window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))), ...read(), gets: window.__sidebarState.gets, updatedAt: window.__sidebarState.updatedAt };
      })();
    })()`)
    await sleep2(1750)
    const sbMoreLater = await evalAsync(cdp, `(() => {
      const root = document.querySelector('[data-sb-sidebar="ready"]');
      const fig = root ? root.querySelector('figure') : null;
      const bar = fig ? fig.querySelector('[data-sb-history]') : null;
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const svg = fig ? fig.querySelector('svg[data-sb-svg]') : null;
      const el = svg ? svg.querySelector('text[data-sb-value="r1c2"]') : null;
      return { gets: window.__sidebarState.gets, updatedAt: window.__sidebarState.updatedAt, r1c2: el ? el.textContent : null, hist: { count: nodes.length, labels: nodes.map((n) => n.getAttribute('data-sb-history-label')), current: bar ? bar.getAttribute('data-sb-history-current') : null } };
    })()`)
    const purposes = (sbMore && sbMore.snapshots || []).map((x) => x.purpose)
    classicAssert(errs, sbMore && JSON.stringify(purposes) === JSON.stringify(['analyze', 'hint']), 'sidebar 分析/提示 each POST a snapshot (purposes analyze,hint), got ' + JSON.stringify(purposes))
    classicAssert(errs, sbMore && (sbMore.inserted || []).length === 2 && /:analyze$/.test(sbMore.inserted[0].ref || '') && /:hint$/.test(sbMore.inserted[1].ref || ''), 'sidebar 分析/提示 insert @Mefr#…:analyze and :hint tags, got ' + JSON.stringify((sbMore && sbMore.inserted || []).map((x) => x.ref)))
    classicAssert(errs, sbMore && (sbMore.snapshots || []).every((x) => x.sessionId === 'sess-ui'), 'sidebar 分析/提示 POSTs carry sessionId sess-ui, got ' + JSON.stringify((sbMore && sbMore.snapshots || []).map((x) => x.sessionId)))
    classicAssert(errs, sbMore && sbMore.analyze && sbMore.hint && /已插入「分析」tag/.test(sbMore.analyze.feedback || '') && /已同步当前盘/.test(sbMore.analyze.feedback || '') && /已插入「提示」tag/.test(sbMore.hint.feedback || '') && /已同步当前盘/.test(sbMore.hint.feedback || ''), 'sidebar 分析/提示 feedback says 已插入 + 已同步当前盘, got ' + JSON.stringify(sbMore && { a: sbMore.analyze && sbMore.analyze.feedback, h: sbMore.hint && sbMore.hint.feedback }))
    classicAssert(errs, sbMore && sbMore.analyze && sbMore.hint && sbMore.analyze.updatedAt && sbMore.analyze.updatedAt !== sbRecLater.updatedAt && sbMore.hint.updatedAt && sbMore.hint.updatedAt !== sbMore.analyze.updatedAt, 'sidebar 分析/提示 sync bumps current-card.updatedAt each time (harness mimics Host), got ' + JSON.stringify({ before: sbRecLater && sbRecLater.updatedAt, a: sbMore && sbMore.analyze && sbMore.analyze.updatedAt, h: sbMore && sbMore.hint && sbMore.hint.updatedAt }))
    classicAssert(errs, sbMore && sbRecBefore && sbMore.hist.count === sbRecBefore.hist.count && JSON.stringify(sbMore.hist.labels) === JSON.stringify(sbRecBefore.hist.labels) && sbMore.r1c2 === '4', 'sidebar 分析/提示 self-sync: immediate timeline/state kept (no remount, r1c2=4), got ' + JSON.stringify(sbMore && { hist: sbMore.hist, before: sbRecBefore && sbRecBefore.hist, r1c2: sbMore.r1c2 }))
    classicAssert(errs, sbMoreLater && sbMore && sbMoreLater.gets > sbMore.gets && sbMoreLater.hist.count === sbRecBefore.hist.count && JSON.stringify(sbMoreLater.hist.labels) === JSON.stringify(sbRecBefore.hist.labels) && sbMoreLater.r1c2 === '4' && sbMoreLater.updatedAt === sbMore.updatedAt, 'sidebar 分析/提示: polling ran but both self-syncs were ignored — local timeline/state kept; got ' + JSON.stringify({ gets: sbMoreLater && sbMoreLater.gets, beforeGets: sbMore && sbMore.gets, hist: sbMoreLater && sbMoreLater.hist, before: sbRecBefore && sbRecBefore.hist, r1c2: sbMoreLater && sbMoreLater.r1c2 }))
    add('classic sidebar 分析/提示 also 存档+同步当前盘: 侧栏点分析、提示同样保存快照+插 tag+POST 带 sessionId，反馈「已同步当前盘」；current-card.updatedAt 各 bump 一次；self-sync guard 对每次自己的 tag 同步各忽略一次 → 轮询后时间轴/盘面/r1c2 保持不变（不重挂）；其他设备/聊天卡 tag 的更新仍自动跟随', errs.length === 0, 'purposes [analyze,hint]; refs :analyze/:hint; sessionId sess-ui; feedback 已插入+已同步当前盘; updatedAt bumped twice; timeline count/current & r1c2=4 kept immediately & after 1.75s poll (gets grew)', errs)
  }

  // ---- 2b) sidebar auto-follow: chat-side apply/backtrack (current-card updatedAt change)
  // adopts the new board; own sidebar edits (POST /sidebar only) are NOT clobbered;
  // derived 双值 white boxes / 双色 nets recompute from the adopted candidates ----
  {
    const errs = []
    const baseCard = {
      id: 'Mefr', variant: 'classic', title: 'Mefr · 侧栏自动跟随', givens: { r9c9: 9 }, values: {},
      candidates: { r1c1: [1, 2], r1c2: [1, 2], r3c3: [5, 6], r3c4: [5, 6] },
      candColors: { r1c1: { '1': 'white', '2': 'white' }, r1c2: { '1': 'white', '2': 'white' }, r3c3: { '5': 'white', '6': 'white' }, r3c4: { '5': 'white', '6': 'white' } },
      twoNets: { 'navy-yellow': 'r1c1:1' },
    }
    // server-side update: r1c2:2 and r3c4:6 removed (like a 三数对 elimination)
    const newCard = {
      id: 'Mefr', variant: 'classic', title: 'Mefr · 侧栏自动跟随', givens: { r9c9: 9 }, values: {},
      candidates: { r1c1: [1, 2], r1c2: [1], r3c3: [5, 6], r3c4: [5] },
      candColors: { r1c1: { '1': 'white', '2': 'white' }, r1c2: { '1': 'white' }, r3c3: { '5': 'white', '6': 'white' }, r3c4: { '5': 'white' } },
      twoNets: { 'navy-yellow': 'r1c1:1' },
    }
    const probe = async () => evalAsync(cdp, `(() => {
      const root = document.querySelector('[data-sb-sidebar="ready"]');
      const fig = root ? root.querySelector('[data-sb-card]') : null;
      const svg = fig ? fig.querySelector('svg[data-sb-svg]') : null;
      if (!root || !fig || !svg) return { error: 'missing sidebar' };
      const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null };
      return {
        values: svg.querySelectorAll('text[data-sb-value]').length, r1c1: val('r1c1'), r1c2: val('r1c2'), r9c9: val('r9c9'),
        candidates: svg.querySelectorAll('text[data-sb-candidate]').length,
        twoNet: svg.querySelectorAll('text[data-sb-two-net]').length,
        bilocal: svg.querySelectorAll('text[data-sb-bilocal]').length,
        red: svg.querySelectorAll('[data-sb-contradiction]').length,
        overflow: Math.max(0, root.scrollWidth - root.clientWidth), bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        gets: window.__sidebarState.gets,
        posts: window.__sidebarState.posts.map((p) => p && p.state ? JSON.parse(JSON.stringify({ values: p.state.values, candidates: p.state.candidates, candColors: p.state.candColors, twoNets: p.state.twoNets })) : null),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(baseCard) + ', ' + JSON.stringify({ width: 760, height: 760, updatedAt: '2026-12-22T10:00:00.000Z' }) + ')')
    await sleep2(480)
    const init = await probe()
    classicAssert(errs, rendered && rendered.ok && init.values === 1 && init.r9c9 === '9' && init.r1c1 === null && init.candidates === 8 && init.twoNet === 4 && init.bilocal === 4 && init.red === 0 && init.overflow === 0, 'sidebar auto-follow initial: 1 given, 8 candidates, 4 two-net glyphs (r1c1/r1c2), 4 white 双值 glyphs (r3c3/r3c4); got ' + JSON.stringify({ v: init.values, c: init.candidates, net: init.twoNet, bi: init.bilocal, ov: init.overflow }))
    // own edit (fill r1c1=2 → r1c2 loses 2): poll sees SAME updatedAt → must NOT reload / clobber
    await clickCell('r1c1', '[data-sb-sidebar="ready"]')
    await pressKey('q'); await pressKey('2'); await sleep2(1600)
    const own = await probe()
    const ownPost = own.posts[own.posts.length - 1]
    classicAssert(errs, own.r1c1 === '2' && own.values === 2 && own.candidates === 5 && own.red === 0 && own.gets >= init.gets + 1 && ownPost && ownPost.values.r1c1 === 2, 'own sidebar edit survives polling (same current-card.updatedAt): r1c1=2, 5 candidate glyphs, gets grew (poll ran), live post r1c1=2; got ' + JSON.stringify({ r1c1: own.r1c1, v: own.values, c: own.candidates, gets: own.gets, post: ownPost && ownPost.values }))
    // server-side update (apply/backtrack writes current-card + new updatedAt): sidebar adopts it ~1.2s
    await evalAsync(cdp, '(() => { window.__sidebarState.currentCard = ' + JSON.stringify(newCard) + '; window.__sidebarState.updatedAt = "2026-12-22T10:00:05.000Z"; return true })()')
    await sleep2(2200)
    const adopted = await probe()
    const lastPost = adopted.posts[adopted.posts.length - 1]
    classicAssert(errs, adopted.r1c1 === null && adopted.r9c9 === '9' && adopted.values === 1 && adopted.candidates === 6 && adopted.twoNet === 3 && adopted.bilocal === 2 && adopted.red === 0 && adopted.gets >= own.gets + 1, 'auto-follow adopts new current-card: old own fill r1c1 dropped (server authoritative), 6 candidates, 双色 net 4→3 glyphs (r1c2:2 removed), 双值 whites 4→2 (stale r3c3:6 white removed; r1c1/r1c2 in net), gets grew; got ' + JSON.stringify({ r1c1: adopted.r1c1, v: adopted.values, c: adopted.candidates, net: adopted.twoNet, bi: adopted.bilocal, gets: adopted.gets }))
    classicAssert(errs, lastPost && lastPost.candidates.r1c2 && lastPost.candidates.r1c2.join(',') === '1' && lastPost.candidates.r3c4 && lastPost.candidates.r3c4.join(',') === '5' && lastPost.candColors.r3c3 && lastPost.candColors.r3c3['5'] === 'white' && !lastPost.candColors.r3c3['6'] && lastPost.candColors.r1c1 && lastPost.candColors.r1c1['1'] === 'white' && !lastPost.candColors.r1c1['2'], 'adopted sidebar live-syncs the new board: r1c2=[1], r3c4=[5]; stale whites (r3c3:6, r1c1:2) pruned; r3c3:5/r1c1:1 stay white; got ' + JSON.stringify({ r1c2: lastPost && lastPost.candidates && lastPost.candidates.r1c2, r3c4: lastPost && lastPost.candidates && lastPost.candidates.r3c4, r3c3: lastPost && lastPost.candColors && lastPost.candColors.r3c3, r1c1: lastPost && lastPost.candColors && lastPost.candColors.r1c1 }))
    classicAssert(errs, adopted.overflow === 0 && adopted.bodyOverflow === 0, 'auto-follow no overflow')
    add('classic sidebar 自动跟随 current-card: apply/backtrack 后右侧栏打开着也能在 ~1.2s 内采用新盘（不再被旧心跳写回）；自己的侧栏编辑（只 POST /sidebar、不改 current-card.updatedAt）不会被轮询覆盖；采用新盘后双色网/双值白框按新候选重算（4→3 网节点、4→2 白框，stale 白框自动剔除）并同步 live', errs.length === 0, 'T0: 8 candidates, net 4, bilocal 4; own fill r1c1=2 survives 1600ms poll (gets grows); T1 server card (r1c2:2/r3c4:6 removed) adopted within 2200ms: r1c1 null, 6 candidates, net 3, bilocal 2; last live post r1c2=[1], r3c4=[5], stale whites pruned; no overflow', errs)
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
    classicAssert(errs, sbState && sbState.givens.length === 23 && sbState.boxes.length === 4 && sbState.tabs.length === 8, 'compact sidebar givens/boxes/tabs (incl ALS)')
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
    await pressKey('r')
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
    classicAssert(errs, JSON.stringify(pinTabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'als']), 'pinned classic toolbar shows 8 tabs (ALS always available), got ' + JSON.stringify(pinTabs))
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

      // ALS tool tab in the sidebar: 8 tabs incl ALS, 9 options (incl 清除) in a fixed 5×2 grid, board size stable while switching tools,
      // 隐藏 → clean board + compact readonly legend line inside the pane, 显示 → restore; no overflow.
      const sideProbe = async () => evalAsync(cdp, `(() => {
        const shell = document.getElementById('sidebar-shell');
        if (!shell) return { error: 'no shell' };
        const fig = shell.querySelector('figure');
        if (!fig) return { error: 'no figure' };
        const tb = fig.querySelector('[data-sb-toolbar]');
        const legend = fig.querySelector('[data-sb-als-legend]');
        const board = fig.querySelector('[data-sb-svg]');
        const sr = shell.getBoundingClientRect();
        const lr = legend ? legend.getBoundingClientRect() : null;
        const br = board ? board.getBoundingClientRect() : null;
        const optRow = tb ? tb.querySelector('[data-sb-options]') : null;
        const tabEls = tb ? Array.from(tb.querySelectorAll('[data-sb-tool]')) : [];
        const activeEl = tabEls.find((el) => el.getAttribute('aria-pressed') === 'true') || null;
        const hide = tb ? tb.querySelector('[data-sb-option="als:hide"]') : null;
        return {
          tabs: tabEls.length,
          hasAlsTab: tabEls.some((el) => el.getAttribute('data-sb-tool') === 'als'),
          activeTab: activeEl ? activeEl.getAttribute('data-sb-tool') : null,
          optionCount: tb ? tb.querySelectorAll('[data-sb-option]').length : 0,
          optionCols: optRow ? optRow.getAttribute('data-sb-options-cols') : null,
          optionsOverflow: optRow ? Math.max(0, optRow.scrollWidth - optRow.clientWidth) : 0,
          groups: fig.querySelectorAll('[data-sb-als-group]').length,
          rc: fig.querySelectorAll('[data-sb-als-rc]').length,
          z: fig.querySelectorAll('[data-sb-als-z]').length,
          ghosts: fig.querySelectorAll('[data-sb-als-target-ghost]').length,
          legend: Boolean(legend),
          legendHidden: legend ? legend.getAttribute('data-sb-als-hidden') : null,
          legendButtons: legend ? legend.querySelectorAll('button').length : 0,
          legendInside: lr ? lr.bottom <= sr.bottom + 1 && lr.top >= sr.top : false,
          legendW: lr ? Math.round(lr.width) : 0,
          shellW: Math.round(sr.width),
          boardH: br ? Math.round(br.height) : 0,
          boardW: br ? Math.round(br.width) : 0,
          hideLabel: hide ? hide.textContent.trim() : null,
          hidePressed: hide ? hide.getAttribute('aria-pressed') : null,
          figOverflow: Math.max(0, fig.scrollWidth - fig.clientWidth),
        };
      })()`)
      const clickSide = async (sel) => {
        const ok = await evalAsync(cdp, `(() => { const el = document.querySelector('#sidebar-shell ' + ${JSON.stringify(sel)}); if (!el || el.disabled) return false; if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true })()`)
        await sleep2(180)
        return ok
      }
      const clickedTab = await clickSide('[data-sb-tool="als"]')
      const alsSide = await sideProbe()
      classicAssert(errs, clickedTab && alsSide && alsSide.tabs === 8 && alsSide.hasAlsTab && alsSide.activeTab === 'als' && alsSide.optionCount === 9 && alsSide.optionCols === '5' && alsSide.optionsOverflow === 0 && alsSide.figOverflow === 0, 'sidebar @' + width + ' ALS tab: 8 tabs, 9 options in 5-col grid, no overflow, got ' + JSON.stringify(alsSide))
      classicAssert(errs, alsSide && Math.abs(alsSide.boardW - probe.boardW) <= 1 && Math.abs(alsSide.boardH - probe.boardH) <= 1 && alsSide.groups === 16 && alsSide.rc === 4 && alsSide.z === 10 && alsSide.ghosts === 2 && alsSide.hideLabel === '隐藏' && alsSide.hidePressed === 'false', 'sidebar @' + width + ': switching to ALS keeps board size (fixed toolbar rows) + full marks, got ' + JSON.stringify(alsSide && { board: [probe.boardW, probe.boardH, alsSide.boardW, alsSide.boardH], hide: [alsSide.hideLabel, alsSide.hidePressed] }))
      const clickedHide = await clickSide('[data-sb-option="als:hide"]')
      const hiddenSide = await sideProbe()
      classicAssert(errs, clickedHide && hiddenSide && hiddenSide.groups === 0 && hiddenSide.rc === 0 && hiddenSide.z === 0 && hiddenSide.ghosts === 0 && hiddenSide.legendHidden === 'true' && hiddenSide.legendButtons === 0 && hiddenSide.legendInside && hiddenSide.legendW <= hiddenSide.shellW && hiddenSide.figOverflow === 0 && hiddenSide.activeTab === 'als' && hiddenSide.hideLabel === '显示' && hiddenSide.hidePressed === 'true' && hiddenSide.boardH > 180 && hiddenSide.boardH >= probe.boardH - 1, 'sidebar @' + width + ' ALS 隐藏: clean board, compact readonly legend line inside the pane, 显示 pressed, board stays usable/grows, no overflow, got ' + JSON.stringify(hiddenSide && { g: hiddenSide.groups, leg: [hiddenSide.legendHidden, hiddenSide.legendInside, hiddenSide.legendW, hiddenSide.shellW], hide: [hiddenSide.hideLabel, hiddenSide.hidePressed], board: [probe.boardH, hiddenSide.boardH] }))
      const clickedShow = await clickSide('[data-sb-option="als:hide"]')
      const restoredSide = await sideProbe()
      classicAssert(errs, clickedShow && restoredSide && restoredSide.groups === 16 && restoredSide.rc === 4 && restoredSide.z === 10 && restoredSide.ghosts === 2 && restoredSide.legendHidden === null && restoredSide.legendInside && restoredSide.figOverflow === 0 && restoredSide.activeTab === 'als' && restoredSide.hideLabel === '隐藏' && restoredSide.hidePressed === 'false' && Math.abs(restoredSide.boardW - probe.boardW) <= 1 && Math.abs(restoredSide.boardH - probe.boardH) <= 1, 'sidebar @' + width + ' ALS 显示: marks + full legend restored, board size returns, 隐藏 label back, no overflow, got ' + JSON.stringify(restoredSide && { g: restoredSide.groups, rc: restoredSide.rc, z: restoredSide.z, gh: restoredSide.ghosts, hide: [restoredSide.hideLabel, restoredSide.hidePressed], board: [probe.boardW, probe.boardH, restoredSide.boardW, restoredSide.boardH] }))
    }
    add('classic ALS XY-Wing notation in sidebar: A/B/C + RC + Z + ghost target + readonly legend fit 760/420; ALS tab (8 tabs, 9 options incl 清除 in 5×2, fixed board size) + 隐藏/显示 without overflow', errs.length === 0, '760 & 420: 16 groups, 4 RC, 10 Z, 2 ghosts; legend inside pane; board ≥ 180px; ALS tab 8 tabs / 9 options 5-col; 隐藏→compact line inside, 显示→restore; no overflow', errs)
  }

  // ---- ALS tool tab: parallel to 填数/双色 (only on boards with ALS notation); 隐藏/显示 + A/B/C/X/Y/Z/目标 ----
  {
    const errs = []
    // Add one unrelated candidate colour (r1c2:4 green) + one weak link so 清除 can
    // prove it removes ONLY the ALS layer. Neither annotation changes stateId/tag.
    const alsData = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8'))
    alsData.candColors = Object.assign({}, alsData.candColors || {}, { r1c2: Object.assign({}, (alsData.candColors || {}).r1c2 || {}, { '4': 'green' }) })
    alsData.links = (Array.isArray(alsData.links) ? alsData.links : []).concat([{ from: { cell: 'r5c3', digit: 3 }, to: { cell: 'r9c3', digit: 3 }, kind: 'weak' }])
    const alsText = JSON.stringify(alsData)
    const probe = async () => evalAsync(cdp, `(() => {
      const figure = document.querySelector('.chat figure');
      if (!figure) return { error: 'no figure' };
      const svg = figure.querySelector('[data-sb-svg]');
      const tb = figure.querySelector('[data-sb-toolbar]');
      const all = (sel) => Array.from(figure.querySelectorAll(sel));
      const attr = (el, a) => el.getAttribute(a);
      const legend = figure.querySelector('[data-sb-als-legend]');
      const legendChips = {};
      for (const layer of ['A', 'B', 'C', 'X', 'Y', 'Z', 'target']) {
        const el = figure.querySelector('[data-sb-als-legend-layer="' + layer + '"]');
        legendChips[layer] = el ? attr(el, 'data-sb-als-legend-on') : null;
      }
      const optionState = {};
      for (const key of ['als:hide', 'als:A', 'als:B', 'als:C', 'als:X', 'als:Y', 'als:Z', 'als:target', 'als:clear']) {
        const el = tb ? tb.querySelector('[data-sb-option="' + key + '"]') : null;
        optionState[key] = el ? { label: el.textContent.trim(), pressed: attr(el, 'aria-pressed') } : null;
      }
      const tabEls = tb ? Array.from(tb.querySelectorAll('[data-sb-tool]')) : [];
      const activeEl = tabEls.find((el) => attr(el, 'aria-pressed') === 'true') || null;
      const legendRect = legend ? legend.getBoundingClientRect() : null;
      const svgRect = svg ? svg.getBoundingClientRect() : null;
      const optRow = tb ? tb.querySelector('[data-sb-options]') : null;
      return {
        group: all('[data-sb-als-group]').length,
        labels: all('[data-sb-als-group-label]').length,
        groupIds: all('[data-sb-als-group]').map((el) => attr(el, 'data-sb-als-group')).sort().join(''),
        rc: all('[data-sb-als-rc]').map((el) => attr(el, 'data-sb-als-rc-candidate')).sort().join(','),
        rcBadges: all('[data-sb-als-rc-tag]').length,
        z: all('[data-sb-als-z]').map((el) => attr(el, 'data-sb-als-z-candidate')).sort().join(','),
        target: all('[data-sb-als-target]').length,
        targetDigits: all('[data-sb-als-target-digit]').length,
        ghosts: all('[data-sb-als-target-ghost]').length,
        strikes: all('[data-sb-als-target-strike]').length,
        legend: Boolean(legend),
        legendHidden: legend ? attr(legend, 'data-sb-als-hidden') : null,
        legendButtons: legend ? legend.querySelectorAll('button').length : 0,
        legendChips,
        legendGroups: legend ? legend.querySelectorAll('[data-sb-als-legend-group]').length : 0,
        legendRc: legend ? legend.querySelectorAll('[data-sb-als-legend-rc]').length : 0,
        legendWhy: legend ? legend.querySelectorAll('[data-sb-als-legend-why]').length : 0,
        legendH: legendRect ? Math.round(legendRect.height) : 0,
        legendOverflow: legend ? Math.max(0, legend.scrollWidth - legend.clientWidth) : 0,
        legendText: legend ? legend.textContent : '',
        tabs: tabEls.map((el) => attr(el, 'data-sb-tool')),
        tabLabels: tabEls.map((el) => Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()),
        toolKeys: tabEls.map((el) => { const k = el.querySelector('[data-sb-tool-key]'); return k ? attr(k, 'data-sb-tool-key') : null }),
        tabsCount: tabEls.length,
        activeTab: activeEl ? attr(activeEl, 'data-sb-tool') : null,
        options: tb ? Array.from(tb.querySelectorAll('[data-sb-option]')).map((el) => attr(el, 'data-sb-option')) : [],
        optionState,
        note: tb && tb.querySelector('[data-sb-toolbar-note]') ? tb.querySelector('[data-sb-toolbar-note]').textContent : '',
        selected: tb && tb.querySelector('[data-sb-selected]') ? tb.querySelector('[data-sb-selected]').textContent : null,
        toolbar: Boolean(tb),
        optionsH: optRow ? Math.round(optRow.getBoundingClientRect().height) : 0,
        optionsOverflow: optRow ? Math.max(0, optRow.scrollWidth - optRow.clientWidth) : 0,
        svgW: svgRect ? Math.round(svgRect.width) : 0,
        svgH: svgRect ? Math.round(svgRect.height) : 0,
        tag: figure.querySelector('[data-sb-tag-value]') ? figure.querySelector('[data-sb-tag-value]').textContent : null,
        edited: Boolean(figure.querySelector('[data-sb-edited]')),
        candidates: all('text[data-sb-candidate]').length,
        values: all('[data-sb-value]').length,
        givens: all('[data-sb-given]').length,
        r4c3: all('text[data-sb-candidate]').filter((el) => attr(el, 'data-sb-candidate').startsWith('r4c3:')).map((el) => attr(el, 'data-sb-candidate')).sort().join(','),
        candBoxes: all('[data-sb-cand-box]').length,
        links: all('[data-sb-link]').length,
        feedback: figure.querySelector('[data-sb-tag-feedback]') ? figure.querySelector('[data-sb-tag-feedback]').textContent : '',
        figureOverflow: Math.max(0, figure.scrollWidth - figure.clientWidth),
        bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        error: null,
      };
    })()`)
    const alsOptionKeys = ['als:hide', 'als:A', 'als:B', 'als:C', 'als:X', 'als:Y', 'als:Z', 'als:target', 'als:clear']
    const alsOptionLabels = ['隐藏', 'A', 'B', 'C', 'X', 'Y', 'Z', '目标', '清除']
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(alsText) + ', 760)')
    await sleep2(240)
    const initial = await probe()
    classicAssert(errs, rendered && rendered.ok && initial && !initial.error, 'ALS card renders for ALS tool test: ' + JSON.stringify(rendered))
    classicAssert(errs, initial && initial.group === 16 && initial.labels === 16 && initial.rcBadges === 4 && initial.target === 1 && initial.targetDigits === 2 && initial.ghosts === 2 && initial.strikes === 2 && initial.candidates === 144 && initial.tag === '@Mefr#dca55633' && initial.edited === false, 'initial ALS marks/tag baseline, got ' + JSON.stringify(initial && { g: initial.group, rc: initial.rcBadges, z: initial.z, tg: initial.target, gh: initial.ghosts, c: initial.candidates, tag: initial.tag }))
    classicAssert(errs, initial && initial.legend && initial.legendHidden === null && initial.legendButtons === 0 && initial.legendGroups === 3 && initial.legendRc === 2 && initial.legendWhy === 1 && Object.values(initial.legendChips).every((v) => v === 'true'), 'legend is read-only (no buttons) and all legend chips on at rest, got ' + JSON.stringify(initial && { hidden: initial.legendHidden, btns: initial.legendButtons, chips: initial.legendChips }))

    // open the editor toolbar by selecting a cell (r4c8) — no board edit.
    await clickCell('r4c8')
    const open = await probe()
    classicAssert(errs, open && open.toolbar && open.selected && /r4c8/.test(open.selected) && open.tabsCount === 8 && open.activeTab === 'highlight', 'toolbar opens on selecting r4c8: 8 tabs incl. ALS, default highlight, got ' + JSON.stringify(open && { tb: open.toolbar, sel: open.selected, tabs: open.tabs, active: open.activeTab }))
    classicAssert(errs, open && JSON.stringify(open.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'als']) && JSON.stringify(open.tabLabels) === JSON.stringify(['填数', '候选', '着色', '高亮', '链', '候选色', '双色', 'ALS']) && JSON.stringify(open.toolKeys) === JSON.stringify(['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F']), 'ALS tab is parallel to 填数/…/双色 and named exactly ALS; key badges top-right Q/W/E/H/L/K/T/A, got ' + JSON.stringify(open && { tabs: open.tabs, labels: open.tabLabels, keys: open.toolKeys }))
    classicAssert(errs, open && open.svgW === initial.svgW && open.svgH === initial.svgH && open.tag === '@Mefr#dca55633' && open.edited === false && open.figureOverflow === 0, 'opening toolbar / selecting a cell does not change board size, tag or edit state')

    // click ALS tab → 8 options: 隐藏 + A B C + X Y Z + 目标.
    classicAssert(errs, await clickSel('[data-sb-tool="als"]', 'figure'), 'clicking the ALS tab finds it')
    const als = await probe()
    classicAssert(errs, als && als.activeTab === 'als' && JSON.stringify(als.options) === JSON.stringify(alsOptionKeys), 'ALS tool shows exactly 隐藏 + A B C + X Y Z + 目标 + 清除 (9 options), got ' + JSON.stringify(als && als.options))
    classicAssert(errs, als && JSON.stringify(alsOptionKeys.map((k) => als.optionState[k] && als.optionState[k].label)) === JSON.stringify(alsOptionLabels), 'ALS option labels: 隐藏/A/B/C/X/Y/Z/目标/清除, got ' + JSON.stringify(als && alsOptionKeys.map((k) => als.optionState[k] && als.optionState[k].label)))
    classicAssert(errs, als && als.optionState['als:hide'].pressed === 'false' && ['A', 'B', 'C', 'X', 'Y', 'Z', 'target'].every((k) => als.optionState['als:' + k].pressed === 'true'), 'default: 隐藏 unpressed; A/B/C/X/Y/Z/目标 pressed, got ' + JSON.stringify(als && als.optionState))
    classicAssert(errs, als && /点 A\/B\/C/.test(als.note) && /只影响显示/.test(als.note), 'ALS tool note explains A/B/C toggles + view-only, got ' + JSON.stringify(als && als.note))
    classicAssert(errs, als && als.svgW === initial.svgW && als.svgH === initial.svgH && als.tag === '@Mefr#dca55633' && als.edited === false && als.optionsOverflow === 0 && als.figureOverflow === 0 && als.optionsH > 0, 'switching candidate → ALS keeps board size; 8 options fit; tag/edited unchanged, got ' + JSON.stringify(als && { svg: [initial.svgW, als.svgW, initial.svgH, als.svgH], ov: [als.optionsOverflow, als.figureOverflow], h: als.optionsH }))

    // keyboard: W → candidate, F → ALS.
    await pressKey('w')
    const kbW = await probe()
    await pressKey('f')
    const kbA = await probe()
    classicAssert(errs, kbW && kbW.activeTab === 'candidate' && kbW.options.length === 12, 'W switches back to candidate, got ' + JSON.stringify(kbW && { active: kbW.activeTab, n: kbW.options && kbW.options.length }))
    classicAssert(errs, kbA && kbA.activeTab === 'als' && JSON.stringify(kbA.options) === JSON.stringify(alsOptionKeys), 'F shortcut switches to the ALS tool, got ' + JSON.stringify(kbA && { active: kbA.activeTab, opts: kbA.options }))

    // 1) 隐藏: all marks off, legend collapses to compact read-only line, option becomes 显示 pressed true.
    classicAssert(errs, await clickSel('[data-sb-option="als:hide"]', 'figure'), 'clicking 隐藏 finds it')
    const hidden = await probe()
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-hidden-760.png')))
    classicAssert(errs, hidden && hidden.group === 0 && hidden.labels === 0 && hidden.rc === '' && hidden.rcBadges === 0 && hidden.z === '' && hidden.target === 0 && hidden.targetDigits === 0 && hidden.ghosts === 0 && hidden.strikes === 0, '隐藏 removes every ALS mark node, got ' + JSON.stringify(hidden && { g: hidden.group, rc: hidden.rc, z: hidden.z, tg: hidden.target, gh: hidden.ghosts, st: hidden.strikes }))
    classicAssert(errs, hidden && hidden.optionState['als:hide'].label === '显示' && hidden.optionState['als:hide'].pressed === 'true' && ['A', 'B', 'C', 'X', 'Y', 'Z', 'target'].every((k) => hidden.optionState['als:' + k].pressed === 'false'), '隐藏 → button becomes 显示 pressed; A/B/C/X/Y/Z/目标 unpressed, got ' + JSON.stringify(hidden && hidden.optionState))
    classicAssert(errs, hidden && hidden.legend && hidden.legendHidden === 'true' && hidden.legendButtons === 0 && hidden.legendGroups === 0 && hidden.legendRc === 0 && hidden.legendWhy === 0 && hidden.legendH < initial.legendH && /「ALS」页签/.test(hidden.legendText || '') && /显示/.test(hidden.legendText || ''), '隐藏 collapses the legend to a compact read-only line pointing at the ALS tab, got ' + JSON.stringify(hidden && { hidden: hidden.legendHidden, btns: hidden.legendButtons, groups: hidden.legendGroups, h: [initial.legendH, hidden.legendH], txt: hidden.legendText }))
    classicAssert(errs, hidden && /标记已隐藏/.test(hidden.note) && /「显示」恢复/.test(hidden.note), 'hidden note says 标记已隐藏 + 显示恢复, got ' + JSON.stringify(hidden && hidden.note))
    classicAssert(errs, hidden && hidden.tag === '@Mefr#dca55633' && hidden.edited === false && hidden.candidates === 144 && hidden.values === 30 && hidden.givens === 23 && hidden.r4c3 === 'r4c3:5,r4c3:9' && hidden.svgW === initial.svgW && hidden.svgH === initial.svgH && hidden.optionsOverflow === 0 && hidden.figureOverflow === 0, '隐藏 is view-only: tag/edited/candidates/board size unchanged, no overflow, got ' + JSON.stringify(hidden && { tag: hidden.tag, edited: hidden.edited, c: hidden.candidates, svg: [initial.svgW, hidden.svgW], ov: [hidden.optionsOverflow, hidden.figureOverflow] }))

    // 2) 显示: all marks/chips/legend return.
    classicAssert(errs, await clickSel('[data-sb-option="als:hide"]', 'figure'), 'clicking 显示 finds it')
    const restored = await probe()
    classicAssert(errs, restored && restored.group === 16 && restored.labels === 16 && restored.rc === initial.rc && restored.z === initial.z && restored.target === 1 && restored.targetDigits === 2 && restored.ghosts === 2 && restored.strikes === 2 && restored.optionState['als:hide'].label === '隐藏' && restored.optionState['als:hide'].pressed === 'false' && ['A', 'B', 'C', 'X', 'Y', 'Z', 'target'].every((k) => restored.optionState['als:' + k].pressed === 'true'), '显示 restores all 16 groups / 4 RC / 10 Z / target+ghosts; button back to 隐藏; all layer options pressed, got ' + JSON.stringify(restored && { g: restored.group, rc: restored.rc, z: restored.z, gh: restored.ghosts, opt: restored.optionState['als:hide'] }))
    classicAssert(errs, restored && restored.legendHidden === null && restored.legendGroups === 3 && restored.legendRc === 2 && restored.legendWhy === 1 && restored.legendButtons === 0 && Object.values(restored.legendChips).every((v) => v === 'true') && restored.tag === '@Mefr#dca55633' && restored.edited === false, '显示 restores the full readonly legend + all chips; tag/edited unchanged')

    // 3) A off → 12 cells (B+C), A-side X/Z hidden, A's legend chip dimmed, X/Y/Z chips still on.
    classicAssert(errs, await clickSel('[data-sb-option="als:A"]', 'figure'), 'click A option')
    const aOff = await probe()
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-hide-groups-760.png')))
    classicAssert(errs, aOff && aOff.group === 12 && aOff.labels === 12 && aOff.groupIds === 'BBBBBBCCCCCC', 'A off: 12 cells remain = B6+C6, got ' + JSON.stringify(aOff && { g: aOff.group, ids: aOff.groupIds }))
    classicAssert(errs, aOff && aOff.rc === 'r1c3:9,r2c2:9,r2c4:5' && aOff.rcBadges === 3 && aOff.z.split(',').filter(Boolean).length === 6 && !aOff.z.includes('r4c1:7') && aOff.z.includes('r3c3:7'), 'A off: A-side X (r4c4:5) + A Z rings (4) hidden; B/C marks + B Z rings (6) remain, got ' + JSON.stringify(aOff && { rc: aOff.rc, z: aOff.z }))
    classicAssert(errs, aOff && aOff.target === 1 && aOff.targetDigits === 2 && aOff.ghosts === 2 && aOff.strikes === 2, 'A off: target frame + ghosts still shown')
    classicAssert(errs, aOff && aOff.optionState['als:A'].pressed === 'false' && ['B', 'C', 'X', 'Y', 'Z', 'target'].every((k) => aOff.optionState['als:' + k].pressed === 'true') && aOff.optionState['als:hide'].pressed === 'false' && /已隐藏 A 组/.test(aOff.note), 'A off: only A option unpressed, 隐藏 still 隐藏; note says 已隐藏 A 组, got ' + JSON.stringify(aOff && { opts: aOff.optionState, note: aOff.note }))
    classicAssert(errs, aOff && aOff.legendHidden === null && aOff.legendButtons === 0 && aOff.legendChips.A === 'false' && aOff.legendChips.B === 'true' && aOff.legendChips.C === 'true' && aOff.legendChips.X === 'true' && aOff.legendChips.Y === 'true' && aOff.legendChips.Z === 'true' && aOff.legendChips.target === 'true', 'A off: readonly legend stays, only A chip dims (X still visible at C, Z still in B), got ' + JSON.stringify(aOff && aOff.legendChips))
    classicAssert(errs, aOff && aOff.tag === '@Mefr#dca55633' && aOff.edited === false && aOff.candidates === 144 && aOff.optionsOverflow === 0 && aOff.figureOverflow === 0, 'A off is view-only, no overflow')

    // X off while A is off: only Y marks remain (r1c3:9 B, r2c2:9 C); X chip dims.
    classicAssert(errs, await clickSel('[data-sb-option="als:X"]', 'figure'), 'click X option while A off')
    const aX = await probe()
    classicAssert(errs, aX && aX.rc === 'r1c3:9,r2c2:9' && aX.rcBadges === 2 && aX.group === 12 && aX.z.split(',').filter(Boolean).length === 6 && aX.optionState['als:X'].pressed === 'false' && aX.optionState['als:A'].pressed === 'false' && aX.legendChips.X === 'false' && aX.legendChips.Y === 'true' && aX.legendChips.Z === 'true' && aX.edited === false, 'A off + X off: only Y occurrences remain, X legend chip dims; Z stays in B, got ' + JSON.stringify(aX && { rc: aX.rc, z: aX.z, chips: aX.legendChips }))
    classicAssert(errs, await clickSel('[data-sb-option="als:X"]', 'figure'), 'click X again')
    const aXOn = await probe()
    classicAssert(errs, aXOn && aXOn.rc === aOff.rc && aXOn.rcBadges === 3 && aXOn.optionState['als:X'].pressed === 'true' && aXOn.legendChips.X === 'true' && aXOn.edited === false, 'X back on: 3 RC marks return')
    // target off while A off: target frame/ghosts/strikes hidden; B/C + marks stay; legend target chip dims.
    classicAssert(errs, await clickSel('[data-sb-option="als:target"]', 'figure'), 'click 目标 option while A off')
    const aT = await probe()
    classicAssert(errs, aT && aT.target === 0 && aT.targetDigits === 0 && aT.ghosts === 0 && aT.strikes === 0 && aT.group === 12 && aT.rc === aOff.rc && aT.z.split(',').filter(Boolean).length === 6 && aT.optionState['als:target'].pressed === 'false' && aT.legendChips.target === 'false' && aT.legendChips.A === 'false' && aT.tag === '@Mefr#dca55633' && aT.edited === false, 'A off + 目标 off: target/ghosts hidden; B/C marks stay; target legend chip dims, got ' + JSON.stringify(aT && { tg: aT.target, gh: aT.ghosts, chips: aT.legendChips }))
    classicAssert(errs, await clickSel('[data-sb-option="als:target"]', 'figure'), 'click 目标 again')
    const aTOn = await probe()
    classicAssert(errs, aTOn && aTOn.target === 1 && aTOn.targetDigits === 2 && aTOn.ghosts === 2 && aTOn.strikes === 2 && aTOn.optionState['als:target'].pressed === 'true' && aTOn.legendChips.target === 'true', '目标 back on: frame + 2 ghosts + 2 strikes restored')
    // A back on → full.
    classicAssert(errs, await clickSel('[data-sb-option="als:A"]', 'figure'), 'click A again')
    const fullAgain = await probe()
    classicAssert(errs, fullAgain && fullAgain.group === 16 && fullAgain.rc === initial.rc && fullAgain.z === initial.z && fullAgain.target === 1 && fullAgain.ghosts === 2 && fullAgain.optionState['als:A'].pressed === 'true' && Object.values(fullAgain.legendChips).every((v) => v === 'true') && fullAgain.edited === false, 'A back on: full notation restored')

    // 4) B off → 10 cells (A+C), 3 RC (B-side Y hidden), 4 Z (A's) ; C off → A only; then A off → only target; then target off → all hidden.
    classicAssert(errs, await clickSel('[data-sb-option="als:B"]', 'figure'), 'click B option')
    const bOff = await probe()
    classicAssert(errs, bOff && bOff.group === 10 && bOff.groupIds === 'AAAACCCCCC' && bOff.rc === 'r2c2:9,r2c4:5,r4c4:5' && bOff.rcBadges === 3 && bOff.z === 'r4c1:7,r4c1:8,r4c6:7,r4c8:8' && bOff.target === 1 && bOff.ghosts === 2 && bOff.optionState['als:B'].pressed === 'false' && bOff.legendChips.B === 'false' && bOff.legendChips.A === 'true' && bOff.legendChips.C === 'true' && bOff.legendChips.X === 'true' && bOff.legendChips.Y === 'true' && bOff.legendChips.Z === 'true' && /已隐藏 B 组/.test(bOff.note) && bOff.edited === false, 'B off: 10 cells A+C; B-side Y r1c3:9 hidden; A Z rings remain; legend B dims, got ' + JSON.stringify(bOff && { g: bOff.group, ids: bOff.groupIds, rc: bOff.rc, z: bOff.z, chips: bOff.legendChips }))
    classicAssert(errs, await clickSel('[data-sb-option="als:C"]', 'figure'), 'click C option')
    const bcOff = await probe()
    classicAssert(errs, bcOff && bcOff.group === 4 && bcOff.groupIds === 'AAAA' && bcOff.rc === 'r4c4:5' && bcOff.rcBadges === 1 && bcOff.z === 'r4c1:7,r4c1:8,r4c6:7,r4c8:8' && bcOff.target === 1 && bcOff.ghosts === 2 && bcOff.optionState['als:B'].pressed === 'false' && bcOff.optionState['als:C'].pressed === 'false' && bcOff.optionState['als:A'].pressed === 'true' && bcOff.legendChips.A === 'true' && bcOff.legendChips.B === 'false' && bcOff.legendChips.C === 'false' && bcOff.legendChips.X === 'true' && bcOff.legendChips.Y === 'false' && bcOff.legendChips.Z === 'true' && /已隐藏 B 组、C 组/.test(bcOff.note) && bcOff.edited === false, 'B+C off: only A (4 cells) + X at A + A Z rings + target; Y chip dims (no B/C), X/Z stay, got ' + JSON.stringify(bcOff && { g: bcOff.group, ids: bcOff.groupIds, rc: bcOff.rc, chips: bcOff.legendChips }))
    classicAssert(errs, await clickSel('[data-sb-option="als:A"]', 'figure'), 'click A option (now all groups off)')
    const groupsOff = await probe()
    classicAssert(errs, groupsOff && groupsOff.group === 0 && groupsOff.labels === 0 && groupsOff.rc === '' && groupsOff.rcBadges === 0 && groupsOff.z === '' && groupsOff.target === 1 && groupsOff.targetDigits === 2 && groupsOff.ghosts === 2 && groupsOff.strikes === 2 && groupsOff.optionState['als:hide'].label === '隐藏' && groupsOff.optionState['als:hide'].pressed === 'false' && groupsOff.optionState['als:A'].pressed === 'false' && groupsOff.optionState['als:B'].pressed === 'false' && groupsOff.optionState['als:C'].pressed === 'false' && groupsOff.optionState['als:X'].pressed === 'true' && groupsOff.optionState['als:Y'].pressed === 'true' && groupsOff.optionState['als:Z'].pressed === 'true' && groupsOff.optionState['als:target'].pressed === 'true' && groupsOff.legendHidden === null && groupsOff.legendChips.A === 'false' && groupsOff.legendChips.B === 'false' && groupsOff.legendChips.C === 'false' && groupsOff.legendChips.X === 'false' && groupsOff.legendChips.Y === 'false' && groupsOff.legendChips.Z === 'false' && groupsOff.legendChips.target === 'true' && /已隐藏 A 组、B 组、C 组/.test(groupsOff.note), 'A+B+C off (target on): only target + ghosts remain; X/Y/Z flags stay pressed but their legend chips dim; full legend stays (not all hidden), got ' + JSON.stringify(groupsOff && { g: groupsOff.group, tg: groupsOff.target, gh: groupsOff.ghosts, chips: groupsOff.legendChips, opt: groupsOff.optionState['als:hide'] }))
    classicAssert(errs, await clickSel('[data-sb-option="als:target"]', 'figure'), 'click 目标 option (now all marks off)')
    const allOff = await probe()
    classicAssert(errs, allOff && allOff.group === 0 && allOff.target === 0 && allOff.targetDigits === 0 && allOff.ghosts === 0 && allOff.strikes === 0 && allOff.optionState['als:hide'].label === '显示' && allOff.optionState['als:hide'].pressed === 'true' && ['A', 'B', 'C', 'X', 'Y', 'Z', 'target'].every((k) => allOff.optionState['als:' + k].pressed === 'false') && allOff.legendHidden === 'true' && allOff.legendGroups === 0 && allOff.legendButtons === 0 && allOff.legendH < initial.legendH && /标记已隐藏/.test(allOff.note) && allOff.tag === '@Mefr#dca55633' && allOff.edited === false, 'all layers off via options (A/B/C/target): board clean → legend compact, 隐藏 becomes 显示 pressed; tag/edited unchanged, got ' + JSON.stringify(allOff && { hidden: allOff.legendHidden, opt: allOff.optionState['als:hide'], h: allOff.legendH }))
    classicAssert(errs, await clickSel('[data-sb-option="als:hide"]', 'figure'), 'click 显示 from all-off')
    const allOn = await probe()
    classicAssert(errs, allOn && allOn.group === 16 && allOn.rc === initial.rc && allOn.z === initial.z && allOn.target === 1 && allOn.ghosts === 2 && allOn.optionState['als:hide'].label === '隐藏' && allOn.optionState['als:hide'].pressed === 'false' && ['A', 'B', 'C', 'X', 'Y', 'Z', 'target'].every((k) => allOn.optionState['als:' + k].pressed === 'true') && allOn.legendHidden === null && allOn.legendGroups === 3 && Object.values(allOn.legendChips).every((v) => v === 'true') && allOn.edited === false, '显示 from all-off restores every layer + full legend + all options pressed')

    // 5) X / Y / Z / 目标 independent toggles from full state.
    classicAssert(errs, await clickSel('[data-sb-option="als:X"]', 'figure'), 'click X option from full')
    let xOff = await probe()
    classicAssert(errs, xOff && xOff.group === 16 && xOff.rc === 'r1c3:9,r2c2:9' && xOff.rcBadges === 2 && xOff.z.split(',').filter(Boolean).length === 10 && xOff.target === 1 && xOff.ghosts === 2 && xOff.optionState['als:X'].pressed === 'false' && xOff.optionState['als:Y'].pressed === 'true' && xOff.legendChips.X === 'false' && xOff.legendChips.Y === 'true' && xOff.legendChips.Z === 'true' && xOff.edited === false, 'X off: only the two X gold marks hidden (r4c4:5, r2c4:5); groups/Y/Z/target remain; X legend chip dims, got ' + JSON.stringify(xOff && { rc: xOff.rc, z: xOff.z, chips: xOff.legendChips }))
    classicAssert(errs, await clickSel('[data-sb-option="als:X"]', 'figure'), 'click X again')
    xOff = await probe()
    classicAssert(errs, xOff && xOff.rc === initial.rc && xOff.rcBadges === 4 && xOff.optionState['als:X'].pressed === 'true' && xOff.legendChips.X === 'true', 'X back on: 4 RC marks restored')
    classicAssert(errs, await clickSel('[data-sb-option="als:Y"]', 'figure'), 'click Y option')
    let yOff = await probe()
    classicAssert(errs, yOff && yOff.group === 16 && yOff.rc === 'r2c4:5,r4c4:5' && yOff.rcBadges === 2 && yOff.optionState['als:Y'].pressed === 'false' && yOff.optionState['als:X'].pressed === 'true' && yOff.legendChips.Y === 'false' && yOff.legendChips.X === 'true' && yOff.edited === false, 'Y off: only the two Y gold marks hidden (r1c3:9, r2c2:9); X/groups/Z/target remain, got ' + JSON.stringify(yOff && { rc: yOff.rc, chips: yOff.legendChips }))
    classicAssert(errs, await clickSel('[data-sb-option="als:Y"]', 'figure'), 'click Y again')
    yOff = await probe()
    classicAssert(errs, yOff && yOff.rc === initial.rc && yOff.optionState['als:Y'].pressed === 'true' && yOff.legendChips.Y === 'true', 'Y back on: 4 RC marks restored')
    classicAssert(errs, await clickSel('[data-sb-option="als:Z"]', 'figure'), 'click Z option')
    let zOff = await probe()
    classicAssert(errs, zOff && zOff.group === 16 && zOff.rc === initial.rc && zOff.rcBadges === 4 && zOff.z === '' && zOff.target === 1 && zOff.ghosts === 2 && zOff.optionState['als:Z'].pressed === 'false' && zOff.legendChips.Z === 'false' && zOff.legendChips.X === 'true' && zOff.legendChips.Y === 'true' && zOff.edited === false, 'Z off: 10 red Z rings hidden; groups/RC/target remain; Z legend chip dims, got ' + JSON.stringify(zOff && { z: zOff.z, tg: zOff.target, chips: zOff.legendChips }))
    classicAssert(errs, await clickSel('[data-sb-option="als:Z"]', 'figure'), 'click Z again')
    zOff = await probe()
    classicAssert(errs, zOff && zOff.z === initial.z && zOff.optionState['als:Z'].pressed === 'true' && zOff.legendChips.Z === 'true', 'Z back on: 10 Z rings restored')
    classicAssert(errs, await clickSel('[data-sb-option="als:target"]', 'figure'), 'click 目标 option from full')
    const tOff = await probe()
    classicAssert(errs, tOff && tOff.group === 16 && tOff.rc === initial.rc && tOff.z === initial.z && tOff.target === 0 && tOff.targetDigits === 0 && tOff.ghosts === 0 && tOff.strikes === 0 && tOff.optionState['als:target'].pressed === 'false' && tOff.legendChips.target === 'false' && tOff.legendChips.A === 'true' && tOff.legendChips.Z === 'true' && tOff.legendChips.X === 'true' && tOff.edited === false && tOff.tag === '@Mefr#dca55633', '目标 off: only target frame/ghosts/strikes hidden; groups/RC/Z remain; target legend chip dims, got ' + JSON.stringify(tOff && { tg: tOff.target, gh: tOff.ghosts, z: tOff.z, chips: tOff.legendChips }))
    classicAssert(errs, await clickSel('[data-sb-option="als:target"]', 'figure'), 'click 目标 again')
    const tOn = await probe()
    classicAssert(errs, tOn && tOn.target === 1 && tOn.targetDigits === 2 && tOn.ghosts === 2 && tOn.strikes === 2 && tOn.optionState['als:target'].pressed === 'true' && tOn.legendChips.target === 'true', '目标 back on: frame + 2 ghosts + 2 strikes restored')
    classicAssert(errs, tOn && tOn.tag === '@Mefr#dca55633' && tOn.edited === false && tOn.candidates === 144 && tOn.values === 30 && tOn.givens === 23 && tOn.r4c3 === 'r4c3:5,r4c3:9' && tOn.figureOverflow === 0 && tOn.optionsOverflow === 0 && tOn.bodyOverflow === 0 && tOn.tabsCount === 8, 'after all ALS tool toggles: view-only (tag/edited/candidates unchanged), 8 tabs, no overflow')

    // 6) 清除: removes ONLY the ALS layer; ALS tab disappears; other annotations/values/candidates stay; 重做 restores ALS.
    const preClear = await probe()
    classicAssert(errs, await clickSel('[data-sb-option="als:clear"]', 'figure'), 'click 清除 option in the ALS tool')
    const cleared = await probe()
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-cleared-760.png')))
    classicAssert(errs, cleared && cleared.group === 0 && cleared.labels === 0 && cleared.rc === '' && cleared.rcBadges === 0 && cleared.z === '' && cleared.target === 0 && cleared.targetDigits === 0 && cleared.ghosts === 0 && cleared.strikes === 0 && cleared.legend === false && cleared.legendHidden === null, '清除 removes every ALS mark + legend (0 groups/RC/Z/target/ghosts/strikes, no legend), got ' + JSON.stringify(cleared && { g: cleared.group, rc: cleared.rc, z: cleared.z, tg: cleared.target, gh: cleared.ghosts, st: cleared.strikes, legend: cleared.legend }))
    classicAssert(errs, cleared && cleared.tabsCount === 8 && cleared.tabs.includes('als') && cleared.activeTab === 'als' && JSON.stringify(cleared.options) === JSON.stringify(['als:group:A', 'als:group:B', 'als:group:C', 'als:generate', 'als:clearDraft', 'als:cancelBuild']), 'after 清除 on classic: ALS tab stays (8 tabs), the tool becomes the builder with 6 options (A 组/B 组/C 组/生成/清空/取消), got ' + JSON.stringify(cleared && { tabs: cleared.tabs, active: cleared.activeTab, opts: cleared.options }))
    classicAssert(errs, cleared && cleared.candidates === 144 && cleared.values === 30 && cleared.givens === 23 && cleared.r4c3 === 'r4c3:5,r4c3:9' && cleared.candBoxes === preClear.candBoxes && cleared.candBoxes > 0 && cleared.links === preClear.links && cleared.links > 0 && cleared.tag === '@Mefr#dca55633' && cleared.edited === true && /已清除 ALS 标注/.test(cleared.feedback || ''), '清除 is ALS-only: candidates/values/givens/candidate-colour boxes/links (r1c2:4 green box + weak link kept)/tag unchanged; edited=true (ALS snapshot annotation removed); feedback confirms; 已改 shown, got ' + JSON.stringify(cleared && { c: cleared.candidates, v: cleared.values, boxes: [preClear.candBoxes, cleared.candBoxes], links: [preClear.links, cleared.links], tag: cleared.tag, edited: cleared.edited, fb: cleared.feedback }))
    classicAssert(errs, cleared && cleared.figureOverflow === 0 && cleared.bodyOverflow === 0 && cleared.optionsOverflow === 0 && cleared.svgW === initial.svgW && cleared.svgH === initial.svgH && Boolean(cleared.feedback), '清除 keeps board size, no overflow, feedback present, got ' + JSON.stringify(cleared && { svg: [initial.svgW, cleared.svgW, initial.svgH, cleared.svgH], ov: [cleared.optionsOverflow, cleared.figureOverflow, cleared.bodyOverflow] }))
    // 重做 (two-step) = 题目最初: classic → ONLY the 23 givens (no snapshot
    // values/candidates/candColors/links/ALS); edited=false, tag = bare givens tag.
    classicAssert(errs, await clickSel('[data-sb-reset]', 'figure'), '重做 click (single click, no confirm)')
    await sleep2(420)
    const afterReset0 = await probe()
    if (!afterReset0.toolbar || afterReset0.tabsCount !== 8) await clickCell('r4c8')
    const afterReset = await probe()
    classicAssert(errs, afterReset && afterReset.group === 0 && afterReset.labels === 0 && afterReset.rcBadges === 0 && afterReset.target === 0 && afterReset.targetDigits === 0 && afterReset.ghosts === 0 && afterReset.strikes === 0 && afterReset.legend === false && afterReset.legendHidden === null && afterReset.legendGroups === 0 && afterReset.tabsCount === 8 && afterReset.tabs.includes('als') && afterReset.activeTab === 'als' && afterReset.edited === false && afterReset.tag === '@Mefr#f66219f4' && afterReset.candidates === 0 && afterReset.values === 23 && afterReset.givens === 23 && afterReset.r4c3 === '' && /已重做/.test(afterReset.feedback || '') && /重启/.test(afterReset.feedback || ''), '重做 after 清除 = 题目最初: bare 23 givens, 0 candidates/ALS/candColors/links, edited=false, tag @Mefr#f66219f4, ALS tab stays as builder; got ' + JSON.stringify(afterReset && { g: afterReset.group, rc: afterReset.rcBadges, tg: afterReset.target, gh: afterReset.ghosts, st: afterReset.strikes, tabs: afterReset.tabs, c: afterReset.candidates, v: afterReset.values, edited: afterReset.edited, tag: afterReset.tag, fb: afterReset.feedback, sel: afterReset.selected }))
    add('classic ALS tool tab (760): 「ALS」与填数/双色并行的工具页签（经典盘常驻：有记号=显隐/清除，无记号=构建器）；隐藏/显示、A/B/C、X/Y/Z/目标逐层显隐（含图例同步变暗/收起）；「清除」只删 ALS 标注（不动候选色/链/双色/填数），经典盘清除后变构建器、已改亮；重做 = 题目最初（只剩 23 给定，清空快照候选/候选色/链/ALS）；A 快捷键；显隐只影响显示、不改盘/状态/编辑态', errs.length === 0, '8 tabs incl ALS; 9 options 隐藏+A/B/C+X/Y/Z+目标+清除; 隐藏 → 0 marks + compact line + 显示 pressed; A off → 12 cells/3 RC/6 Z (A chip dim); A+B+C off → only target+ghosts, X/Y/Z chips dim; X/Y/Z/目标 independent; 清除 → 0 marks/legend, classic stays 8 tabs as builder (6 options A 组/B 组/C 组/生成/清空/取消), candidates/values/cand boxes/links/tag unchanged, edited true; 重做 → bare 23 givens, 0 candidates/annotations, edited false, tag @Mefr#f66219f4', errs)
  }

  // ---- ALS builder (classic): only pick A/B/C cell groups → auto-complete digits/X/Y/Z/targets ----
  {
    const errs = []
    const fx = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8'))
    const pre = Object.assign({}, fx, { als: undefined, title: 'Mefr · ALS 构建器', subtitle: '' })
    pre.candidates = Object.assign({}, fx.candidates, { r4c3: [5, 7, 8, 9] })
    const text = JSON.stringify(pre)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure'); if (!fig) return { error: 'no figure' };
      const tb = fig.querySelector('[data-sb-toolbar]'); const svg = fig.querySelector('svg[data-sb-svg]');
      const attr = (el, a) => el ? el.getAttribute(a) : null;
      const all = (sel) => Array.from(fig.querySelectorAll(sel));
      const optList = tb ? Array.from(tb.querySelectorAll('[data-sb-option]')) : [];
      const valueOf = (cell) => { const el = svg ? svg.querySelector('text[data-sb-value="' + cell + '"]') : null; return el ? el.textContent : null };
      const selEl = fig.querySelector('[data-sb-selected]');
      const fbEl = fig.querySelector('[data-sb-tag-feedback]');
      const tagEl = fig.querySelector('[data-sb-tag-value]');
      const bar = fig.querySelector('[data-sb-history]');
      const activeEl = fig.querySelector('[data-sb-tool][aria-pressed="true"]');
      return {
        activeTab: activeEl ? attr(activeEl, 'data-sb-tool') : null,
        tabs: all('[data-sb-tool]').map((el) => attr(el, 'data-sb-tool')),
        options: optList.map((el) => attr(el, 'data-sb-option')),
        labels: optList.map((el) => el.textContent.trim()),
        state: Object.fromEntries(optList.map((el) => [attr(el, 'data-sb-option'), { label: el.textContent.trim(), pressed: attr(el, 'aria-pressed'), disabled: el.disabled }])),
        selectedText: selEl ? selEl.textContent : '',
        draft: all('path[data-sb-als-draft-group]').map((el) => attr(el, 'data-sb-als-draft-group') + ':' + attr(el, 'data-sb-als-draft-cell')),
        draftValid: all('path[data-sb-als-draft-group]').map((el) => attr(el, 'data-sb-als-draft-group') + ':' + attr(el, 'data-sb-als-draft-valid')),
        draftLabels: all('text[data-sb-als-draft-label]').map((el) => attr(el, 'data-sb-als-draft-label') + ':' + el.textContent),
        groups: all('path[data-sb-als-group]').map((el) => attr(el, 'data-sb-als-group') + ':' + attr(el, 'data-sb-als-cell')),
        rcBadges: all('[data-sb-als-rc-tag]').map((el) => attr(el, 'data-sb-als-rc-tag') + ':' + attr(el, 'data-sb-als-rc-candidate')),
        rcTagText: all('[data-sb-als-rc-tag-text]').map((el) => el.textContent),
        z: all('[data-sb-als-z]').map((el) => attr(el, 'data-sb-als-z-candidate')),
        target: all('[data-sb-als-target]').map((el) => attr(el, 'data-sb-als-target')),
        targetDigits: all('[data-sb-als-target-digit]').map((el) => attr(el, 'data-sb-als-target-digit') + '/' + attr(el, 'data-sb-als-target-state')),
        targetGlyphs: all('[data-sb-als-target-glyph]').map((el) => attr(el, 'data-sb-als-target-glyph')),
        ghosts: all('[data-sb-als-target-ghost]').map((el) => attr(el, 'data-sb-als-target-ghost')),
        legend: (() => { const el = fig.querySelector('[data-sb-als-legend]'); return el ? el.textContent : null })(),
        legendHidden: Boolean(fig.querySelector('[data-sb-als-legend][data-sb-als-hidden="true"]')),
        tag: tagEl ? tagEl.textContent : null,
        edited: Boolean(fig.querySelector('[data-sb-edited]')),
        feedback: fbEl ? fbEl.textContent : '',
        history: bar ? { count: Number(attr(bar, 'data-sb-history-count')), current: Number(attr(bar, 'data-sb-history-current')), labels: Array.from(bar.querySelectorAll('[data-sb-history-node]')).map((el) => attr(el, 'data-sb-history-label')) } : null,
        r4c3: valueOf('r4c3'), values: all('[data-sb-value]').length, candidates: all('[data-sb-candidate]').length, givens: all('[data-sb-given]').length,
        selection: all('[data-sb-selection]').length,
        figureOverflow: Math.max(0, fig.scrollWidth - fig.clientWidth), bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(280)
    await clickCell('r4c1')
    const opening = await probe()
    classicAssert(errs, rendered && rendered.ok && opening.tabs.length === 8 && opening.tabs.includes('als') && opening.activeTab === 'highlight', 'classic no-ALS card still shows 8 tabs incl ALS (builder); initial active highlight, got ' + JSON.stringify({ tabs: opening.tabs, active: opening.activeTab }))
    // open ALS: builder controls replace view toggles (no marks yet)
    await clickSel('[data-sb-tool="als"]', 'figure'); await sleep2(220)
    const start = await probe()
    classicAssert(errs, start.activeTab === 'als' && JSON.stringify(start.options) === JSON.stringify(['als:group:A', 'als:group:B', 'als:group:C', 'als:generate', 'als:clearDraft', 'als:cancelBuild']), 'ALS tab on a clean classic board opens the builder: A 组/B 组/C 组/生成/清空/取消 (6), got ' + JSON.stringify({ active: start.activeTab, opts: start.options }))
    classicAssert(errs, start.selection === 0 && start.state['als:group:A'].pressed === 'true' && start.state['als:generate'].disabled === true && start.state['als:clearDraft'].disabled === true && /ALS 构建 · 当前 A 组 · A 0 格 \/ B 0 格 \/ C 0 格/.test(start.selectedText) && /ALS 构建/.test((start.feedback || '') + '') === false, 'builder starts empty with A active, 生成/清空 disabled, info row shows status, got ' + JSON.stringify({ sel: start.selection, active: start.state['als:group:A'], gen: start.state['als:generate'], info: start.selectedText }))
    // pick A group cells by clicking them; a second click removes
    for (const cell of ['r4c1', 'r4c4', 'r4c6', 'r4c8']) { await clickCell(cell); await sleep2(60) }
    await sleep2(160)
    const a4 = await probe()
    classicAssert(errs, a4.draft.length === 4 && JSON.stringify(a4.draft.map((d) => d.split(':')[1]).sort()) === JSON.stringify(['r4c1', 'r4c4', 'r4c6', 'r4c8']) && a4.draftValid.every((v) => v === 'A:true') && a4.draftLabels.filter((l) => l.startsWith('A:')).length === 4 && /A 4 格·5 候 ✓/.test(a4.selectedText) && /加入 A 组 r4c8/.test(a4.feedback || ''), 'clicking cells writes them into active A group (4 cells / 5 candidates ✓ ALS); preview frames + letters + feedback, got ' + JSON.stringify({ draft: a4.draft, valid: a4.draftValid, info: a4.selectedText, fb: a4.feedback }))
    // clicking an assigned cell removes it; 3 cells still happen to be an ALS (4 candidates)
    await clickCell('r4c4'); await sleep2(140)
    const a3 = await probe()
    classicAssert(errs, a3.draft.length === 3 && a3.draftValid.every((v) => v === 'A:true') && /A 3 格·4 候 ✓/.test(a3.selectedText) && /移出 A 组 r4c4/.test(a3.feedback || ''), 'clicking an assigned cell again removes it; 3 A cells / 4 candidates is still an ALS ✓, got ' + JSON.stringify({ draft: a3.draft, info: a3.selectedText }))
    // remove another → 2 cells / 4 candidates is no longer an ALS → ✗ + dashed preview
    await clickCell('r4c8'); await sleep2(140)
    const a2 = await probe()
    classicAssert(errs, a2.draft.length === 2 && a2.draftValid.includes('A:false') && /A 2 格·4 候 ✗/.test(a2.selectedText), '2 A cells / 4 candidates is not an ALS → ✗ + dashed preview, got ' + JSON.stringify({ draft: a2.draft, valid: a2.draftValid, info: a2.selectedText }))
    await clickCell('r4c8'); await clickCell('r4c4'); await sleep2(160)
    // switch to B group, add its cells
    await clickSel('[data-sb-option="als:group:B"]', 'figure'); await sleep2(120)
    for (const cell of ['r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3']) { await clickCell(cell); await sleep2(50) }
    await sleep2(140)
    const ab = await probe()
    classicAssert(errs, ab.state['als:group:B'].pressed === 'true' && ab.state['als:group:A'].pressed === 'false' && ab.draft.length === 10 && ab.draftValid.filter((v) => v === 'B:true').length === 6 && /B 6 格·7 候 ✓/.test(ab.selectedText) && ab.state['als:generate'].disabled === true, 'B group: 6 cells / 7 candidates ✓ ALS; 生成 still disabled until C, got ' + JSON.stringify({ info: ab.selectedText, gen: ab.state['als:generate'], draft: ab.draft.length }))
    // C: wrong first (1 cell → not an ALS) → 生成 enabled by non-empty groups → helpful error, no marks committed
    await clickSel('[data-sb-option="als:group:C"]', 'figure'); await sleep2(120)
    await clickCell('r2c1'); await sleep2(150)
    const c1 = await probe()
    classicAssert(errs, c1.draft.length === 11 && c1.state['als:generate'].disabled === false && c1.draftValid.includes('C:false'), 'C with 1 cell still enables 生成 (to give a diagnostic), got ' + JSON.stringify({ n: c1.draft.length, gen: c1.state['als:generate'] }))
    await clickSel('[data-sb-option="als:generate"]', 'figure'); await sleep2(200)
    const failed = await probe()
    classicAssert(errs, failed.groups.length === 0 && failed.rcBadges.length === 0 && failed.draft.length === 11 && /ALS 构建失败：C 组不是 ALS：1 格共 3 个候选（需要 N\+1 = 2 个候选）/.test(failed.feedback || '') && failed.edited === false && failed.history === null, '生成 with an invalid C group: no ALS marks committed, feedback explains C is not an ALS (1 cell / 3 candidates), draft kept, edited false, got ' + JSON.stringify({ g: failed.groups.length, fb: failed.feedback, edited: failed.edited }))
    await clickCell('r2c1'); await sleep2(120)
    for (const cell of ['r2c1', 'r2c2', 'r2c4', 'r2c7', 'r2c8', 'r2c9']) { await clickCell(cell); await sleep2(50) }
    await sleep2(180)
    const ready = await probe()
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-build-760.png')))
    classicAssert(errs, ready.draft.length === 16 && ready.draftValid.every((v) => v.endsWith(':true')) && ready.draftLabels.length === 16 && ready.state['als:generate'].disabled === false && /A 4 格·5 候 ✓ \/ B 6 格·7 候 ✓ \/ C 6 格·7 候 ✓/.test(ready.selectedText), 'all three groups assigned: 16 preview cells all valid ALS, A 4·5 / B 6·7 / C 6·7 ✓, 生成 enabled, got ' + JSON.stringify({ n: ready.draft.length, valid: ready.draftValid, info: ready.selectedText }))
    // 生成 → auto-complete X=5 / Y=9 / Z=7,8 / target r4c3:7,8; only annotation added
    await clickSel('[data-sb-option="als:generate"]', 'figure'); await sleep2(420)
    const made = await probe()
    classicAssert(errs, made.groups.length === 16 && made.draft.length === 0 && JSON.stringify(made.rcBadges.sort()) === JSON.stringify(['X:r2c4:5', 'X:r4c4:5', 'Y:r1c3:9', 'Y:r2c2:9']) && JSON.stringify(made.rcTagText) === JSON.stringify(['X', 'X', 'Y', 'Y']) && made.z.length === 10 && JSON.stringify(made.target) === JSON.stringify(['r4c3']) && JSON.stringify(made.targetGlyphs.sort()) === JSON.stringify(['7', '8']) && JSON.stringify(made.targetDigits.sort()) === JSON.stringify(['7/present', '8/present']) && made.ghosts.length === 0, '生成 auto-completes the whole ALS XY-Wing: 16 ALS cells, X=5 at r4c4/r2c4 + Y=9 at r1c3/r2c2, 10 Z rings, target r4c3 with 7/8 present; got ' + JSON.stringify({ g: made.groups.length, rc: made.rcBadges, z: made.z.length, target: made.target, glyphs: made.targetGlyphs, digits: made.targetDigits }))
    classicAssert(errs, /X=5/.test(made.legend || '') && /Y=9/.test(made.legend || '') && /Z=7,8/.test(made.legend || '') && /删 r4c3:7、r4c3:8/.test(made.legend || '') && /A r4c1468 \{12578\}/.test(made.legend || '') && /B r135689c3 \{2356789\}/.test(made.legend || '') && /C r2c124789 \{2345679\}/.test(made.legend || ''), 'legend auto-filled from the groups (A/B/C cells+digits, X=5, Y=9, Z=7,8, 删 r4c3:7、r4c3:8), got ' + JSON.stringify(made.legend))
    classicAssert(errs, made.activeTab === 'als' && JSON.stringify(made.options) === JSON.stringify(['als:hide', 'als:A', 'als:B', 'als:C', 'als:X', 'als:Y', 'als:Z', 'als:target', 'als:clear']) && made.tabs.length === 8, 'after 生成 the ALS tab switches to view controls (9 options), 8 tabs, got ' + JSON.stringify({ opts: made.options, tabs: made.tabs.length }))
    classicAssert(errs, made.tag === opening.tag && made.candidates === 146 && made.values === 30 && made.r4c3 === null && made.givens === 23 && made.edited === true && /已生成 ALS XY-Wing：A 4 格 \/ B 6 格 \/ C 6 格；X=5（A–C）、Y=9（B–C）、Z=7,8 → 删 r4c3:7、r4c3:8/.test(made.feedback || ''), '生成 is annotation-only: tag/stateId, candidates (r4c3:7,8 still there), values, givens unchanged; edited=true; feedback summarizes; got ' + JSON.stringify({ tagSame: made.tag === opening.tag, r4c3: made.r4c3, c: made.candidates, fb: made.feedback }))
    classicAssert(errs, made.history && made.history.count === 2 && made.history.current === 1 && /^构建 ALS XY-Wing：X=5 Y=9 Z=7,8$/.test(made.history.labels[1] || ''), 'one unified-history node added (构建 ALS XY-Wing：X=5 Y=9 Z=7,8), got ' + JSON.stringify(made.history))
    classicAssert(errs, made.figureOverflow === 0 && made.bodyOverflow === 0, 'builder + legend no overflow at 760')
    // 清除 → class stays on ALS as builder (empty draft), no marks; shared 撤销 restores generated ALS
    await clickSel('[data-sb-option="als:clear"]', 'figure'); await sleep2(260)
    const cleared = await probe()
    classicAssert(errs, cleared.groups.length === 0 && cleared.draft.length === 0 && cleared.legend === null && cleared.activeTab === 'als' && JSON.stringify(cleared.options) === JSON.stringify(['als:group:A', 'als:group:B', 'als:group:C', 'als:generate', 'als:clearDraft', 'als:cancelBuild']) && cleared.edited === false && cleared.tag === opening.tag && cleared.history.count === 3 && /ALS 已变为构建器/.test(cleared.feedback || ''), '清除 after building → classic stays on ALS builder (empty, 6 options), marks/legend gone, edited false (back to initial board), tag unchanged, history +1, got ' + JSON.stringify({ g: cleared.groups.length, active: cleared.activeTab, opts: cleared.options, edited: cleared.edited, fb: cleared.feedback, h: cleared.history }))
    await clickSel('[data-sb-undo]', 'figure'); await sleep2(320)
    const undone1 = await probe()
    classicAssert(errs, undone1.groups.length === 16 && undone1.legend !== null && undone1.activeTab === 'als' && JSON.stringify(undone1.options) === JSON.stringify(['als:hide', 'als:A', 'als:B', 'als:C', 'als:X', 'als:Y', 'als:Z', 'als:target', 'als:clear']) && undone1.history.count === 4 && undone1.history.current === 3 && JSON.stringify(undone1.history.labels) === JSON.stringify(['构建 ALS XY-Wing：X=5 Y=9 Z=7,8', '清除 ALS 标注', '撤销：清除 ALS 标注']) && /已撤销：清除 ALS 标注/.test(undone1.feedback || '') && /已记入时间轴/.test(undone1.feedback || ''), 'shared 撤销 after 清除 appends 撤销：清除 ALS 标注 (history count 4/current 3), restores generated ALS marks + view controls, got ' + JSON.stringify({ g: undone1.groups.length, opts: undone1.options, h: undone1.history, fb: undone1.feedback }))
    await clickSel('[data-sb-undo]', 'figure'); await sleep2(320)
    const undone2 = await probe()
    classicAssert(errs, undone2.groups.length === 0 && undone2.legend === null && undone2.activeTab === 'als' && JSON.stringify(undone2.options) === JSON.stringify(['als:group:A', 'als:group:B', 'als:group:C', 'als:generate', 'als:clearDraft', 'als:cancelBuild']) && undone2.history.count === 5 && undone2.history.current === 4 && JSON.stringify(undone2.history.labels) === JSON.stringify(['构建 ALS XY-Wing：X=5 Y=9 Z=7,8', '清除 ALS 标注', '撤销 ×2']) && /已撤销：构建 ALS XY-Wing/.test(undone2.feedback || '') && undone2.edited === false, 'second 撤销 → back to 开始 and the two consecutive undo records aggregate as 撤销 ×2; original 构建/清除 records stay; empty builder, edited false; got ' + JSON.stringify({ g: undone2.groups.length, opts: undone2.options, h: undone2.history, fb: undone2.feedback, edited: undone2.edited }))
    // clicking the older 构建 block is a NON-destructive look-back: it restores generated
    // marks and keeps the 清除 + 撤销 ×2 records as gray future entries (nothing erased).
    await clickSel('[data-sb-history-node="1"]', 'figure'); await sleep2(320)
    const redone = await probe()
    classicAssert(errs, redone.groups.length === 16 && redone.activeTab === 'als' && JSON.stringify(redone.options) === JSON.stringify(['als:hide', 'als:A', 'als:B', 'als:C', 'als:X', 'als:Y', 'als:Z', 'als:target', 'als:clear']) && redone.history && redone.history.count === 5 && redone.history.current === 1 && JSON.stringify(redone.history.labels) === JSON.stringify(['构建 ALS XY-Wing：X=5 Y=9 Z=7,8', '清除 ALS 标注', '撤销 ×2']) && /已回到：构建 ALS XY-Wing/.test(redone.feedback || '') && /后面 3 个历史节点保留为灰色/.test(redone.feedback || ''), 'click 构建 block → restores generated marks and keeps later records as gray future entries (count stays 5/current 1), got ' + JSON.stringify({ g: redone.groups.length, opts: redone.options, h: redone.history, fb: redone.feedback }))
    // 清除 → builder; then numeric keys: 2 B group, 5 clear draft, 6 cancel → back to default tool
    await clickSel('[data-sb-option="als:clear"]', 'figure'); await sleep2(220)
    await pressKey('2'); await sleep2(100)
    const keyB = await probe()
    classicAssert(errs, keyB.state['als:group:B'].pressed === 'true', 'builder numeric key 2 selects B group, got ' + JSON.stringify(keyB.state['als:group:B']))
    await clickCell('r4c1'); await sleep2(140)
    const keyCell = await probe()
    classicAssert(errs, keyCell.draft.length === 1 && keyCell.draft[0] === 'B:r4c1', 'B group key + cell click writes to B, got ' + JSON.stringify(keyCell.draft))
    await pressKey('5'); await sleep2(160)
    const keyClear = await probe()
    classicAssert(errs, keyClear.draft.length === 0 && keyClear.state['als:group:B'].pressed === 'true', 'builder numeric key 5 clears the draft (keeps active group), got ' + JSON.stringify({ draft: keyClear.draft, b: keyClear.state['als:group:B'] }))
    await pressKey('6'); await sleep2(180)
    const keyCancel = await probe()
    classicAssert(errs, keyCancel.activeTab === 'highlight' && keyCancel.options.length === 11 && keyCancel.tabs.length === 8, 'builder numeric key 6 cancels → default highlight tool, ALS tab remains (builder available), got ' + JSON.stringify({ active: keyCancel.activeTab, opts: keyCancel.options.length, tabs: keyCancel.tabs.length }))
    add('classic ALS 构建器 (760): 只指定 A/B/C 三组格子 → 自动补全 digits/X/Y/Z/目标并画出（X=5、Y=9、Z=7,8、r4c3:7,8）；预览框/字母 + 有效/无效虚线；非 ALS 分组报错不落盘；生成只加注解（tag/候选/填数不变）进共享历史；清除→构建器；共享撤销=追加撤销记录（连续两条聚合 撤销 ×2），点旧「构建」块=非破坏性回退（保留后面记录为灰色 future）；数字键 1/2/3 组、4 生成、5 清空、6 取消（空盘经典 8 页签）', errs.length === 0, '8 tabs; ALS builder 6 options; A 4·5✓ / B 6·7✓ / C 6·7✓ draft; invalid C → 生成 error, no marks; 生成 → 16 ALS cells, X=5/Y=9 badges, 10 Z rings, target r4c3:7,8; legend auto; candidates 146/values 30/tag unchanged; 1 history node; 清除 → builder; Z twice → marks back then 撤销 ×2 + 开始 builder; click 构建 block → marks back, later records kept gray future (count 5/current 1); keys 2/5/6', errs)
  }

  // ---- ALS tool tab at 420px: tab + 8 options fit, 隐藏 compacts legend/board clean, 显示 restores, no overflow ----
  {
    const errs = []
    const alsText = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8')
    const probe = async () => evalAsync(cdp, `(() => {
      const figure = document.querySelector('.chat figure');
      if (!figure) return { error: 'no figure' };
      const tb = figure.querySelector('[data-sb-toolbar]');
      const svg = figure.querySelector('[data-sb-svg]');
      const legend = figure.querySelector('[data-sb-als-legend]');
      const lr = legend ? legend.getBoundingClientRect() : null;
      const sr = svg ? svg.getBoundingClientRect() : null;
      const fr = figure.getBoundingClientRect();
      const optRow = tb ? tb.querySelector('[data-sb-options]') : null;
      const tabEls = tb ? Array.from(tb.querySelectorAll('[data-sb-tool]')) : [];
      const activeEl = tabEls.find((el) => el.getAttribute('aria-pressed') === 'true') || null;
      const hide = tb ? tb.querySelector('[data-sb-option="als:hide"]') : null;
      return {
        group: figure.querySelectorAll('[data-sb-als-group]').length,
        rc: figure.querySelectorAll('[data-sb-als-rc]').length,
        z: figure.querySelectorAll('[data-sb-als-z]').length,
        ghosts: figure.querySelectorAll('[data-sb-als-target-ghost]').length,
        legendHidden: legend ? legend.getAttribute('data-sb-als-hidden') : null,
        legendButtons: legend ? legend.querySelectorAll('button').length : 0,
        legendGroups: legend ? legend.querySelectorAll('[data-sb-als-legend-group]').length : 0,
        legendOverflow: legend ? Math.max(0, legend.scrollWidth - legend.clientWidth) : 0,
        legendH: lr ? Math.round(lr.height) : 0,
        legendW: lr ? Math.round(lr.width) : 0,
        hideLabel: hide ? hide.textContent.trim() : null,
        hidePressed: hide ? hide.getAttribute('aria-pressed') : null,
        toolbar: Boolean(tb),
        tabsCount: tabEls.length,
        activeTab: activeEl ? activeEl.getAttribute('data-sb-tool') : null,
        optionsCount: tb ? tb.querySelectorAll('[data-sb-option]').length : 0,
        optionsH: optRow ? Math.round(optRow.getBoundingClientRect().height) : 0,
        optionsOverflow: optRow ? Math.max(0, optRow.scrollWidth - optRow.clientWidth) : 0,
        selected: tb && tb.querySelector('[data-sb-selected]') ? tb.querySelector('[data-sb-selected]').textContent : null,
        figureOverflow: Math.max(0, figure.scrollWidth - figure.clientWidth),
        bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        figW: Math.round(fr.width),
        svgW: sr ? Math.round(sr.width) : 0,
        candidates: figure.querySelectorAll('text[data-sb-candidate]').length,
        tag: figure.querySelector('[data-sb-tag-value]') ? figure.querySelector('[data-sb-tag-value]').textContent : null,
        edited: Boolean(figure.querySelector('[data-sb-edited]')),
        error: null,
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(alsText) + ', 420)')
    await sleep2(240)
    const initial = await probe()
    await clickCell('r4c8')
    const open = await probe()
    const clickedTab = await clickSel('[data-sb-tool="als"]', 'figure')
    const als = await probe()
    const clickedHide = await clickSel('[data-sb-option="als:hide"]', 'figure')
    const hidden = await probe()
    await pressKey('Escape')
    const esc = await probe()
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-als-hidden-420.png')))
    // reopen the toolbar if Escape also blurred it; the ALS tool stays selected, option now says 显示.
    let reopened = false
    if (!esc.toolbar || !(esc.hideLabel === '显示')) {
      await clickCell('r4c8')
      reopened = true
    }
    const preShow = await probe()
    const clickedShow = await clickSel('[data-sb-option="als:hide"]', 'figure')
    const restored = await probe()
    classicAssert(errs, rendered && rendered.ok && initial && !initial.error, '420 ALS card renders')
    classicAssert(errs, open && open.toolbar && open.tabsCount === 8 && open.activeTab === 'highlight' && open.svgW === initial.svgW, '420: selecting a cell opens toolbar with 8 tabs incl ALS; board width unchanged, got ' + JSON.stringify(open && { tb: open.toolbar, n: open.tabsCount, active: open.activeTab, svg: [initial.svgW, open.svgW] }))
    classicAssert(errs, clickedTab && als && als.activeTab === 'als' && als.optionsCount === 9 && als.optionsOverflow === 0 && als.optionsH > 0 && als.optionsH <= 100 && als.svgW === initial.svgW && als.figureOverflow === 0 && als.bodyOverflow === 0, '420 ALS tool: 9 options (incl 清除) fit inside the card, no overflow, board size unchanged, got ' + JSON.stringify(als && { active: als.activeTab, n: als.optionsCount, h: als.optionsH, ov: [als.optionsOverflow, als.figureOverflow, als.bodyOverflow], svg: [initial.svgW, als.svgW] }))
    classicAssert(errs, clickedHide && hidden && hidden.group === 0 && hidden.rc === 0 && hidden.z === 0 && hidden.ghosts === 0 && hidden.legendHidden === 'true' && hidden.legendButtons === 0 && hidden.legendGroups === 0 && hidden.hideLabel === '显示' && hidden.hidePressed === 'true' && hidden.candidates === 144, '420 隐藏: clean board + compact readonly legend + 显示 pressed, got ' + JSON.stringify(hidden))
    classicAssert(errs, hidden && hidden.legendW <= hidden.figW && hidden.legendOverflow === 0 && hidden.figureOverflow === 0 && hidden.bodyOverflow === 0 && hidden.legendH < initial.legendH && hidden.svgW === initial.svgW && hidden.tag === '@Mefr#dca55633' && hidden.edited === false, '420 hidden line fits, no overflow, board width unchanged, tag/edited unchanged, got ' + JSON.stringify(hidden && { lw: hidden.legendW, fw: hidden.figW, ov: [hidden.legendOverflow, hidden.figureOverflow, hidden.bodyOverflow], h: [initial.legendH, hidden.legendH], svg: [initial.svgW, hidden.svgW] }))
    classicAssert(errs, esc && esc.group === 0 && esc.legendHidden === 'true' && esc.candidates === 144 && esc.bodyOverflow === 0 && esc.figureOverflow === 0, '420 Escape after 隐藏 clears selection / keeps marks hidden and no overflow, got ' + JSON.stringify(esc && { g: esc.group, sel: esc.selected, tb: esc.toolbar, ov: [esc.figureOverflow, esc.bodyOverflow] }))
    classicAssert(errs, clickedShow && preShow && preShow.hideLabel === '显示' && restored && restored.group === 16 && restored.rc === 4 && restored.z === 10 && restored.ghosts === 2 && restored.legendHidden === null && restored.legendGroups === 3 && restored.legendButtons === 0 && restored.hideLabel === '隐藏' && restored.hidePressed === 'false' && restored.optionsOverflow === 0 && restored.figureOverflow === 0 && restored.bodyOverflow === 0 && restored.svgW === initial.svgW && restored.tag === '@Mefr#dca55633' && restored.edited === false, '420 显示 restores all marks + readonly legend + 隐藏 label; no overflow; tag/edited/board size unchanged, got ' + JSON.stringify(restored && { g: restored.group, rc: restored.rc, z: restored.z, gh: restored.ghosts, hide: [restored.hideLabel, restored.hidePressed], ov: [restored.optionsOverflow, restored.figureOverflow, restored.bodyOverflow] }))
    add('classic ALS tool tab @420: 「ALS」页签 + 9 个选项（含 清除）在 420 卡内排布不溢出；隐藏 → 干净盘面 + 图例收成只读提示行；显示完整恢复；盘面尺寸/tag/编辑态不变', errs.length === 0, '8 tabs incl ALS; 9 options fit; hidden: 0 marks + compact line + 显示 pressed; restored 16/4/10/2; no overflow; @Mefr#dca55633', errs)
  }


  // ---- unified history (760): every operation recorded; timeline blocks aggregate (撤销 ×N);
  // recent 3 blocks shown, older folded behind 更早 N 条; clicking an older block restores its
  // state and keeps later entries as dimmed/gray FUTURE blocks (clickable to move forward
  // again; nothing deleted); a new operation from an older node discards the future branch;
  // shared 撤销 (Z) appends recorded 撤销：… nodes. ----
  {
    const errs = []
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8')
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const tb = fig.querySelector('[data-sb-toolbar]');
      const undo = fig.querySelector('[data-sb-undo]');
      const bar = fig.querySelector('[data-sb-history]');
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const fresh = nodes.find((n) => n.getAttribute('data-sb-history-current') === 'true');
      const older = bar ? bar.querySelector('[data-sb-history-older]') : null;
      const futureEls = bar ? [...bar.querySelectorAll('[data-sb-history-future="true"]')] : [];
      const fb = fig.querySelector('[data-sb-tag-feedback]');
      const attr = (el, a) => el ? el.getAttribute(a) : null;
      const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null };
      const cands = (cell) => [...svg.querySelectorAll('text[data-sb-candidate]')].map((e) => e.getAttribute('data-sb-candidate')).filter((x) => x.indexOf(cell + ':') === 0).map((x) => x.slice(cell.length + 1)).sort().join(',');
      return {
        hasAssume: Boolean(fig.querySelector('[data-sb-assume-toggle]')),
        undo: undo ? { label: undo.textContent, disabled: undo.disabled, key: undo.getAttribute('aria-keyshortcuts') } : null,
        bar: bar ? {
          count: Number(attr(bar, 'data-sb-history-count')), steps: Number(attr(bar, 'data-sb-history-steps')), blocks: Number(attr(bar, 'data-sb-history-blocks')),
          current: Number(attr(bar, 'data-sb-history-current')), expanded: attr(bar, 'data-sb-history-expanded') === 'true', hidden: Number(attr(bar, 'data-sb-history-hidden')),
          futureCount: Number(attr(bar, 'data-sb-history-future-count')),
          labels: nodes.map((n) => attr(n, 'data-sb-history-label')), nodeCount: nodes.length,
          currentLabel: fresh ? attr(fresh, 'data-sb-history-label') : null, currentKind: fresh ? attr(fresh, 'data-sb-history-kind') : null,
          currentBlockCount: fresh ? attr(fresh, 'data-sb-history-block-count') : null, currentTarget: fresh ? attr(fresh, 'data-sb-history-node') : null,
          older: older ? older.textContent : null, olderExpanded: older ? attr(older, 'aria-expanded') : null,
          title: (() => { const el = bar.querySelector('[data-sb-history-title]'); return el ? el.textContent : null })(),
          futureNodes: futureEls.length, futureLabels: futureEls.map((n) => attr(n, 'data-sb-history-label')),
          futureStyles: futureEls.map((n) => { const cs = getComputedStyle(n); return { label: attr(n, 'data-sb-history-label'), opacity: cs.opacity, filter: cs.filter, cursor: cs.cursor } }),
        } : null,
        values: svg.querySelectorAll('text[data-sb-value]').length, r4c8: val('r4c8'), r1c2: val('r1c2'), r1c2c: cands('r1c2'), r1c4c: cands('r1c4'),
        groups: svg.querySelectorAll('[data-sb-als-group]').length, links: svg.querySelectorAll('[data-sb-link]').length, candBoxes: svg.querySelectorAll('[data-sb-cand-box]').length,
        blue: svg.querySelectorAll('text[data-sb-two-net="navy-yellow"]').length,
        colorPressed: (() => { const el = fig.querySelector('[data-sb-option="color:b"]'); return el ? el.getAttribute('aria-pressed') : null })(),
        tabs: [...fig.querySelectorAll('[data-sb-tool]')].map((el) => el.getAttribute('data-sb-tool')),
        activeTab: (() => { const el = fig.querySelector('[data-sb-tool][aria-pressed="true"]'); return el ? el.getAttribute('data-sb-tool') : null })(),
        tag: (() => { const el = fig.querySelector('[data-sb-tag-value]'); return el ? el.textContent : null })(),
        edited: Boolean(fig.querySelector('[data-sb-edited]')), fb: fb ? fb.textContent : '',
        overflow: Math.max(0, fig.scrollWidth - fig.clientWidth), bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(260)
    await clickCell('r4c8')
    const initial = await probe()
    classicAssert(errs, rendered && rendered.ok && initial.hasAssume === false && initial.undo && /^撤销/.test(initial.undo.label) && initial.undo.disabled === true && initial.undo.key === 'Z' && initial.bar === null, '初始: 无「假设」按钮；共享「撤销」(Z) 在起点禁用；还没有操作 → 不渲染时间轴，got ' + JSON.stringify({ assume: initial.hasAssume, undo: initial.undo, bar: initial.bar }))
    // 1-8) build one edit per tool: 填, 清除, 候选, 着色, 链, 候选色, 双色, ALS 清除
    await pressKey('q'); await pressKey('8'); await sleep2(240)
    const n1 = await probe()
    classicAssert(errs, n1.r4c8 === '8' && n1.values === 31 && n1.undo.disabled === false && n1.bar && n1.bar.count === 2 && n1.bar.steps === 1 && n1.bar.blocks === 2 && n1.bar.current === 1 && n1.bar.title === '时间轴 · 共 1 步' && JSON.stringify(n1.bar.labels) === JSON.stringify(['开始', '填 r4c8=8']) && n1.bar.currentLabel === '填 r4c8=8' && n1.bar.currentKind === 'edit' && n1.bar.older === null, '填 r4c8=8 → 时间轴 共 1 步: [开始, 填 r4c8=8], 撤销启用; got ' + JSON.stringify({ v: n1.r4c8, undo: n1.undo, bar: n1.bar }))
    await pressKey('0'); await sleep2(240)
    const n2 = await probe()
    classicAssert(errs, n2.r4c8 === null && n2.values === 30 && n2.bar.count === 3 && n2.bar.steps === 2 && n2.bar.current === 2 && n2.bar.currentLabel === '清除 r4c8', '清除 r4c8 → 时间轴节点 2 (清除 r4c8), values 30, got ' + JSON.stringify(n2.bar))
    await pressKey('w'); await clickCell('r1c2'); await pressKey('4'); await sleep2(240)
    const n3 = await probe()
    classicAssert(errs, n3.r1c2c === '2,6,8,9' && n3.bar.count === 4 && n3.bar.current === 3 && n3.bar.currentLabel === '候选 −4 r1c2', '候选 −4 r1c2 → 节点 3, candidates 2,6,8,9, got ' + JSON.stringify({ c: n3.r1c2c, bar: n3.bar }))
    await pressKey('e'); await pressKey('1'); await sleep2(240)
    const n4 = await probe()
    classicAssert(errs, n4.colorPressed === 'true' && n4.bar.current === 4 && n4.bar.currentLabel === '着色 r1c2 蓝', '着色 r1c2 蓝 → 节点 4 (同一历史), got ' + JSON.stringify({ color: n4.colorPressed, bar: n4.bar }))
    await pressKey('a'); await clickSel('[data-sb-candidate-hit="r1c4:3"]', 'figure'); await clickSel('[data-sb-candidate-hit="r1c4:6"]', 'figure'); await sleep2(280)
    const n5 = await probe()
    classicAssert(errs, n5.links === 1 && n5.bar.current === 5 && /^链 强 r1c4:3/.test(n5.bar.currentLabel || ''), '链 强 r1c4:3 — r1c4:6 → 节点 5 (all tools share ONE history), got ' + JSON.stringify({ links: n5.links, bar: n5.bar }))
    await pressKey('s'); await pressKey('3'); await clickSel('[data-sb-candidate-hit="r2c1:4"]', 'figure'); await sleep2(280)
    const n6 = await probe()
    classicAssert(errs, n6.candBoxes >= 1 && n6.bar.current === 6 && /^候选色 r2c1:4/.test(n6.bar.currentLabel || ''), '候选色 r2c1:4 绿 → 节点 6, got ' + JSON.stringify({ boxes: n6.candBoxes, bar: n6.bar }))
    await pressKey('d'); await pressKey('1'); await clickSel('[data-sb-candidate-hit="r2c5:5"]', 'figure'); await sleep2(320)
    const n7 = await probe()
    classicAssert(errs, n7.blue >= 2 && n7.bar.current === 7 && /^双色：起点 r2c5:5/.test(n7.bar.currentLabel || ''), '双色起点 r2c5:5 → 节点 7, blue net boxes ≥2, got ' + JSON.stringify({ blue: n7.blue, bar: n7.bar }))
    await pressKey('f'); await pressKey('9'); await sleep2(320)
    const n8 = await probe()
    classicAssert(errs, n8.groups === 0 && n8.tabs.includes('als') && n8.activeTab === 'als' && n8.links === 1 && n8.candBoxes >= 1 && n8.bar.count === 9 && n8.bar.steps === 8 && n8.bar.blocks === 9 && n8.bar.current === 8 && n8.bar.currentLabel === '清除 ALS 标注' && n8.bar.expanded === false && n8.bar.hidden === 6 && n8.bar.nodeCount === 3 && JSON.stringify(n8.bar.labels) === JSON.stringify(['候选色 r2c1:4 → 绿色', '双色：起点 r2c5:5（夜航蓝/亮黄）', '清除 ALS 标注']) && n8.bar.older === '更早 6 条 ▾' && n8.bar.title === '时间轴 · 共 8 步' && n8.bar.futureCount === 0, '8 个操作全部进时间轴；默认只显示近期 3 个操作块，其余 6 条折叠为「更早 6 条 ▾」；ALS 清除后经典盘停 ALS 构建器；got ' + JSON.stringify({ bar: n8.bar, g: n8.groups }))
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-history-760.png')))
    // 撤销 button = recorded undo node (a new 撤销：… entry; history NOT erased)
    await pressKey('z'); await sleep2(320)
    const u1 = await probe()
    classicAssert(errs, u1.bar.count === 10 && u1.bar.steps === 9 && u1.bar.blocks === 10 && u1.bar.current === 9 && u1.bar.hidden === 7 && u1.bar.nodeCount === 3 && JSON.stringify(u1.bar.labels) === JSON.stringify(['双色：起点 r2c5:5（夜航蓝/亮黄）', '清除 ALS 标注', '撤销：清除 ALS 标注']) && u1.bar.currentLabel === '撤销：清除 ALS 标注' && u1.bar.currentKind === 'undo' && u1.bar.currentBlockCount === '1' && u1.bar.currentTarget === '9' && u1.bar.older === '更早 7 条 ▾' && u1.groups === 16 && u1.tabs.includes('als') && u1.activeTab === 'als' && u1.links === 1 && u1.blue >= 2 && /已撤销：清除 ALS 标注/.test(u1.fb) && /已记入时间轴/.test(u1.fb) && u1.undo.disabled === false && u1.bar.futureNodes === 0, 'Z 撤销：不是删历史，而是追加「撤销：清除 ALS 标注」节点（共 9 步/10 条，仍收起为近期 3 块 + 更早 7 条）；盘面回到清除 ALS 前（记号/蓝网/链回来），撤销仍可用；got ' + JSON.stringify({ bar: u1.bar, g: u1.groups, links: u1.links, fb: u1.fb }))
    // expand older blocks: all 10 blocks visible, including 开始 + the recorded original operation and its undo record
    classicAssert(errs, await clickSel('[data-sb-history-older]', 'figure'), 'click 更早 7 条 to expand')
    await sleep2(240)
    const u1x = await probe()
    classicAssert(errs, u1x.bar.expanded === true && u1x.bar.nodeCount === 10 && JSON.stringify(u1x.bar.labels) === JSON.stringify(['开始', '填 r4c8=8', '清除 r4c8', '候选 −4 r1c2', '着色 r1c2 蓝', '链 强 r1c4:3 — r1c4:6', '候选色 r2c1:4 → 绿色', '双色：起点 r2c5:5（夜航蓝/亮黄）', '清除 ALS 标注', '撤销：清除 ALS 标注']) && u1x.bar.older === '收起较早 ▴' && u1x.bar.olderExpanded === 'true' && u1x.bar.current === 9, '展开更早：10 个操作块全部可见（开始→…→清除 ALS 标注→撤销：清除 ALS 标注），按钮变「收起较早 ▴」；got ' + JSON.stringify(u1x.bar))
    // click an older block = NON-destructive jump: restore node 3, KEEP entries 4..9 as gray future blocks
    classicAssert(errs, await clickSel('[data-sb-history-node="3"]', 'figure'), 'click timeline block 3 (候选 −4 r1c2)')
    await sleep2(340)
    const back3 = await probe()
    classicAssert(errs, back3.bar.count === 10 && back3.bar.steps === 9 && back3.bar.blocks === 10 && back3.bar.current === 3 && back3.bar.expanded === true && back3.bar.hidden === 7 && back3.bar.nodeCount === 10 && JSON.stringify(back3.bar.labels) === JSON.stringify(['开始', '填 r4c8=8', '清除 r4c8', '候选 −4 r1c2', '着色 r1c2 蓝', '链 强 r1c4:3 — r1c4:6', '候选色 r2c1:4 → 绿色', '双色：起点 r2c5:5（夜航蓝/亮黄）', '清除 ALS 标注', '撤销：清除 ALS 标注']) && back3.bar.currentLabel === '候选 −4 r1c2' && back3.bar.currentKind === 'edit' && back3.bar.currentTarget === '3' && back3.bar.futureCount === 6 && back3.bar.futureNodes === 6 && JSON.stringify(back3.bar.futureLabels) === JSON.stringify(['着色 r1c2 蓝', '链 强 r1c4:3 — r1c4:6', '候选色 r2c1:4 → 绿色', '双色：起点 r2c5:5（夜航蓝/亮黄）', '清除 ALS 标注', '撤销：清除 ALS 标注']) && back3.bar.futureStyles.length === 6 && back3.bar.futureStyles.every((st) => Number(st.opacity) <= 0.45 && /grayscale/.test(st.filter) && st.cursor === 'pointer') && back3.values === 30 && back3.r1c2c === '2,6,8,9' && back3.groups === 16 && back3.links === 0 && back3.candBoxes === 0 && back3.blue === 0 && back3.colorPressed !== 'true' && /已回到：候选 −4 r1c2（后面 6 个历史节点保留为灰色/.test(back3.fb) && /新操作会丢弃后面/.test(back3.fb) && back3.undo.disabled === false, '点时间轴节点 3 = 非破坏性回退：回到节点 3（候选态；着色/链/候选色/双色/ALS 清除在盘面撤销），但后面 6 条不删除——保留为 6 个灰色 future 块（opacity≤0.45 + grayscale + 可点），总数仍 10/current 3；got ' + JSON.stringify({ bar: back3.bar, v: back3.values, c: back3.r1c2c, groups: back3.groups, links: back3.links, fb: back3.fb }))
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-history-future-760.png')))
    // click a gray future block = forward jump (restores that step; blocks after it stay gray)
    classicAssert(errs, await clickSel('[data-sb-history-node="6"]', 'figure'), 'click gray future block 6 (候选色 r2c1:4 → 绿色) to move forward')
    await sleep2(340)
    const fwd6 = await probe()
    classicAssert(errs, fwd6.bar.count === 10 && fwd6.bar.current === 6 && fwd6.bar.nodeCount === 10 && fwd6.bar.currentLabel === '候选色 r2c1:4 → 绿色' && fwd6.bar.currentKind === 'edit' && fwd6.bar.futureCount === 3 && fwd6.bar.futureNodes === 3 && JSON.stringify(fwd6.bar.futureLabels) === JSON.stringify(['双色：起点 r2c5:5（夜航蓝/亮黄）', '清除 ALS 标注', '撤销：清除 ALS 标注']) && fwd6.values === 30 && fwd6.r1c2c === '2,6,8,9' && fwd6.groups === 16 && fwd6.links === 1 && fwd6.candBoxes >= 1 && fwd6.blue === 0 && /已前进到：候选色 r2c1:4 → 绿色（恢复保留的后续步骤，后面还有 3 步灰色）/.test(fwd6.fb) && fwd6.undo.disabled === false, '点灰色后续块 6 = 前进：恢复候选色步骤（盘面回到节点 6），后面的 7–9 仍为 3 个灰色 future 块；current 6；got ' + JSON.stringify({ bar: fwd6.bar, v: fwd6.values, c: fwd6.r1c2c, links: fwd6.links, fb: fwd6.fb }))
    // new edit from the older node truncates the future branch and appends after current
    await pressKey('q'); await pressKey('6'); await sleep2(340)
    const branch = await probe()
    classicAssert(errs, branch.bar.count === 8 && branch.bar.steps === 7 && branch.bar.blocks === 8 && branch.bar.current === 7 && branch.bar.expanded === true && branch.bar.hidden === 5 && branch.bar.nodeCount === 8 && JSON.stringify(branch.bar.labels) === JSON.stringify(['开始', '填 r4c8=8', '清除 r4c8', '候选 −4 r1c2', '着色 r1c2 蓝', '链 强 r1c4:3 — r1c4:6', '候选色 r2c1:4 → 绿色', '填 r1c2=6']) && branch.bar.currentLabel === '填 r1c2=6' && branch.bar.currentKind === 'edit' && branch.bar.currentTarget === '7' && branch.bar.futureCount === 0 && branch.bar.futureNodes === 0 && branch.values === 31 && branch.r1c2 === '6' && branch.groups === 16 && branch.links === 0 && branch.candBoxes >= 1, '在节点 6 上继续填 r1c2=6 → 新操作丢弃 7–9 的未来分支并在当前之后追加：共 8 条/7 步，future 0，labels 到 填 r1c2=6；盘面 31 填、r1c2=6、旧链被剪、候选色保留；got ' + JSON.stringify({ bar: branch.bar, v: branch.r1c2, links: branch.links, fb: branch.fb }))
    // two recorded undos: consecutive undo nodes aggregate into 撤销 ×2; history keeps both edits + both undo records
    await pressKey('z'); await sleep2(300)
    const z1 = await probe()
    classicAssert(errs, z1.bar.count === 9 && z1.bar.steps === 8 && z1.bar.blocks === 9 && z1.bar.current === 8 && z1.bar.expanded === true && z1.bar.hidden === 6 && z1.bar.nodeCount === 9 && JSON.stringify(z1.bar.labels) === JSON.stringify(['开始', '填 r4c8=8', '清除 r4c8', '候选 −4 r1c2', '着色 r1c2 蓝', '链 强 r1c4:3 — r1c4:6', '候选色 r2c1:4 → 绿色', '填 r1c2=6', '撤销：填 r1c2=6']) && z1.bar.currentLabel === '撤销：填 r1c2=6' && z1.bar.currentKind === 'undo' && z1.r1c2 === null && z1.r1c2c === '2,6,8,9' && z1.values === 30 && z1.links === 1 && /已撤销：填 r1c2=6/.test(z1.fb), '第一次 Z：追加「撤销：填 r1c2=6」，回到填之前（r1c2 空、候选含 6、链回来）; got ' + JSON.stringify({ bar: z1.bar, r1c2: z1.r1c2, c: z1.r1c2c, links: z1.links, fb: z1.fb }))
    await pressKey('z'); await sleep2(320)
    const z2 = await probe()
    classicAssert(errs, z2.bar.count === 10 && z2.bar.steps === 9 && z2.bar.blocks === 9 && z2.bar.current === 9 && z2.bar.expanded === true && z2.bar.hidden === 6 && z2.bar.nodeCount === 9 && JSON.stringify(z2.bar.labels) === JSON.stringify(['开始', '填 r4c8=8', '清除 r4c8', '候选 −4 r1c2', '着色 r1c2 蓝', '链 强 r1c4:3 — r1c4:6', '候选色 r2c1:4 → 绿色', '填 r1c2=6', '撤销 ×2']) && z2.bar.currentLabel === '撤销 ×2' && z2.bar.currentKind === 'undo' && z2.bar.currentBlockCount === '2' && z2.bar.currentTarget === '9' && z2.bar.futureCount === 0 && z2.bar.futureNodes === 0 && z2.r1c2 === null && z2.r1c2c === '2,6,8,9' && z2.values === 30 && z2.links === 1 && z2.candBoxes === 0 && z2.groups === 16 && /已撤销：候选色 r2c1:4 → 绿色/.test(z2.fb) && z2.undo.disabled === false, '第二次 Z：连续撤销聚合为「撤销 ×2」（1 个操作块，target=最后一条）；回到链步骤（候选色撤销，链保留）；记录保留填 r1c2=6 与两条撤销；got ' + JSON.stringify({ bar: z2.bar, r1c2c: z2.r1c2c, links: z2.links, fb: z2.fb }))
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-history-blocks-760.png')))
    // click 开始 = jump to the start; ALL later entries stay as gray future blocks
    classicAssert(errs, await clickSel('[data-sb-history-node="0"]', 'figure'), 'click 开始 block')
    await sleep2(340)
    const atStart = await probe()
    classicAssert(errs, atStart.bar && atStart.bar.count === 10 && atStart.bar.steps === 9 && atStart.bar.blocks === 9 && atStart.bar.current === 0 && atStart.bar.expanded === true && atStart.bar.nodeCount === 9 && atStart.bar.currentLabel === '开始' && atStart.bar.currentKind === 'start' && atStart.bar.futureCount === 9 && atStart.bar.futureNodes === 8 && JSON.stringify(atStart.bar.futureLabels) === JSON.stringify(['填 r4c8=8', '清除 r4c8', '候选 −4 r1c2', '着色 r1c2 蓝', '链 强 r1c4:3 — r1c4:6', '候选色 r2c1:4 → 绿色', '填 r1c2=6', '撤销 ×2']) && atStart.bar.futureStyles.every((st) => Number(st.opacity) <= 0.45 && /grayscale/.test(st.filter)) && atStart.undo.disabled === true && atStart.groups === 16 && atStart.values === 30 && atStart.r4c8 === null && atStart.r1c2 === null && atStart.links === 0 && atStart.candBoxes === 0 && atStart.colorPressed !== 'true' && atStart.edited === false && /已回到「开始」（后面 9 个历史节点保留为灰色/.test(atStart.fb), '点「开始」= 回到初始盘但保留全部后续：共 10 条/current 0，9 个灰色 future 块（两条连续撤销合并为 撤销 ×2 块）；盘面初始（ALS 记号保留、填数/候选/链/候选色/着色全回退）、撤销禁用、edited false；got ' + JSON.stringify({ bar: atStart.bar, undo: atStart.undo, groups: atStart.groups, fb: atStart.fb }))
    // a new edit from 开始 truncates all future entries (select r4c8 again first)
    await clickCell('r4c8'); await sleep2(140)
    await pressKey('q'); await pressKey('8'); await sleep2(340)
    const rebranch = await probe()
    classicAssert(errs, rebranch.bar && rebranch.bar.count === 2 && rebranch.bar.steps === 1 && rebranch.bar.blocks === 2 && rebranch.bar.current === 1 && rebranch.bar.expanded === false && rebranch.bar.nodeCount === 2 && JSON.stringify(rebranch.bar.labels) === JSON.stringify(['开始', '填 r4c8=8']) && rebranch.bar.currentLabel === '填 r4c8=8' && rebranch.bar.futureCount === 0 && rebranch.bar.futureNodes === 0 && rebranch.bar.older === null && rebranch.r4c8 === '8' && rebranch.values === 31 && rebranch.groups === 15 && rebranch.links === 0 && rebranch.candBoxes === 0 && rebranch.overflow === 0 && rebranch.bodyOverflow === 0, '在「开始」上继续填 r4c8=8 → 未来 9 条被丢弃并追加新节点：共 2 条/1 步 [开始, 填 r4c8=8]，future 0，时间轴恢复收起；got ' + JSON.stringify({ bar: rebranch.bar, v: rebranch.r4c8, g: rebranch.groups }))
    add('classic 统一历史 (760): 所有操作从开始记录；默认只显示近期 3 个操作块、更早折叠（更早 N 条 ▾ 可展开/收起）；连续撤销聚合 撤销 ×2；点时间轴块 = 非破坏性回退（盘面回到该步、后面步骤保留为灰色 future 且可点前进；新操作才丢弃未来分支）；共享「撤销」(Z) = 追加一条「撤销：…」记录（链/ALS 清除/填数等都保留试错记录）；空盘经典 8 页签、无「假设」', errs.length === 0, '8 ops recorded (count 9/blocks 9); collapsed recent 3 + 更早 6 条; Z → 撤销：清除 ALS 标注 node (count 10/current 9, marks back); expand all 10; click node 3 → count 10/current 3, 6 future gray blocks, board rolled back; click gray node 6 → forward (3 future); new fill r1c2=6 → 8 entries (future truncated); Z twice → 撤销 ×2 block (count 10/blocks 9) + links restored; click 开始 → 10 entries/current 0 with 9 gray futures + initial board + undo disabled; new fill → 2 entries, future gone', errs)
  }

  // ---- unified history @420: timeline + shared 撤销 fit without overflow ----
  {
    const errs = []
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8')
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const tb = fig.querySelector('[data-sb-toolbar]');
      const undo = fig.querySelector('[data-sb-undo]');
      const bar = fig.querySelector('[data-sb-history]');
      const tabsRow = tb ? (tb.querySelector('[data-sb-toolbar-info]') || tb.querySelector('[data-sb-tabs]')) : null;
      const infoRow = tb ? (tb.querySelector('[data-sb-toolbar-info]') || tb.querySelector('[data-sb-tabs]')) : null;
      const fb = fig.querySelector('[data-sb-tag-feedback]');
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const older = bar ? bar.querySelector('[data-sb-history-older]') : null;
      return {
        undo: undo ? { label: undo.textContent, disabled: undo.disabled, key: undo.getAttribute('aria-keyshortcuts') } : null,
        bar: bar ? {
          count: Number(bar.getAttribute('data-sb-history-count')), steps: Number(bar.getAttribute('data-sb-history-steps')), blocks: Number(bar.getAttribute('data-sb-history-blocks')),
          current: Number(bar.getAttribute('data-sb-history-current')), expanded: bar.getAttribute('data-sb-history-expanded') === 'true',
          nodes: nodes.length, labels: nodes.map((n) => n.getAttribute('data-sb-history-label')),
          currentLabel: (() => { const el = nodes.find((n) => n.getAttribute('data-sb-history-current') === 'true'); return el ? el.getAttribute('data-sb-history-label') : null })(),
          older: older ? older.textContent : null, overflow: Math.max(0, bar.scrollWidth - bar.clientWidth), w: Math.round(bar.getBoundingClientRect().width),
        } : null,
        values: svg.querySelectorAll('text[data-sb-value]').length,
        r4c8: (() => { const el = svg.querySelector('text[data-sb-value="r4c8"]'); return el ? el.textContent : null })(),
        figureOverflow: Math.max(0, fig.scrollWidth - fig.clientWidth),
        bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        figW: Math.round(fig.getBoundingClientRect().width),
        infoOverflow: infoRow ? Math.max(0, infoRow.scrollWidth - infoRow.clientWidth) : 0,
        tabsOverflow: tabsRow ? Math.max(0, tabsRow.scrollWidth - tabsRow.clientWidth) : 0,
        svgW: Math.round(svg.getBoundingClientRect().width),
        fb: fb ? fb.textContent : '',
        hasAssume: Boolean(fig.querySelector('[data-sb-assume-toggle]')),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 420)')
    await sleep2(260)
    await clickCell('r4c8')
    const base = await probe()
    await pressKey('q'); await pressKey('8'); await sleep2(300)
    const one = await probe()
    await pressKey('z'); await sleep2(300)
    const back = await probe()
    classicAssert(errs, rendered && rendered.ok && base.hasAssume === false && base.undo && base.undo.disabled === true && base.bar === null && /^撤销/.test(one.undo.label), '420: no 假设 button; shared 撤销 in info row; timeline appears after first fill; got ' + JSON.stringify({ assume: base.hasAssume, undo: one.undo }))
    classicAssert(errs, one.r4c8 === '8' && one.values === 31 && one.bar && one.bar.count === 2 && one.bar.steps === 1 && one.bar.blocks === 2 && one.bar.current === 1 && one.bar.nodes === 2 && JSON.stringify(one.bar.labels) === JSON.stringify(['开始', '填 r4c8=8']) && one.bar.older === null && one.bar.overflow === 0 && one.bar.w <= one.figW && one.figureOverflow === 0 && one.bodyOverflow === 0 && one.infoOverflow === 0 && one.tabsOverflow === 0 && one.undo.disabled === false, '420 timeline + shared 撤销 fit: 1 步 / 2 blocks visible (开始 + 填 r4c8=8), no overflow, board size stable; got ' + JSON.stringify({ bar: one.bar, fig: one.figW, ov: [one.figureOverflow, one.bodyOverflow, one.infoOverflow, one.tabsOverflow] }))
    classicAssert(errs, back.r4c8 === null && back.values === 30 && back.bar.count === 3 && back.bar.steps === 2 && back.bar.blocks === 3 && back.bar.current === 2 && back.bar.nodes === 3 && JSON.stringify(back.bar.labels) === JSON.stringify(['开始', '填 r4c8=8', '撤销：填 r4c8=8']) && back.bar.currentLabel === '撤销：填 r4c8=8' && back.bar.overflow === 0 && back.bar.w <= back.figW && back.undo.disabled === true && /已撤销：填 r4c8=8/.test(back.fb), '420 shared 撤销 = recorded undo: appends 撤销：填 r4c8=8, board back to 开始 (values 30), undo disabled (nothing left), 3 blocks fit without overflow; got ' + JSON.stringify({ r4c8: back.r4c8, bar: back.bar, undo: back.undo, fb: back.fb }))
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-history-420.png')))
    add('classic 统一历史 @420: 无假设按钮；共享撤销在信息行；时间轴（近期 3 块）换行不溢出；撤销 = 追加「撤销：填 r4c8=8」记录并回到开始，随后按钮禁用；盘面/信息行/tabs 无溢出', errs.length === 0, '420: fill → 2 blocks (开始/填 r4c8=8); Z → 3 blocks (开始/填/撤销：填 r4c8=8), values 30, undo disabled, no overflow', errs)
  }

  // ---- classic contradiction auto-red: empty cells with zero legal digits are automatically red (pure red frame + soft fill, no wording) ----
  {
    const errs = []
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'mefr-nocand-c011a802.json'), 'utf8')
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure'); if (!fig) return { error: 'no figure' };
      const svg = fig.querySelector('svg[data-sb-svg]');
      const attr = (el, a) => el ? el.getAttribute(a) : null;
      const all = (sel) => Array.from(fig.querySelectorAll(sel));
      const tagEl = fig.querySelector('[data-sb-tag-value]');
      const bar = fig.querySelector('[data-sb-history]');
      const undo = fig.querySelector('[data-sb-undo]');
      return {
        red: all('path[data-sb-contradiction]').map((el) => ({ cell: attr(el, 'data-sb-contradiction-cell'), kind: attr(el, 'data-sb-contradiction'), fill: attr(el, 'fill'), stroke: attr(el, 'stroke'), sw: attr(el, 'stroke-width') })),
        labels: all('[data-sb-contradiction-label]').length, badges: all('[data-sb-contradiction-badge]').length, textNodes: all('[data-sb-contradiction-text]').length,
        svgText: svg ? svg.textContent : '',
        values: all('[data-sb-value]').length, candidates: all('text[data-sb-candidate]').length,
        toolbar: Boolean(fig.querySelector('[data-sb-toolbar]')), tag: tagEl ? tagEl.textContent : null, edited: Boolean(fig.querySelector('[data-sb-edited]')),
        history: bar ? { count: Number(attr(bar, 'data-sb-history-count')), current: Number(attr(bar, 'data-sb-history-current')), labels: Array.from(bar.querySelectorAll('[data-sb-history-node]')).map((el) => attr(el, 'data-sb-history-label')) } : null,
        undoDisabled: undo ? undo.disabled : null,
        figureOverflow: Math.max(0, fig.scrollWidth - fig.clientWidth), bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(280)
    const init = await probe()
    classicAssert(errs, rendered && rendered.ok && init.red && init.red.length === 2 && JSON.stringify(init.red.map((r) => [r.cell, r.kind]).sort()) === JSON.stringify([['r8c8', 'no-candidates'], ['r9c3', 'no-candidates']]) && init.red.every((r) => r.fill === 'rgba(220,38,38,.16)' && r.stroke === '#dc2626' && r.sw === '3.2'), 'c011a802 自动标红 2 格（r8c8、r9c3）：纯红框 + 淡红底（亮色 #dc2626 / rgba(220,38,38,.16)），got ' + JSON.stringify(init && init.red))
    classicAssert(errs, init.labels === 0 && init.badges === 0 && init.textNodes === 0 && !init.svgText.includes('无候选'), '红格不带「无候选」文字/徽标（UI 自己说话），got ' + JSON.stringify({ labels: init.labels, badges: init.badges, text: init.textNodes }))
    classicAssert(errs, init.values === 69 && init.candidates === 22 && init.edited === false && init.figureOverflow === 0 && init.bodyOverflow === 0, '红格直接随盘面渲染（无需任何操作）；69 填数/22 候选仍正常渲染；无溢出；got ' + JSON.stringify({ v: init.values, c: init.candidates, ov: [init.figureOverflow, init.bodyOverflow] }))
    classicAssert(errs, init.red.every((r) => r.cell !== 'r2c8' && r.cell !== 'r9c9'), '只有无合法候选的格标红；有候选/仅未标候选的合法格不标红')
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-nocand-760.png')))
    // dynamic: clearing the peer fill frees the dead cell → red disappears; recorded 撤销 restores value and red
    const dynSpec = { id: 'Mefr', variant: 'classic', title: 'Mefr · 矛盾自动标红动态', givens: { r1c1: 1, r1c2: 2, r1c3: 3, r1c4: 4, r1c5: 5, r1c6: 6, r1c7: 7, r1c8: 8 }, values: { r2c9: 9 } }
    const dynRendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(JSON.stringify(dynSpec)) + ', 760)')
    await sleep2(260)
    const d0 = await probe()
    classicAssert(errs, dynRendered && dynRendered.ok && d0.red.length === 1 && d0.red[0].cell === 'r1c9' && d0.red[0].kind === 'no-candidates' && d0.values === 9, '动态盘：r1c9（行 1–8、列/宫有 9）自动红一格；got ' + JSON.stringify({ red: d0.red, v: d0.values }))
    await clickCell('r2c9')
    await pressKey('q'); await pressKey('0'); await sleep2(300)
    const d1 = await probe()
    classicAssert(errs, d1.red.length === 0 && d1.values === 8 && d1.tag !== d0.tag && d1.history && d1.history.count === 2 && d1.history.current === 1 && /^清除 r2c9$/.test(d1.history.labels[1] || ''), '清除 r2c9 → r1c9 有合法 9：红格自动消失（红标本身不产生历史/不改 tag，只有填数清除那一步进时间轴）；got ' + JSON.stringify({ red: d1.red, v: d1.values, h: d1.history, tag: d1.tag }))
    await pressKey('z'); await sleep2(300)
    const d2 = await probe()
    classicAssert(errs, d2.red.length === 1 && d2.red[0].cell === 'r1c9' && d2.values === 9 && d2.tag === d0.tag && d2.history && d2.history.count === 3 && d2.history.current === 2 && d2.history.labels.includes('撤销：清除 r2c9') && d2.undoDisabled === true && d2.figureOverflow === 0 && d2.bodyOverflow === 0, '共享撤销=记录撤销：追加「撤销：清除 r2c9」并恢复 r2c9=9 与红格 r1c9（tag 回到原值；无剩余可撤销）；got ' + JSON.stringify({ red: d2.red, v: d2.values, h: d2.history, tag: d2.tag, undo: d2.undoDisabled }))
    add('classic 无合法候选自动标红: c011a802 的 r8c8/r9c3 静息态自动红框+淡红底（纯红色，无「无候选」文字/徽标）；仅无合法可填数字的空格标红（合法但未标候选不误红）；派生视图不进快照/历史；清值/撤销动态更新', errs.length === 0, 'c011a802: 2 red cells r8c8/r9c3 (#dc2626 frame + rgba(220,38,38,.16) fill), no label/badge/text, 69 values/22 candidates intact, no toolbar needed; dynamic r1c9 red → clear r2c9 → red gone, history node 清除 r2c9 → Z recorded 撤销：清除 r2c9 → red + tag back, undo disabled', errs)
  }

  // ---- numeric keys inside every tool: each option button responds to 1–9 (order) / 0 (clear) ----
  {
    const errs = []
    const numText = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8')
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const tb = fig ? fig.querySelector('[data-sb-toolbar]') : null;
      const attr = (el, a) => el ? el.getAttribute(a) : null;
      const opts = (sel) => tb ? Array.from(tb.querySelectorAll(sel)) : [];
      const activeEl = fig ? fig.querySelector('[data-sb-tool][aria-pressed="true"]') : null;
      return {
        activeTab: activeEl ? attr(activeEl, 'data-sb-tool') : null,
        tabs: fig ? Array.from(fig.querySelectorAll('[data-sb-tool]')).map((el) => attr(el, 'data-sb-tool')) : [],
        color: Object.fromEntries(opts('[data-sb-option^="color:"]').map((el) => [attr(el, 'data-sb-option'), attr(el, 'aria-pressed')])),
        candColorPressed: (() => { const el = tb ? tb.querySelector('[data-sb-option="candcolor:green"]') : null; return el ? attr(el, 'aria-pressed') : null })(),
        candBoxes: fig ? Array.from(fig.querySelectorAll('[data-sb-cand-box]')).map((el) => attr(el, 'data-sb-cand-box') + ':' + attr(el, 'data-sb-cand-box-color')) : [],
        linkKinds: tb ? Object.fromEntries(Array.from(tb.querySelectorAll('[data-sb-option^="linkkind:"]')).map((el) => [attr(el, 'data-sb-option'), attr(el, 'aria-pressed')])) : {},
        linkHide: (() => { const el = tb ? tb.querySelector('[data-sb-option="link:hide"]') : null; return el ? { label: el.textContent.trim(), pressed: attr(el, 'aria-pressed') } : null })(),
        links: fig ? fig.querySelectorAll('[data-sb-link]').length : 0,
        twoActive: fig ? Array.from(fig.querySelectorAll('[data-sb-two-active="true"]')).map((el) => attr(el, 'data-sb-two-preset')) : [],
        twoPressed: fig ? Array.from(fig.querySelectorAll('[data-sb-option^="two:pair:"]')).map((el) => attr(el, 'aria-pressed')) : [],
        alsPressed: fig ? Object.fromEntries(Array.from(fig.querySelectorAll('[data-sb-option^="als:"]')).map((el) => [attr(el, 'data-sb-option'), attr(el, 'aria-pressed')])) : {},
        alsHideLabel: (() => { const el = fig ? fig.querySelector('[data-sb-option="als:hide"]') : null; return el ? el.textContent.trim() : null })(),
        groups: fig ? fig.querySelectorAll('[data-sb-als-group]').length : 0,
        borders: fig ? fig.querySelectorAll('[data-sb-border]').length : 0,
        edited: fig ? Boolean(fig.querySelector('[data-sb-edited]')) : false,
        fb: fig && fig.querySelector('[data-sb-tag-feedback]') ? fig.querySelector('[data-sb-tag-feedback]').textContent : '',
        hl3: (() => { const el = fig ? fig.querySelector('[data-sb-option="highlight:3"]') : null; return el ? attr(el, 'aria-pressed') : null })(),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(numText) + ', 760)')
    await sleep2(240)
    await clickCell('r4c8')
    // 高亮 H: 3 toggles the digit-3 highlight like clicking option highlight:3
    await pressKey('r')
    await pressKey('3')
    const hlOn = await probe()
    await pressKey('3')
    const hlOff = await probe()
    classicAssert(errs, rendered && rendered.ok && hlOn.activeTab === 'highlight' && hlOn.hl3 === 'true' && hlOff.hl3 !== 'true', '高亮 R + 3: digit key toggles highlight:3 (same as clicking it), got ' + JSON.stringify({ on: hlOn && hlOn.hl3, off: hlOff && hlOff.hl3 }))
    // 着色 E: 1..9 pick swatches (b..l), 0 = 无色
    await pressKey('e')
    await pressKey('1')
    const c1 = await probe()
    await pressKey('9')
    const c9 = await probe()
    await pressKey('0')
    const c0 = await probe()
    classicAssert(errs, c1.activeTab === 'color' && c1.color['color:b'] === 'true' && Object.entries(c1.color).filter(([k, v]) => k !== 'color:clear' && v === 'true').length === 1, '着色 E + 1: selects first swatch color:b, got ' + JSON.stringify(c1.color))
    classicAssert(errs, c9.color['color:l'] === 'true' && c9.color['color:b'] !== 'true', '着色 E + 9: selects ninth swatch color:l, got ' + JSON.stringify(c9.color))
    classicAssert(errs, Object.entries(c0.color).filter(([k, v]) => k !== 'color:clear' && v === 'true').length === 0, '着色 E + 0: 无色 clears the fill (no swatch pressed), got ' + JSON.stringify(c0.color))
    // 候选色 K: 3 picks green brush, click r4c8:1 → green box; 0 clears candidate colours
    await pressKey('s')
    await pressKey('3')
    const k3 = await probe()
    await clickSel('[data-sb-candidate-hit="r4c8:1"]', 'figure')
    const kBox = await probe()
    await pressKey('0')
    const k0 = await probe()
    classicAssert(errs, k3.activeTab === 'candcolor' && k3.candColorPressed === 'true', '候选色 S + 3: selects green brush, got ' + JSON.stringify({ tab: k3.activeTab, green: k3.candColorPressed }))
    classicAssert(errs, kBox.candBoxes.includes('r4c8:1:green'), '候选色 K: clicking r4c8:1 with green brush paints a green cand box, got ' + JSON.stringify(kBox.candBoxes))
    classicAssert(errs, k0.candBoxes.length === 0 && /已清除 1 个候选色/.test(k0.fb || ''), '候选色 K + 0: 清除 removes the green cand colour, got ' + JSON.stringify({ boxes: k0.candBoxes, fb: k0.fb }))
    // 链 L: 1/2/3 pick strong/weak/auto, 4 hide/show, 5 undo, 6 clear
    await pressKey('a')
    await pressKey('1')
    const l1 = await probe()
    await pressKey('2')
    const l2 = await probe()
    await pressKey('3')
    const l3 = await probe()
    classicAssert(errs, l1.activeTab === 'link' && l1.linkKinds['linkkind:strong'] === 'true' && l2.linkKinds['linkkind:weak'] === 'true' && l3.linkKinds['linkkind:auto'] === 'true', '链 A: 1/2/3 select 强链/弱链/自动, got ' + JSON.stringify({ l1: l1.linkKinds, l2: l2.linkKinds, l3: l3.linkKinds }))
    await clickSel('[data-sb-candidate-hit="r4c8:1"]', 'figure')
    await clickSel('[data-sb-candidate-hit="r4c8:8"]', 'figure')
    const linkAdded = await probe()
    await pressKey('4')
    const linkHidden = await probe()
    await pressKey('4')
    const linkShown = await probe()
    await pressKey('5')
    const linkCleared = await probe()
    await pressKey('6')
    const linkUndo6 = await probe()
    await pressKey('5')
    const linkClearedAgain = await probe()
    await pressKey('z')
    const linkRestored = await probe()
    await pressKey('5')
    const linkCleared2 = await probe()
    classicAssert(errs, linkAdded.links === 1 && linkHidden.links === 0 && linkHidden.linkHide.label === '显示' && linkHidden.linkHide.pressed === 'true' && linkShown.links === 1 && linkShown.linkHide.label === '隐藏', '链 L + 4: hides/shows the link (label 显示 pressed ↔ 隐藏), got ' + JSON.stringify({ added: linkAdded.links, hidden: linkHidden.links, label: linkHidden.linkHide, shown: linkShown.links }))
    classicAssert(errs, linkCleared.links === 0 && /已清除全部链/.test(linkCleared.fb || '') && linkUndo6.links === 1 && /已撤销：清除全部链/.test(linkUndo6.fb || '') && linkClearedAgain.links === 0 && linkRestored.links === 1 && linkCleared2.links === 0, '链 L + 5 清除 clears all links; 数字键 6 = 链 撤销 restores the just-cleared link (records 撤销：清除全部链); 5 clears again; shared Z restores; 5 clears again, got ' + JSON.stringify({ cleared: linkCleared.links, undo6: linkUndo6.links, undo6fb: linkUndo6.fb, again: linkClearedAgain.links, restored: linkRestored.links, again2: linkCleared2.links }))
    // 双色 D: 1/2/3 pick 夜航蓝/亮黄, 深绿/亮绿, 紫/亮粉
    await pressKey('d')
    await pressKey('1')
    const t1 = await probe()
    await pressKey('2')
    const t2 = await probe()
    await pressKey('3')
    const t3 = await probe()
    classicAssert(errs, t1.activeTab === 'two' && JSON.stringify(t1.twoActive) === JSON.stringify(['navy-yellow']) && JSON.stringify(t2.twoActive) === JSON.stringify(['pine-pink']) && JSON.stringify(t3.twoActive) === JSON.stringify(['plum-green']), '双色 T: 1/2/3 select 夜航蓝亮黄/深绿亮绿/紫亮粉/中国红晴空蓝 pairs, got ' + JSON.stringify({ t1: t1.twoActive, t2: t2.twoActive, t3: t3.twoActive }))
    // ALS F: 3 toggles B group, 1 hides/shows all, 9 clears only the ALS notation
    await pressKey('f')
    await pressKey('3')
    const a3 = await probe()
    await pressKey('3')
    const a3b = await probe()
    await pressKey('1')
    const a1 = await probe()
    await pressKey('1')
    const a1b = await probe()
    await pressKey('9')
    await sleep2(140)
    const a9 = await probe()
    classicAssert(errs, a3.activeTab === 'als' && a3.alsPressed['als:B'] === 'false' && a3.groups === 10 && a3b.groups === 16, 'ALS F + 3: toggles B group (16 → 10 groups → 16), got ' + JSON.stringify({ a3: a3.groups, b: a3.alsPressed['als:B'], back: a3b.groups }))
    classicAssert(errs, a1.groups === 0 && a1.alsHideLabel === '显示' && a1.alsPressed['als:hide'] === 'true' && a1b.groups === 16 && a1b.alsHideLabel === '隐藏', 'ALS F + 1: 隐藏/显示 all marks (0 groups, 显示 pressed → 16), got ' + JSON.stringify({ hidden: a1.groups, label: a1.alsHideLabel, shown: a1b.groups }))
    classicAssert(errs, a9.groups === 0 && a9.tabs.includes('als') && a9.tabs.length === 8 && a9.activeTab === 'als' && a9.alsPressed['als:group:A'] !== undefined && a9.alsPressed['als:generate'] !== undefined && a9.edited === true, 'ALS A + 9: 清除 removes only ALS notation; classic stays on ALS as builder (8 tabs, 6 builder options), 已改 true, got ' + JSON.stringify({ groups: a9.groups, tabs: a9.tabs, active: a9.activeTab, opts: Object.keys(a9.alsPressed), edited: a9.edited }))
    // 边界 T (MaEw): 1/2/3/4 toggle 上/右/下/左; 5 is ignored
    const maewText = fs.readFileSync(path.join(PLUGIN_ROOT, 'examples', 'hint-H.json'), 'utf8')
    await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(maewText) + ', 760)')
    await sleep2(260)
    await clickCell('r5c5')
    const bBase = await probe()
    await pressKey('t')
    await pressKey('1')
    const b1 = await probe()
    await pressKey('1')
    const b1b = await probe()
    await pressKey('2')
    await pressKey('3')
    await pressKey('4')
    const b4 = await probe()
    await pressKey('5')
    const b5 = await probe()
    classicAssert(errs, b1.activeTab === 'border' && b1.borders === bBase.borders + 1 && b1b.borders === bBase.borders, '边界 T + 1: toggles the up edge on/off, got ' + JSON.stringify({ base: bBase.borders, on: b1.borders, off: b1b.borders }))
    classicAssert(errs, b4.borders === bBase.borders + 3 && b5.borders === b4.borders, '边界 T + 2/3/4: add right/down/left edges; 5 ignored, got ' + JSON.stringify({ four: b4.borders, five: b5.borders }))
    add('classic 数字键工具响应: 高亮 R(1–9) / 着色 E(1–9, 0 无色) / 候选色 S(1–9, 0 清除) / 链 A(1–3 类型, 4 隐藏, 5 清除) / 双色 D(1–3 颜色对) / ALS F(1 隐藏 3 组 9 清除) / 边界 T(1–4 方向) 都按按钮顺序响应', errs.length === 0, 'highlight:3; color b/l/clear; K green box→clear; link 1/2/3 + hide + clear 5 + undo 6 + shared Z undo; two pair 1/2/3; ALS B off/on, hide/show, 9 clear→builder; border 1 toggles, 2/3/4 add, 5 ignored', errs)
  }

  // ---- 自动1 (auto single): quick toggle after 双值; fills cells with exactly 1 candidate, cascades; N key ----
  {
    const errs = []
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8')
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const tb = fig.querySelector('[data-sb-toolbar]');
      const autoEl = fig.querySelector('[data-sb-autosingle-toggle]');
      const keyEl = autoEl ? autoEl.querySelector('[data-sb-quick-key]') : null;
      const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null };
      const cands = (cell) => [...svg.querySelectorAll('text[data-sb-candidate]')].map((e) => e.getAttribute('data-sb-candidate')).filter((x) => x.indexOf(cell + ':') === 0).map((x) => x.slice(cell.length + 1)).sort().join(',');
      const fb = fig.querySelector('[data-sb-tag-feedback]');
      const infoRow = tb ? (tb.querySelector('[data-sb-toolbar-info]') || tb.querySelector('[data-sb-tabs]')) : null;
      return {
        auto: autoEl ? { pressed: autoEl.getAttribute('aria-pressed'), state: autoEl.getAttribute('data-sb-autosingle'), key: keyEl ? keyEl.getAttribute('data-sb-quick-key') : null, shortcuts: autoEl.getAttribute('aria-keyshortcuts') } : null,
        afterBi: Boolean(autoEl && fig.querySelector('[data-sb-bilocal-toggle]') && fig.querySelector('[data-sb-bilocal-toggle]').nextElementSibling === autoEl),
        beforeMulti: Boolean(autoEl && fig.querySelector('[data-sb-multi-toggle]') && autoEl.nextElementSibling === fig.querySelector('[data-sb-multi-toggle]')),
        r1c4: val('r1c4'), r2c5: val('r2c5'), r4c6: val('r4c6'),
        r1c4c: cands('r1c4'), r2c5c: cands('r2c5'), r4c6c: cands('r4c6'),
        values: svg.querySelectorAll('text[data-sb-value]').length,
        tag: fig.querySelector('[data-sb-tag-value]') ? fig.querySelector('[data-sb-tag-value]').textContent : null,
        edited: Boolean(fig.querySelector('[data-sb-edited]')),
        fb: fb ? fb.textContent : '',
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(260)
    await clickCell('r4c8')
    await clickCell('r1c4')
    const before = await probe()
    classicAssert(errs, rendered && rendered.ok && before.r1c4c === '3,6' && before.auto && before.auto.state === 'false' && before.auto.pressed === 'false' && before.auto.key === 'C' && before.auto.shortcuts === 'C', '自动1 initial: r1c4 has 2 candidates, toggle off with N key badge; got ' + JSON.stringify({ c: before.r1c4c, auto: before.auto }))
    classicAssert(errs, before.afterBi && before.beforeMulti, '自动1 sits immediately after 双值 and before 多选')
    // leave r1c4 with a single candidate 6 while 自动1 is OFF → no fill
    await pressKey('w'); await sleep2(120) // default 高亮 → 候选
    await clickSel('[data-sb-option="candidate:3"]', 'figure')
    await sleep2(200)
    const oneCand = await probe()
    classicAssert(errs, oneCand.r1c4c === '6' && oneCand.r1c4 === null && oneCand.auto.state === 'false', '自动1 off: a single-candidate cell is NOT auto-filled, got ' + JSON.stringify({ c: oneCand.r1c4c, v: oneCand.r1c4 }))
    // C turns it on → fills r1c4=6 immediately
    await pressKey('c')
    await sleep2(360)
    const on = await probe()
    classicAssert(errs, on.auto.pressed === 'true' && on.auto.state === 'true' && on.r1c4 === '6' && on.r1c4c === '' && on.values === 31 && on.edited === true && /自动1 已开启/.test(on.fb) && /r1c4=6/.test(on.fb), '自动1 on (N): fills r1c4=6 at once, feedback names it; edited true, got ' + JSON.stringify({ auto: on.auto, r1c4: on.r1c4, c: on.r1c4c, v: on.values, fb: on.fb }))
    // reactive: in 候选 mode, r2c5 [5,9] → remove 5 → single 9 → auto-fills 9 (and cascades)
    await clickCell('r2c5')
    await clickSel('[data-sb-option="candidate:5"]', 'figure')
    await sleep2(420)
    const reactive = await probe()
    classicAssert(errs, reactive.r2c5 === '9' && reactive.r2c5c === '' && reactive.values > 31 && /自动1：填入/.test(reactive.fb) && /r2c5=9/.test(reactive.fb), '自动1 reactive: removing candidate 5 from r2c5 auto-fills r2c5=9 and cascades, got ' + JSON.stringify({ r2c5: reactive.r2c5, c: reactive.r2c5c, v: reactive.values, fb: reactive.fb }))
    // C turns it OFF → a single candidate stays unfilled
    await pressKey('c')
    await sleep2(200)
    const off = await probe()
    await clickCell('r4c6')
    await clickSel('[data-sb-option="candidate:1"]', 'figure')
    await sleep2(260)
    const offSingle = await probe()
    classicAssert(errs, off.auto.pressed === 'false' && /已关闭自动1/.test(off.fb) && offSingle.r4c6 === null && offSingle.r4c6c === '7', '自动1 off (C): single-candidate r4c6 [7] is left alone, got ' + JSON.stringify({ auto: off.auto, r4c6: offSingle.r4c6, c: offSingle.r4c6c }))
    // C on again → fills r4c6=7
    await pressKey('c')
    await sleep2(360)
    const refill = await probe()
    classicAssert(errs, refill.auto.pressed === 'true' && refill.r4c6 === '7' && refill.r4c6c === '' && /自动1 已开启：填入/.test(refill.fb) && /r4c6=7/.test(refill.fb), '自动1 on again: fills r4c6=7 (and any other singles that accumulated), got ' + JSON.stringify({ auto: refill.auto, r4c6: refill.r4c6, fb: refill.fb }))
    // 重做 (two-step) turns 自动1 off and restarts the puzzle at 题目最初: only the
    // 23 givens, 0 candidates (snapshot base values/candidates/ALS are discarded).
    await clickSel('[data-sb-reset]', 'figure')
    await sleep2(420)
    let reset0 = await probe()
    if (!reset0.auto) { await clickCell('r4c8'); await sleep2(180); reset0 = await probe() }
    classicAssert(errs, reset0.auto && reset0.auto.state === 'false' && reset0.auto.pressed === 'false' && reset0.r1c4 === null && reset0.r1c4c === '' && reset0.r2c5 === null && reset0.r4c6 === null && reset0.values === 23 && reset0.edited === false && reset0.tag === '@Mefr#f66219f4' && /已重做/.test(reset0.fb || '') && /重启/.test(reset0.fb || ''), '重做 = 题目最初: 自动1 off, 23 givens only, 0 candidates (r1c4 candidates gone), edited false, bare tag @Mefr#f66219f4; got ' + JSON.stringify({ auto: reset0.auto, r1c4: [reset0.r1c4, reset0.r1c4c], v: reset0.values, edited: reset0.edited, tag: reset0.tag, fb: reset0.fb }))
    add('classic 自动1: 双值旁「自动1」按钮(快捷键 C) — 单元格剩余候选恰 1 个就自动填入，连续推导；关掉不填；重做 = 题目最初（自动1 熄灭、只剩 23 给定/0 候选）；不动假设', errs.length === 0, 'toggle after 双值 before 多选 (C badge); off leaves single r1c4 [6]; C on → r1c4=6; remove cand 5 from r2c5 → auto r2c5=9 + cascade; N off leaves r4c6 [7]; N on → r4c6=7; reset → 23 givens, 0 candidates, off, @Mefr#f66219f4', errs)
  }

  // ---- 自动1 hidden singles: digits with only ONE legal marked position left in a box / row / column are filled too ----
  {
    const errs = []
    const spec = {
      id: 'Mefr', variant: 'classic', title: 'Mefr · 自动1 区块唯一位置', givens: {}, values: {},
      candidates: {
        r1c1: [8, 9], r1c2: [7, 8], r1c3: [7, 8],
        r5c5: [1, 2], r5c8: [1, 2], r8c5: [1, 2], r8c8: [1, 2],
      },
    }
    const text = JSON.stringify(spec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const autoEl = fig.querySelector('[data-sb-autosingle-toggle]');
      const bar = fig.querySelector('[data-sb-history]');
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const fb = fig.querySelector('[data-sb-tag-feedback]');
      const attr = (el, a) => el ? el.getAttribute(a) : null;
      const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null };
      return {
        auto: autoEl ? { state: attr(autoEl, 'data-sb-autosingle'), pressed: attr(autoEl, 'aria-pressed') } : null,
        values: svg.querySelectorAll('text[data-sb-value]').length,
        candidates: svg.querySelectorAll('text[data-sb-candidate]').length,
        red: svg.querySelectorAll('[data-sb-contradiction]').length,
        v: { r1c1: val('r1c1'), r1c2: val('r1c2'), r1c3: val('r1c3'), r5c5: val('r5c5'), r5c8: val('r5c8'), r8c5: val('r8c5'), r8c8: val('r8c8'), r2c2: val('r2c2') },
        bar: bar ? {
          count: Number(attr(bar, 'data-sb-history-count')), current: Number(attr(bar, 'data-sb-history-current')),
          labels: nodes.map((n) => attr(n, 'data-sb-history-label')),
          currentLabel: (() => { const el = nodes.find((n) => attr(n, 'data-sb-history-current') === 'true'); return el ? attr(el, 'data-sb-history-label') : null })(),
        } : null,
        undoDisabled: (() => { const b = fig.querySelector('[data-sb-undo]'); return b ? b.disabled : null })(),
        edited: Boolean(fig.querySelector('[data-sb-edited]')),
        fb: fb ? fb.textContent : '',
        overflow: Math.max(0, fig.scrollWidth - fig.clientWidth), bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(260)
    await clickCell('r1c1')
    const before = await probe()
    classicAssert(errs, rendered && rendered.ok && before.auto && before.auto.state === 'false' && before.values === 0 && before.candidates === 14 && before.bar === null && before.red === 0, 'hidden-single card: 7 cells × 2 candidate marks = 14 marks, no values, 自动1 off, no red; got ' + JSON.stringify({ v: before.values, c: before.candidates, auto: before.auto, bar: before.bar }))
    // N turns auto1 on: row hidden r1c1=9, col hidden r1c2=7, box hidden r5c5=1 + naked cascade → 7 fills
    await pressKey('c'); await sleep2(420)
    const on = await probe()
    classicAssert(errs, on.auto.state === 'true' && on.auto.pressed === 'true' && on.values === 7 && on.candidates === 0 && on.red === 0 && on.v.r1c1 === '9' && on.v.r1c2 === '7' && on.v.r1c3 === '8' && on.v.r5c5 === '1' && on.v.r5c8 === '2' && on.v.r8c5 === '2' && on.v.r8c8 === '1' && on.v.r2c2 === null && /自动1 已开启/.test(on.fb) && /r1c1=9/.test(on.fb) && /含 3 个区块唯一位置/.test(on.fb) && /同一宫\/行\/列只剩 1 格可填/.test(on.fb) && on.edited === true, '自动1 on: row-hidden r1c1=9, col-hidden r1c2=7, box-hidden r5c5=1 (+ naked r1c3=8/r5c8=2/r8c5=2/r8c8=1 = 7 fills), feedback notes 3 个区块唯一位置; got ' + JSON.stringify({ v: on.v, values: on.values, c: on.candidates, fb: on.fb }))
    classicAssert(errs, on.bar && on.bar.count === 2 && on.bar.current === 1 && on.bar.labels.length === 2 && /^自动1：填入 r1c1=9、r1c2=7、r1c3=8、r5c5=1 等共 7 格（含 3 个区块唯一位置/.test(on.bar.currentLabel || '') && on.undoDisabled === false, 'the auto1 batch (naked + hidden) is ONE timeline node; label notes 区块唯一位置; got ' + JSON.stringify(on.bar))
    // 撤销 (Z) = recorded undo: back to 14 candidates; auto1 stays on but does not immediately refill; undo node recorded
    await pressKey('z'); await sleep2(360)
    const undone = await probe()
    classicAssert(errs, undone.values === 0 && undone.candidates === 14 && undone.red === 0 && undone.v.r1c1 === null && undone.auto.state === 'true' && undone.bar && undone.bar.count === 3 && undone.bar.current === 2 && undone.bar.labels.includes('撤销：自动1：填入 r1c1=9、r1c2=7、r1c3=8、r5c5=1 等共 7 格（含 3 个区块唯一位置：同一宫/行/列只剩 1 格可填）') && undone.undoDisabled === true && /已撤销：自动1：填入/.test(undone.fb), 'Z 撤销 records 撤销：自动1：填入…（含区块唯一位置）and restores 14 candidate marks; auto1 stays on without immediately refilling; undo disabled (back to start); got ' + JSON.stringify({ bar: undone.bar, v: undone.values, c: undone.candidates, undo: undone.undoDisabled, fb: undone.fb }))
    classicAssert(errs, on.overflow === 0 && on.bodyOverflow === 0 && before.overflow === 0, 'hidden-single auto1 no overflow at 760')
    add('classic 自动1 区块唯一位置: 除单候选格外，经典盘同一宫/行/列里某数字只剩 1 个合法候选位置（hidden single）也自动填入；先单候选后区块唯一（行→列→宫）；由当前候选标记计算，冲突旧候选不计入；撤销/关闭/重做行为不变', errs.length === 0, 'synthetic 7-cell board: row r1c1=9, col r1c2=7, box r5c5=1 hidden + r1c3=8/r5c8=2/r8c5=2/r8c8=1 naked = 7 fills in one history node; feedback/label 含 3 个区块唯一位置; Z records 撤销：自动1… and restores 14 candidates, undo disabled; no overflow', errs)
  }

  // ---- 自动1 merged into the triggering task: fill + auto1 cascade = ONE timeline node; one 撤销 undoes both ----
  {
    const errs = []
    const spec = {
      id: 'Mefr', variant: 'classic', title: 'Mefr · 自动1 并入任务', givens: {}, values: {},
      candidates: { r1c1: [1, 2], r1c2: [1, 2], r2c1: [1, 2], r2c2: [1, 2] },
    }
    const text = JSON.stringify(spec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const autoEl = fig.querySelector('[data-sb-autosingle-toggle]');
      const bar = fig.querySelector('[data-sb-history]');
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const fb = fig.querySelector('[data-sb-tag-feedback]');
      const attr = (el, a) => el ? el.getAttribute(a) : null;
      const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null };
      return {
        auto: autoEl ? { state: attr(autoEl, 'data-sb-autosingle'), pressed: attr(autoEl, 'aria-pressed') } : null,
        values: svg.querySelectorAll('text[data-sb-value]').length,
        candidates: svg.querySelectorAll('text[data-sb-candidate]').length,
        red: svg.querySelectorAll('[data-sb-contradiction]').length,
        v: { r1c1: val('r1c1'), r1c2: val('r1c2'), r2c1: val('r2c1'), r2c2: val('r2c2') },
        bar: bar ? {
          count: Number(attr(bar, 'data-sb-history-count')), steps: Number(attr(bar, 'data-sb-history-steps')), current: Number(attr(bar, 'data-sb-history-current')),
          labels: nodes.map((n) => attr(n, 'data-sb-history-label')),
          kinds: nodes.map((n) => attr(n, 'data-sb-history-kind')),
          currentLabel: (() => { const el = nodes.find((n) => attr(n, 'data-sb-history-current') === 'true'); return el ? attr(el, 'data-sb-history-label') : null })(),
        } : null,
        undoDisabled: (() => { const b = fig.querySelector('[data-sb-undo]'); return b ? b.disabled : null })(),
        fb: fb ? fb.textContent : '',
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(260)
    await clickCell('r1c1')
    await pressKey('c'); await sleep2(320)
    const armed = await probe()
    classicAssert(errs, rendered && rendered.ok && armed.auto && armed.auto.state === 'true' && armed.values === 0 && armed.candidates === 8 && armed.bar === null && /自动1 已开启：当前没有可自动填入的格/.test(armed.fb), 'auto1 on, no singles/hidden yet: nothing filled, 8 candidate marks, no history node; got ' + JSON.stringify({ auto: armed.auto, v: armed.values, c: armed.candidates, bar: armed.bar, fb: armed.fb }))
    // manual fill r1c1=1 while auto1 is on → auto1 fills r1c2=2 as a CONSEQUENCE of the fill
    await pressKey('q'); await pressKey('1'); await sleep2(420)
    const merged = await probe()
    classicAssert(errs, merged.auto.state === 'true' && merged.values === 2 && merged.candidates === 0 && merged.v.r1c1 === '1' && merged.v.r1c2 === '2' && merged.v.r2c1 === null && merged.v.r2c2 === null && merged.red === 0 && /自动1：填入 r1c2=2；已并入「填 r1c1=1」任务（撤销一次整步回退）/.test(merged.fb), 'fill r1c1=1 + auto1 r1c2=2: feedback says the auto1 batch is merged into the 填 r1c1=1 task; got ' + JSON.stringify({ v: merged.v, values: merged.values, c: merged.candidates, fb: merged.fb }))
    classicAssert(errs, merged.bar && merged.bar.count === 2 && merged.bar.steps === 1 && merged.bar.current === 1 && JSON.stringify(merged.bar.labels) === JSON.stringify(['开始', '填 r1c1=1（自动1 1 格）']) && merged.bar.currentLabel === '填 r1c1=1（自动1 1 格）' && merged.undoDisabled === false, 'fill + auto1 = ONE timeline task/block: 填 r1c1=1（自动1 1 格）; no separate 自动1 node; got ' + JSON.stringify(merged.bar))
    // one 撤销 undoes the entire task (fill + auto1) and records 撤销：填 r1c1=1（自动1 1 格）
    await pressKey('z'); await sleep2(420)
    const undone = await probe()
    classicAssert(errs, undone.values === 0 && undone.candidates === 8 && undone.v.r1c1 === null && undone.v.r1c2 === null && undone.auto.state === 'true' && undone.red === 0 && undone.bar && undone.bar.count === 3 && undone.bar.current === 2 && JSON.stringify(undone.bar.labels) === JSON.stringify(['开始', '填 r1c1=1（自动1 1 格）', '撤销：填 r1c1=1（自动1 1 格）']) && undone.bar.currentLabel === '撤销：填 r1c1=1（自动1 1 格）' && undone.undoDisabled === true && /已撤销：填 r1c1=1（自动1 1 格）/.test(undone.fb) && /已记入时间轴/.test(undone.fb), 'ONE Z 撤销 undoes fill+auto1 together and records 撤销：填 r1c1=1（自动1 1 格）; 8 candidates restored, auto1 stays on without immediate refill, undo disabled (back to start); got ' + JSON.stringify({ bar: undone.bar, v: undone.v, c: undone.candidates, undo: undone.undoDisabled, fb: undone.fb }))
    add('classic 自动1 并入触发任务: 自动1 因某次手动操作触发时，其结果并入该操作的同一时间轴节点（如 填 r1c1=1（自动1 1 格）），不再单独多一个「自动1」块；一次撤销回退整步（填 + 自动1）；显式按 C 开启触发的自动1 仍单独成节点（见区块唯一位置用例）；旧记录不改写', errs.length === 0, '2×2 [1,2] board: auto1 on → nothing filled; fill r1c1=1 → auto1 r1c2=2 merged into ONE node 填 r1c1=1（自动1 1 格） (count 2/steps 1); feedback 已并入；Z once → 撤销：填 r1c1=1（自动1 1 格）, 8 candidates restored, undo disabled; no separate 自动1 node', errs)
  }

  // ---- 双值/双色 reactivity: fills (填数) and assumption fills update white boxes + strong nets ----
  {
    const errs = []
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, 'test', 'fixtures', 'mefr-whites-twonets.json'), 'utf8')
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const fb = fig.querySelector('[data-sb-tag-feedback]');
      const bi = fig.querySelector('[data-sb-bilocal-toggle]');
      const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null };
      return {
        bilocal: bi ? { pressed: bi.getAttribute('aria-pressed'), auto: bi.getAttribute('data-sb-bilocal-auto') } : null,
        blue: svg.querySelectorAll('text[data-sb-two-net="navy-yellow"]').length,
        green: svg.querySelectorAll('text[data-sb-two-net="pine-pink"]').length,
        whiteBoxes: svg.querySelectorAll('[data-sb-bilocal-box]').length,
        whiteGlyphs: svg.querySelectorAll('text[data-sb-bilocal]').length,
        staleWhiteR1c3: Boolean(svg.querySelector('[data-sb-bilocal-box="r1c3:9"]')),
        staleWhiteR4c2: Boolean(svg.querySelector('[data-sb-bilocal-box="r4c2:9"]')),
        values: svg.querySelectorAll('text[data-sb-value]').length,
        r4c3: val('r4c3'), r5c4: val('r5c4'),
        tag: fig.querySelector('[data-sb-tag-value]') ? fig.querySelector('[data-sb-tag-value]').textContent : null,
        edited: Boolean(fig.querySelector('[data-sb-edited]')),
        fb: fb ? fb.textContent : '',
        activeTab: (fig.querySelector('[data-sb-tool][aria-pressed="true"]') || {}).getAttribute ? fig.querySelector('[data-sb-tool][aria-pressed="true"]').getAttribute('data-sb-tool') : null,
        assumePressed: (fig.querySelector('[data-sb-assume-toggle]') || {}).getAttribute ? fig.querySelector('[data-sb-assume-toggle]').getAttribute('aria-pressed') : null,
      };
    })()`)
    // A stored 双值 auto-follow '0' from an older card must NOT disable auto-follow on a
    // board that already carries white boxes (board with whites counts as enabled).
    await evalAsync(cdp, `(() => { try { localStorage.setItem('sudoku-board:bilocal-auto:v1', '0'); localStorage.setItem('sudoku-board:two-hidden:v1', '[]'); } catch (e) {} return true })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(360)
    await clickCell('r4c3')
    await sleep2(200)
    const initial = await probe()
    classicAssert(errs, rendered && rendered.ok && initial.bilocal && initial.bilocal.auto === 'true' && initial.bilocal.pressed === 'true' && initial.values === 30 && initial.blue === 36 && initial.green === 10 && initial.whiteBoxes > 0 && initial.staleWhiteR1c3 && initial.staleWhiteR4c2 && initial.tag === '@Mefr#dca55633', 'whites-bearing board enables 双值 auto even after stored 0: 30 values, blue 36/green 10, whites incl r1c3:9/r4c2:9, got ' + JSON.stringify(initial))
    // 填数: fill r4c3=5 → candidates change → whites re-sync (stale r1c3:9/r4c2:9 removed) and 双色 nets recompute (blue 36→35, green 10→0)
    await pressKey('q')
    await pressKey('5')
    await sleep2(480)
    const afterFill = await probe()
    classicAssert(errs, afterFill.r4c3 === '5' && afterFill.values === 31 && afterFill.bilocal.auto === 'true' && !afterFill.staleWhiteR1c3 && !afterFill.staleWhiteR4c2 && afterFill.blue === 35 && afterFill.green === 0, '填数 responds in 双值+双色: fill r4c3=5 → white boxes re-synced (no stale r1c3:9/r4c2:9), blue net 36→35, green 10→0; got ' + JSON.stringify({ r4c3: afterFill.r4c3, v: afterFill.values, auto: afterFill.bilocal && afterFill.bilocal.auto, stale: [afterFill.staleWhiteR1c3, afterFill.staleWhiteR4c2], nets: [afterFill.blue, afterFill.green] }))
    // second 填数: fill r5c4=4 (the blue net start candidate) → blue net empties; shared Z undo restores it
    await clickCell('r5c4')
    await pressKey('q')
    await pressKey('4')
    await sleep2(480)
    const second = await probe()
    classicAssert(errs, second.r5c4 === '4' && second.values === 32 && second.blue === 0 && second.green === 0, 'second 填数 responds in 双色/双值: fill r5c4=4 removes the blue/orange start candidate → blue net 0, values 32, whites auto-synced; got ' + JSON.stringify({ r5c4: second.r5c4, v: second.values, nets: [second.blue, second.green], bilocal: second.bilocal }))
    await clickSel('[data-sb-undo]', 'figure')
    await sleep2(420)
    const rolled = await probe()
    classicAssert(errs, rolled.r5c4 === null && rolled.values === 31 && rolled.r4c3 === '5' && rolled.blue === 35 && rolled.green === 0 && rolled.bilocal && rolled.bilocal.auto === 'true' && rolled.bilocal.pressed === 'true', 'shared 撤销 restores the previous fill state (blue net 35 again, whites auto still on), got ' + JSON.stringify({ r5c4: rolled.r5c4, v: rolled.values, nets: [rolled.blue, rolled.green], bilocal: rolled.bilocal }))
    add('classic 双值/双色 respond to 填数 (2 fills) + shared undo: 有白框的盘自动跟随(即使旧偏好 0)；填 r4c3=5 重算白框(去 stale r1c3:9/r4c2:9)+双色网(蓝36→35/绿10→0)；再填 r5c4=4 使蓝网 0；共享撤销恢复 35', errs.length === 0, 'auto-follow true despite stored 0; fill r4c3=5 → stale whites removed, blue 35, green 0; fill r5c4=4 → blue 0, values 32; shared undo → blue 35, values 31, auto whites still on', errs)
  }

  // ---- 全标候选: candidate tool's 全标 button fills EVERY empty cell's full legal candidates ----
  {
    const errs = []
    const spec = { id: 'MfFill', variant: 'classic', title: '全标候选 test', givens: { r1c1: 5, r2c2: 3, r5c5: 7 } }
    const text = JSON.stringify(spec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const cands = [...svg.querySelectorAll('[data-sb-candidate]')].map((el) => el.getAttribute('data-sb-candidate'));
      const byCell = (cell) => cands.filter((id) => id.indexOf(cell + ':') === 0).map((id) => Number(id.split(':')[1])).sort((a, b) => a - b);
      const bar = fig.querySelector('[data-sb-history]');
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const fresh = nodes.find((n) => n.getAttribute('data-sb-history-current') === 'true');
      const fillBtn = fig.querySelector('[data-sb-option="candidate:fillAll"]');
      const sel = fig.querySelector('[data-sb-selected]');
      return {
        optionKeys: [...fig.querySelectorAll('[data-sb-option]')].map((el) => el.getAttribute('data-sb-option')),
        fillBtn: fillBtn ? { present: true, disabled: fillBtn.disabled, title: fillBtn.getAttribute('title') || '' } : null,
        candCount: cands.length,
        r1c2: byCell('r1c2'), r1c4: byCell('r1c4'), r2c1: byCell('r2c1'), r5c4: byCell('r5c4'),
        filledCands: cands.filter((id) => /^r1c1:|^r2c2:|^r5c5:/.test(id)),
        values: svg.querySelectorAll('text[data-sb-value]').length,
        tag: fig.querySelector('[data-sb-tag-value]') ? fig.querySelector('[data-sb-tag-value]').textContent : null,
        edited: Boolean(fig.querySelector('[data-sb-edited]')),
        fb: (fig.querySelector('[data-sb-tag-feedback]') || {}).textContent || '',
        selectedAttr: sel ? sel.getAttribute('data-sb-selection') : null,
        selectedText: sel ? sel.getAttribute('data-sb-selected') : null,
        selectedCount: sel ? sel.getAttribute('data-sb-selected-count') : null,
        bar: bar ? { count: Number(bar.getAttribute('data-sb-history-count')), current: Number(bar.getAttribute('data-sb-history-current')), labels: nodes.map((n) => n.getAttribute('data-sb-history-label')), currentLabel: fresh ? fresh.getAttribute('data-sb-history-label') : null } : null,
        undoDisabled: (fig.querySelector('[data-sb-undo]') || {}).disabled,
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(240)
    await clickCell('r1c2')
    await pressKey('w'); await sleep2(120) // default 高亮 → 候选 for 全标
    const before = await probe()
    const baseTag = before.tag
    classicAssert(errs, rendered && rendered.ok && before.optionKeys.length === 12 && before.optionKeys[9] === 'candidate:fillAll' && before.optionKeys[10] === 'candidate:clear' && before.optionKeys[11] === 'candidate:deleteOnly' && before.fillBtn && before.fillBtn.present && before.fillBtn.disabled === false && /全标候选/.test(before.fillBtn.title) && before.candCount === 0, '候选 tab shows 全标 between 1–9 and 清空 (+ 只删 toggle); enabled on an empty board; got ' + JSON.stringify({ opts: before.optionKeys, btn: before.fillBtn, c: before.candCount }))
    await clickSel('[data-sb-option="candidate:fillAll"]', 'figure')
    await sleep2(360)
    const filled = await probe()
    classicAssert(errs, filled.candCount === 644 && JSON.stringify(filled.r1c2) === JSON.stringify([1, 2, 4, 6, 7, 8, 9]) && JSON.stringify(filled.r1c4) === JSON.stringify([1, 2, 3, 4, 6, 7, 8, 9]) && JSON.stringify(filled.r2c1) === JSON.stringify([1, 2, 4, 6, 7, 8, 9]) && JSON.stringify(filled.r5c4) === JSON.stringify([1, 2, 3, 4, 5, 6, 8, 9]), '全标 fills all 644 legal candidates (78 empty cells): excludes row/col/box placed digits (r1c2 no 5/3; r5c4 no 7); got ' + JSON.stringify({ n: filled.candCount, r1c2: filled.r1c2, r1c4: filled.r1c4, r2c1: filled.r2c1, r5c4: filled.r5c4 }))
    classicAssert(errs, filled.filledCands.length === 0 && filled.values === 3, 'filled/given cells get no candidates; 3 givens unchanged, got ' + JSON.stringify({ bad: filled.filledCands, v: filled.values }))
    classicAssert(errs, filled.edited === true && filled.tag && filled.tag !== baseTag && /已全标候选：78 格 \/ 644 个候选（已排除同行\/列\/宫已填数字；覆盖原有候选）/.test(filled.fb) && filled.bar && filled.bar.count === 2 && filled.bar.current === 1 && filled.bar.labels[1] === '全标候选' && filled.bar.currentLabel === '全标候选' && filled.undoDisabled === false, '全标候选 is one history node: 78 格 / 644 候选; feedback/tag/edited; got ' + JSON.stringify({ fb: filled.fb, bar: filled.bar, edited: filled.edited, tag: filled.tag }))
    await pressKey('z')
    await sleep2(360)
    const undone = await probe()
    classicAssert(errs, undone.candCount === 0 && undone.values === 3 && undone.edited === false && undone.bar && undone.bar.count === 3 && undone.bar.current === 2 && JSON.stringify(undone.bar.labels) === JSON.stringify(['开始', '全标候选', '撤销：全标候选']) && undone.bar.currentLabel === '撤销：全标候选' && /已撤销：全标候选/.test(undone.fb) && undone.tag === baseTag, 'shared Z undo restores zero candidates + original tag, records 撤销：全标候选; got ' + JSON.stringify({ c: undone.candCount, bar: undone.bar, fb: undone.fb, tag: undone.tag }))
    add('classic 候选「全标」: 候选页签 1–9 与 清空 之间是「全标」— 给每个空格填上全部合法候选（经典盘排除同行/列/宫已填数字；覆盖旧候选）；78 空格 / 644 候选；一个时间轴节点「全标候选」，共享撤销恢复', errs.length === 0, '12 options (1–9, 全标, 清空, 只删); givens {r1c1:5,r2c2:3,r5c5:7}; click 全标 → 644 candidates/78 cells; r1c2 [1,2,4,6,7,8,9] (no 5/3), r1c4 8 cands, r5c4 no 7; filled cells none; feedback; history 全标候选; Z → 0 candidates, 撤销：全标候选, original tag', errs)
  }

  // ---- 候选「只删」开关: 1–9 only delete existing candidates; no add / no fill conversion ----
  {
    const errs = []
    const deleteSpec = {
      id: 'MfDel', variant: 'classic', title: '只删候选 test',
      givens: { r1c1: 5, r2c2: 3, r5c5: 7 },
      candidates: { r1c2: [1, 2, 4, 8], r1c3: [2, 4, 6], r2c1: [4, 6, 8], r2c3: [1, 4, 6] },
    }
    const deleteText = JSON.stringify(deleteSpec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const tb = fig.querySelector('[data-sb-toolbar]');
      const cands = (cell) => [...svg.querySelectorAll('text[data-sb-candidate]')].map((e) => e.getAttribute('data-sb-candidate')).filter((x) => x.indexOf(cell + ':') === 0).map((x) => Number(x.split(':')[1])).sort((a, b) => a - b);
      const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null; };
      const btn = (k) => tb ? tb.querySelector('[data-sb-option="' + k + '"]') : null;
      const bar = fig.querySelector('[data-sb-history]');
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const fresh = nodes.find((n) => n.getAttribute('data-sb-history-current') === 'true');
      const fb = fig.querySelector('[data-sb-tag-feedback]');
      const note = fig.querySelector('[data-sb-toolbar-note]');
      const active = tb ? tb.querySelector('[data-sb-tool][aria-pressed="true"]') : null;
      return {
        tag: fig.querySelector('[data-sb-tag-value]') ? fig.querySelector('[data-sb-tag-value]').textContent : null,
        edited: Boolean(fig.querySelector('[data-sb-edited]')),
        active: active ? active.getAttribute('data-sb-tool') : null,
        optionKeys: tb ? [...tb.querySelectorAll('[data-sb-option]')].map((el) => el.getAttribute('data-sb-option')) : [],
        toggle: btn('candidate:deleteOnly') ? { pressed: btn('candidate:deleteOnly').getAttribute('aria-pressed'), attr: btn('candidate:deleteOnly').getAttribute('data-sb-candidate-delete-only'), text: btn('candidate:deleteOnly').textContent, title: btn('candidate:deleteOnly').getAttribute('title') } : null,
        title2: btn('candidate:2') ? btn('candidate:2').getAttribute('title') : null,
        d2: btn('candidate:2') ? btn('candidate:2').disabled : null,
        clear: btn('candidate:clear') ? { disabled: btn('candidate:clear').disabled, title: btn('candidate:clear').getAttribute('title') } : null,
        fillAll: btn('candidate:fillAll') ? btn('candidate:fillAll').disabled : null,
        r1c2: cands('r1c2'), r1c3: cands('r1c3'), r2c1: cands('r2c1'), r3c3: cands('r3c3'), val33: val('r3c3'),
        selection: [...fig.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('data-sb-selection-cell')),
        bar: bar ? { count: Number(bar.getAttribute('data-sb-history-count')), current: Number(bar.getAttribute('data-sb-history-current')), labels: nodes.map((n) => n.getAttribute('data-sb-history-label')), currentLabel: fresh ? fresh.getAttribute('data-sb-history-label') : null } : null,
        fb: fb ? fb.textContent : '',
        note: note ? note.textContent : '',
        noteCount: fig.querySelectorAll('[data-sb-toolbar-note]').length,
        hlValues: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((e) => e.getAttribute('data-sb-highlight-cell')).sort(),
        pressed: tb ? [...tb.querySelectorAll('[data-sb-option][aria-pressed="true"]')].map((el) => el.getAttribute('data-sb-option')) : [],
        storage: (() => { try { return window.localStorage.getItem('sudoku-board:candidate-delete-only:v1'); } catch { return null; } })(),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(deleteText) + ', 760)')
    await sleep2(240)
    await clickCell('r1c2')
    await pressKey('w'); await sleep2(140)
    const s0 = await probe()
    classicAssert(errs, rendered && rendered.ok && s0.active === 'candidate', '只删 test card renders; W switches to candidate, got ' + JSON.stringify(s0 && { active: s0.active }))
    classicAssert(errs, s0 && JSON.stringify(s0.optionKeys) === JSON.stringify(['candidate:1', 'candidate:2', 'candidate:3', 'candidate:4', 'candidate:5', 'candidate:6', 'candidate:7', 'candidate:8', 'candidate:9', 'candidate:fillAll', 'candidate:clear', 'candidate:deleteOnly']) && s0.toggle && s0.toggle.pressed === 'false' && s0.toggle.attr === 'false' && s0.toggle.text === '只删' && /只删候选/.test(s0.toggle.title || ''), '候选 options include the 只删 switch (12 options; unpressed by default), got ' + JSON.stringify(s0 && { opts: s0.optionKeys, toggle: s0.toggle }))
    classicAssert(errs, s0 && s0.storage !== '1' && s0.noteCount === 0 && /切换候选 2/.test(s0.title2 || ''), '只删 off by default: no delete-only note row; digit title says 切换候选; got ' + JSON.stringify(s0 && { storage: s0.storage, noteCount: s0.noteCount, title2: s0.title2 }))
    const baseTag = s0.tag
    const baseR1c2 = JSON.stringify(s0.r1c2)

    // turn 只删 ON: preference saved; note explains; board/tag unchanged
    await clickSel('[data-sb-option="candidate:deleteOnly"]', 'figure'); await sleep2(180)
    const on = await probe()
    classicAssert(errs, on && on.toggle.pressed === 'true' && on.toggle.attr === 'true' && on.storage === '1' && /只删候选已开启/.test(on.fb || '') && /只删候选已开启/.test(on.note || '') && on.noteCount >= 1 && on.tag === baseTag && JSON.stringify(on.r1c2) === baseR1c2, 'turning 只删 ON: pressed/storage=1, feedback + note explain, board/tag unchanged; got ' + JSON.stringify(on && { toggle: on.toggle, storage: on.storage, fb: on.fb, note: on.note, tag: on.tag }))
    classicAssert(errs, on && /只删候选 2/.test(on.title2 || '') && on.clear && /清空只清/.test(on.clear.title || '') && /不动填数/.test(on.clear.title || ''), '只删 on: digit/清空 titles explain delete-only, got ' + JSON.stringify(on && { title2: on.title2, clear: on.clear }))

    // absent candidate (click 9 + key 9): no add, no history node, no tag change
    await clickSel('[data-sb-option="candidate:9"]', 'figure'); await sleep2(160)
    await pressKey('9'); await sleep2(140)
    const noop = await probe()
    classicAssert(errs, noop && noop.tag === baseTag && noop.edited === false && JSON.stringify(noop.r1c2) === baseR1c2 && noop.bar === null, '只删: clicking/keying an absent candidate (9) is a no-op — no +9, no tag/history change; got ' + JSON.stringify(noop && { tag: noop.tag, r1c2: noop.r1c2, bar: noop.bar, edited: noop.edited }))

    // delete existing candidate 2: one node `候选 −2 r1c2`
    await clickSel('[data-sb-option="candidate:2"]', 'figure'); await sleep2(220)
    const del = await probe()
    classicAssert(errs, del && JSON.stringify(del.r1c2) === JSON.stringify([1, 4, 8]) && del.tag !== baseTag && del.edited === true && del.bar && del.bar.count === 2 && del.bar.current === 1 && del.bar.currentLabel === '候选 −2 r1c2' && JSON.stringify(del.bar.labels) === JSON.stringify(['开始', '候选 −2 r1c2']), '只删: existing 2 is removed → r1c2 [1,4,8], history node 候选 −2 r1c2; got ' + JSON.stringify(del && { r1c2: del.r1c2, bar: del.bar, tag: del.tag }))

    // multi-select: r1c2 [1,4,8] + r1c3 [2,4,6] + r2c1 [4,6,8]; delete 4 from all 3
    await clickSel('[data-sb-multi-toggle]', 'figure'); await sleep2(110)
    await clickCell('r1c3'); await clickCell('r2c1'); await sleep2(150)
    const multi = await probe()
    classicAssert(errs, multi && multi.selection.length === 3 && JSON.stringify(multi.selection) === JSON.stringify(['r1c2', 'r1c3', 'r2c1']), '只删 multi: 3 cells selected, got ' + JSON.stringify(multi && multi.selection))
    await clickSel('[data-sb-option="candidate:4"]', 'figure'); await sleep2(240)
    const m4 = await probe()
    classicAssert(errs, m4 && JSON.stringify(m4.r1c2) === JSON.stringify([1, 8]) && JSON.stringify(m4.r1c3) === JSON.stringify([2, 6]) && JSON.stringify(m4.r2c1) === JSON.stringify([6, 8]) && m4.bar && m4.bar.currentLabel === '候选 −4 多格×3', '只删 multi: 4 removed from all 3 cells → 候选 −4 多格×3, got ' + JSON.stringify(m4 && { r1c2: m4.r1c2, r1c3: m4.r1c3, r2c1: m4.r2c1, bar: m4.bar }))
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-cand-deleteonly-760.png')))

    // partial hit: deselect r1c3 → r1c2 [1,8] + r2c1 [6,8]; delete 1 → only r1c2 changed; label counts actual hit (1) not selection size (2)
    await clickCell('r1c3'); await sleep2(140)
    const sel2 = await probe()
    classicAssert(errs, sel2 && sel2.selection.length === 2 && JSON.stringify(sel2.selection) === JSON.stringify(['r1c2', 'r2c1']), '只删 multi: deselect r1c3 → selection r1c2+r2c1, got ' + JSON.stringify(sel2 && sel2.selection))
    await clickSel('[data-sb-option="candidate:1"]', 'figure'); await sleep2(220)
    const m1 = await probe()
    classicAssert(errs, m1 && JSON.stringify(m1.r1c2) === JSON.stringify([8]) && JSON.stringify(m1.r2c1) === JSON.stringify([6, 8]) && m1.bar && m1.bar.currentLabel === '候选 −1 r1c2', '只删 multi: partial hit removes only where present; label counts actual changed cells → 候选 −1 r1c2 (not 多格×2), got ' + JSON.stringify(m1 && { r1c2: m1.r1c2, r2c1: m1.r2c1, bar: m1.bar }))

    // Escape clears selection/multi (keeps highlight); fill r3c3=6; back to 候选 with delete-only:
    // filled-only selection disables digit buttons + 清空; key 0 must NOT clear the fill.
    await pressKey('Escape'); await sleep2(140)
    const esc = await probe()
    classicAssert(errs, esc && esc.selection.length === 0 && esc.active === 'candidate', '只删: Escape clears selection/multi, stays in candidate mode, got ' + JSON.stringify(esc && { sel: esc.selection, active: esc.active }))
    await pressKey('q'); await sleep2(110)
    await clickCell('r3c3'); await pressKey('6'); await sleep2(240)
    const filled = await probe()
    classicAssert(errs, filled && filled.val33 === '6', '只删: fill r3c3=6 in 填数 before testing filled-cell candidate behaviour, got ' + JSON.stringify(filled && { val33: filled.val33 }))
    const tagAfterFill = filled.tag
    await pressKey('w'); await sleep2(160)
    const candFilled = await probe()
    classicAssert(errs, candFilled && candFilled.active === 'candidate' && candFilled.d2 === true && candFilled.clear && candFilled.clear.disabled === true && candFilled.fillAll === false && candFilled.toggle && candFilled.toggle.pressed === 'true' && candFilled.val33 === '6', '只删 + filled-only selection: candidate digits and 清空 disabled (no fill conversion); 全标 + 只删 remain usable; value r3c3=6 kept; got ' + JSON.stringify(candFilled && { d2: candFilled.d2, clear: candFilled.clear, fillAll: candFilled.fillAll, toggle: candFilled.toggle, val33: candFilled.val33 }))
    await pressKey('0'); await sleep2(160)
    const zero = await probe()
    classicAssert(errs, zero && zero.val33 === '6' && zero.tag === tagAfterFill && JSON.stringify(zero.r3c3) === '[]', '只删 + key 0 on filled cell: fill r3c3=6 NOT cleared, no candidate written, tag unchanged; got ' + JSON.stringify(zero && { val33: zero.val33, tag: zero.tag, r3c3: zero.r3c3 }))

    // no-selection digits still toggle the shared highlight (5 → r1c1=5) and never edit candidates
    await pressKey('Escape'); await sleep2(130)
    const beforeHl = await probe()
    await pressKey('5'); await sleep2(180)
    const hl = await probe()
    classicAssert(errs, hl && hl.selection.length === 0 && hl.pressed.includes('candidate:5') && JSON.stringify(hl.hlValues) === JSON.stringify(['r1c1']) && hl.val33 === '6' && hl.tag === tagAfterFill, '只删 + no selection: key 5 still toggles highlight (r1c1=5) without editing candidates; got ' + JSON.stringify(hl && { pressed: hl.pressed, hl: hl.hlValues, tag: hl.tag }))
    await pressKey('5'); await sleep2(120)

    // turn 只删 OFF: storage=0, note row gone; absent 9 now ADDS a candidate (normal toggle semantics)
    await clickCell('r1c2'); await sleep2(130)
    await clickSel('[data-sb-option="candidate:deleteOnly"]', 'figure'); await sleep2(180)
    const off = await probe()
    classicAssert(errs, off && off.toggle.pressed === 'false' && off.toggle.attr === 'false' && off.storage === '0' && off.noteCount === 0 && off.active === 'candidate', '只删 OFF: toggle unpressed, storage=0, note row removed; got ' + JSON.stringify(off && { toggle: off.toggle, storage: off.storage, noteCount: off.noteCount }))
    await clickSel('[data-sb-option="candidate:9"]', 'figure'); await sleep2(220)
    const added = await probe()
    classicAssert(errs, added && JSON.stringify(added.r1c2) === JSON.stringify([8, 9]) && added.bar && added.bar.currentLabel === '候选 +9 r1c2', '只删 OFF: clicking absent 9 toggles it ON (normal candidate mode) → r1c2 [8,9], node 候选 +9 r1c2; got ' + JSON.stringify(added && { r1c2: added.r1c2, bar: added.bar }))
    add('classic 候选「只删」开关: 候选页签内新增 只删 开关（12 选项；localStorage 记住）— 开启后选格时 1–9 只删除已有候选（不新增；无此候选时无操作/无历史节点）；多选只删命中的格并据实记「候选 −d 格/多格×N」；已填格不转换/不清值（候选键与清空禁用，0 也不清填数）；全标仍可补全；未选格时数字键仍是高亮；关闭后恢复可加可删', errs.length === 0, '12 options; toggle persisted; absent 9 no-op; −2 r1c2; multi −4 多格×3; partial −1 r1c2; filled r3c3=6 kept (digits/清空 disabled, key 0 no-op); no-selection 5 highlights r1c1; off → +9 r1c2; storage 1→0', errs)
  }

  // ---- 多选 is persistent state: draft/ui restore after refresh, survives outside click + tag click, carried in snapshots ----
  {
    const errs = []
    const spec = { id: 'MfSel', variant: 'classic', title: '多选持久化 test', givens: { r1c1: 5, r2c2: 3 } }
    const text = JSON.stringify(spec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const sel = fig.querySelector('[data-sb-selected]');
      const multi = fig.querySelector('[data-sb-multi-toggle]');
      const bar = fig.querySelector('[data-sb-history]');
      const drafts = Object.keys(localStorage).filter((k) => k.indexOf('sudoku-board:edit:v1:') === 0).map((k) => ({ key: k, value: JSON.parse(localStorage.getItem(k)) }));
      // P1.2: selection + 多选 persist in a separate small UI key (edit-ui:v1: prefix) so pure
      // selection clicks never rewrite the full editor/timeline draft.
      const uiKeys = Object.keys(localStorage).filter((k) => k.indexOf('sudoku-board:edit-ui:v1:') === 0).map((k) => JSON.parse(localStorage.getItem(k) || 'null')).filter(Boolean);
      const uiDraft = uiKeys.length ? { selection: uiKeys[0].selection, multi: uiKeys[0].multi } : null;
      const snaps = (window.__snapshots || []).map((entry) => ({ purpose: entry.purpose, selection: entry.snapshot && entry.snapshot.selection, multi: entry.snapshot && entry.snapshot.multi, stateId: entry.stateId, tag: entry.snapshot && entry.snapshot.tag }));
      const tags = (window.__insertedTags || []).map((entry) => ({ ref: entry.ref, cells: entry.cells, stateId: entry.stateId, purpose: entry.purpose }));
      return {
        cells: [...fig.querySelectorAll('[data-sb-selection]')].map((el) => el.getAttribute('data-sb-selection-cell')).sort(),
        selectedText: sel ? sel.textContent : null,
        selectedMulti: sel ? sel.getAttribute('data-sb-multi-selection') : null,
        multiPressed: multi ? multi.getAttribute('aria-pressed') : null,
        figureMulti: fig.getAttribute('data-sb-multi-selection'),
        toolbar: fig.querySelectorAll('[data-sb-toolbar]').length,
        tag: fig.querySelector('[data-sb-tag-value]') ? fig.querySelector('[data-sb-tag-value]').textContent : null,
        edited: Boolean(fig.querySelector('[data-sb-edited]')),
        fb: (fig.querySelector('[data-sb-tag-feedback]') || {}).textContent || '',
        draftKeys: drafts.map((d) => d.key),
        uiKeys: uiKeys.length,
        draftUi: uiDraft || (drafts.length && drafts[0].value ? drafts[0].value.ui || null : null),
        snaps, tags,
        history: bar ? { count: Number(bar.getAttribute('data-sb-history-count')), labels: [...bar.querySelectorAll('[data-sb-history-node]')].map((n) => n.getAttribute('data-sb-history-label')) } : null,
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(240)
    const baseTag = (await probe()).tag
    await clickCell('r1c2')
    await clickSel('[data-sb-multi-toggle]', 'figure')
    await sleep2(140)
    await clickCell('r1c3')
    await clickCell('r1c4')
    await sleep2(280)
    const selected = await probe()
    classicAssert(errs, rendered && rendered.ok && JSON.stringify(selected.cells) === JSON.stringify(['r1c2', 'r1c3', 'r1c4']) && selected.multiPressed === 'true' && selected.figureMulti === 'true' && selected.selectedMulti === 'true' && selected.toolbar === 1 && selected.tag === baseTag && selected.edited === false, '多选 on + tap r1c3/r1c4 after r1c2 → 3 marked cells, multi on, tag/edited unchanged; got ' + JSON.stringify({ cells: selected.cells, multi: [selected.multiPressed, selected.figureMulti, selected.selectedMulti], toolbar: selected.toolbar, tag: selected.tag, edited: selected.edited }))
    classicAssert(errs, selected.draftUi && JSON.stringify(selected.draftUi.selection) === JSON.stringify(['r1c2', 'r1c3', 'r1c4']) && selected.draftUi.multi === true, 'draft persists the multi-selection state {selection, multi:true}; got ' + JSON.stringify({ ui: selected.draftUi, keys: selected.draftKeys }))
    // Refresh (same card + session, localStorage kept): selection + 多选 mode come back from the draft.
    await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760, { keepStorage: true })')
    await sleep2(360)
    const reloaded = await probe()
    classicAssert(errs, JSON.stringify(reloaded.cells) === JSON.stringify(['r1c2', 'r1c3', 'r1c4']) && reloaded.multiPressed === 'true' && reloaded.figureMulti === 'true' && reloaded.selectedText && reloaded.selectedText.indexOf('已选 3 格') >= 0 && reloaded.toolbar === 1 && reloaded.tag === baseTag && reloaded.edited === false, 'after refresh: 多选 mode + 3 marked cells restored from the persistent state (toolbar sticky, tag unchanged); got ' + JSON.stringify({ cells: reloaded.cells, multi: [reloaded.multiPressed, reloaded.figureMulti], text: reloaded.selectedText, toolbar: reloaded.toolbar, tag: reloaded.tag }))
    // Outside pointerdown keeps multi + selection (persistent state, not one-shot).
    await evalAsync(cdp, `(() => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 201, pointerType: 'mouse', button: 0 })); return true })()`)
    await sleep2(200)
    const afterOutside = await probe()
    classicAssert(errs, JSON.stringify(afterOutside.cells) === JSON.stringify(['r1c2', 'r1c3', 'r1c4']) && afterOutside.multiPressed === 'true' && afterOutside.toolbar === 1 && afterOutside.draftUi && afterOutside.draftUi.multi === true, 'outside click keeps the 3-cell multi-selection + 多选 mode + toolbar; got ' + JSON.stringify({ cells: afterOutside.cells, multi: afterOutside.multiPressed, toolbar: afterOutside.toolbar, draftUi: afterOutside.draftUi }))
    // Tag click: tag carries the cells, snapshot stores selection + multi, and the marks stay after tagging.
    await evalAsync(cdp, `(() => { const b = document.querySelector('.chat figure [data-sb-tag-action="record"]'); if (b) b.click(); return Boolean(b) })()`)
    await sleep2(460)
    const tagged = await probe()
    const taggedSnap = tagged.snaps[0] || null
    const taggedTag = tagged.tags[0] || null
    classicAssert(errs, taggedTag && taggedTag.ref === baseTag + ':record[r1c2,r1c3,r1c4]' && JSON.stringify(taggedTag.cells) === JSON.stringify(['r1c2', 'r1c3', 'r1c4']), 'tag-with-cells carries the persistent 多选 cells, e.g. @MfSel#…:record[r1c2,r1c3,r1c4]; got ' + JSON.stringify(taggedTag))
    classicAssert(errs, taggedSnap && taggedSnap.purpose === 'record' && taggedSnap.tag === baseTag && JSON.stringify(taggedSnap.selection) === JSON.stringify(['r1c2', 'r1c3', 'r1c4']) && taggedSnap.multi === true, 'record snapshot persists selection [r1c2,r1c3,r1c4] + multi:true (stateId unchanged); got ' + JSON.stringify(taggedSnap))
    classicAssert(errs, JSON.stringify(tagged.cells) === JSON.stringify(['r1c2', 'r1c3', 'r1c4']) && tagged.multiPressed === 'true' && tagged.draftUi && tagged.draftUi.multi === true, 'selection + 多选 mode survive clicking the tag button; got ' + JSON.stringify({ cells: tagged.cells, multi: tagged.multiPressed, draftUi: tagged.draftUi }))
    // Escape is the explicit exit: clears selection + 多选 mode and removes the persisted ui state.
    await pressKey('Escape')
    await sleep2(320)
    const cleared = await probe()
    classicAssert(errs, cleared.cells.length === 0 && (cleared.multiPressed === null || cleared.multiPressed === 'false') && cleared.figureMulti === 'false' && cleared.toolbar === 0 && cleared.tag === baseTag && cleared.edited === false && cleared.draftKeys.length === 0 && cleared.uiKeys === 0 && cleared.draftUi === null, 'Escape clears selection + 多选 and the transient draft (no edits → draft + UI key removed); got ' + JSON.stringify({ cells: cleared.cells, multi: [cleared.multiPressed, cleared.figureMulti], toolbar: cleared.toolbar, draftKeys: cleared.draftKeys, uiKeys: cleared.uiKeys, draftUi: cleared.draftUi }))
    await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760, { keepStorage: true })')
    await sleep2(320)
    const afterClearReload = await probe()
    classicAssert(errs, afterClearReload.cells.length === 0 && (afterClearReload.multiPressed === null || afterClearReload.multiPressed === 'false') && afterClearReload.toolbar === 0 && afterClearReload.draftUi === null, 'after Escape + refresh: no selection / no 多选 mode / no draft ui resurrected; got ' + JSON.stringify({ cells: afterClearReload.cells, multi: afterClearReload.multiPressed, toolbar: afterClearReload.toolbar, draftUi: afterClearReload.draftUi }))
    // A plain single-cell click (多选 off) is transient: it is not persisted to the draft/snapshot state.
    await clickCell('r1c2')
    await sleep2(220)
    const plainSingle = await probe()
    classicAssert(errs, JSON.stringify(plainSingle.cells) === JSON.stringify(['r1c2']) && plainSingle.multiPressed === 'false' && plainSingle.draftUi === null, 'plain single click (多选 off) stays transient (no persisted ui); got ' + JSON.stringify({ cells: plainSingle.cells, multi: plainSingle.multiPressed, draftUi: plainSingle.draftUi, draftKeys: plainSingle.draftKeys }))
    add('classic 多选持久化 state: 多选 + 选中格子是持久化状态（非一次性）— 草稿保存 {selection, multi}，刷新后恢复 3 格+多选+工具条；点卡片外保持；点 记录 后 tag 带格子、快照写 selection+multi、选区不消失；Escape 才清并移除草稿；普通单选不持久化', errs.length === 0, '3 cells r1c2/r1c3/r1c4; draft ui selection+multi; refresh keepStorage restores; outside click keeps; record tag [r1c2,r1c3,r1c4], snapshot selection+multi:true, selection survives; Escape clears + removes draft; refresh empty; plain single click not persisted', errs)
  }

  // ---- Ctrl pure selection + highlight switch cancels multi-select boxes ----
  {
    const errs = []
    const spec = { id: 'MfRule', variant: 'classic', title: '多选规则 test', givens: { r1c1: 5, r2c2: 3, r5c5: 7 } }
    const text = JSON.stringify(spec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure');
      const svg = fig.querySelector('svg[data-sb-svg]');
      const sel = fig.querySelector('[data-sb-selected]');
      const b = fig.querySelector('[data-sb-multi-toggle]');
      const hp = fig.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]');
      const t = svg.querySelector('text[data-sb-value="r2c1"]');
      return {
        cells: [...fig.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('data-sb-selection-cell')).sort(),
        multiPressed: b ? b.getAttribute('aria-pressed') : null,
        figureMulti: fig.getAttribute('data-sb-multi-selection'),
        selectedMulti: sel ? sel.getAttribute('data-sb-multi-selection') : null,
        selectedText: sel ? sel.textContent : null,
        hlPressed: hp ? hp.getAttribute('data-sb-option') : null,
        hlValues: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((e) => e.getAttribute('data-sb-highlight-cell')).sort(),
        hlRings: svg.querySelectorAll('[data-sb-highlight-ring]').length,
        r2c1: t ? t.textContent : null,
        toolbar: fig.querySelectorAll('[data-sb-toolbar]').length,
      };
    })()`)
    const ctrlClick = async (cell) => {
      await evalAsync(cdp, `(() => {
        const el = document.querySelector('.chat figure [data-cell="' + ${JSON.stringify(cell)} + '"]');
        if (!el) return false;
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, ctrlKey: true }));
        return true;
      })()`)
      await sleep2(130)
    }
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(240)
    await clickCell('r1c2')
    const start = await probe()
    // Ctrl+click filled givens: adds/toggles selection, keeps 多选 OFF and 高亮 unchanged (0)
    await ctrlClick('r1c1')
    const ctrlFilled = await probe()
    await ctrlClick('r5c5')
    const ctrlTwo = await probe()
    await ctrlClick('r1c3')
    const ctrlFour = await probe()
    classicAssert(errs, rendered && rendered.ok && JSON.stringify(start.cells) === JSON.stringify(['r1c2']) && start.multiPressed === 'false' && start.hlPressed === null && start.hlValues.length === 0, 'start: single r1c2, 多选 off, highlight 0; got ' + JSON.stringify(start))
    classicAssert(errs, JSON.stringify(ctrlFilled.cells) === JSON.stringify(['r1c1', 'r1c2']) && ctrlFilled.multiPressed === 'false' && ctrlFilled.figureMulti === 'false' && ctrlFilled.hlPressed === null && ctrlFilled.hlValues.length === 0 && ctrlFilled.hlRings === 0 && /已选 2 格/.test(ctrlFilled.selectedText || ''), 'Ctrl+click filled r1c1: adds it to selection but 多选 button stays OFF and 高亮 stays 0 (no switch); got ' + JSON.stringify(ctrlFilled))
    classicAssert(errs, JSON.stringify(ctrlTwo.cells) === JSON.stringify(['r1c1', 'r1c2', 'r5c5']) && ctrlTwo.multiPressed === 'false' && ctrlTwo.hlValues.length === 0, 'Ctrl+click another filled r5c5: still 多选 off / no highlight; got ' + JSON.stringify(ctrlTwo))
    classicAssert(errs, ctrlFour.cells.length === 4 && ctrlFour.multiPressed === 'false' && ctrlFour.hlValues.length === 0 && ctrlFour.selectedMulti === 'true' && ctrlFour.selectedText.includes('已选 4 格'), 'Ctrl+click 4 cells: boxes 4, selected span multi=true, but the 多选 button state is still OFF and no highlight; got ' + JSON.stringify(ctrlFour))
    // Highlight switch via H + 4 (0 → 4): Phase 0 keeps Ctrl pure-selection boxes (多选 off); only 多选 ON boxes cancel on a highlight switch
    await pressKey('r')
    await clickSel('[data-sb-option="highlight:4"]', 'figure')
    await sleep2(220)
    const hlClearedCtrl = await probe()
    classicAssert(errs, JSON.stringify(hlClearedCtrl.cells) === JSON.stringify(['r1c1', 'r1c2', 'r1c3', 'r5c5']) && hlClearedCtrl.hlPressed === 'highlight:4' && hlClearedCtrl.multiPressed === 'false' && hlClearedCtrl.toolbar === 1, 'H+4 switches highlight 0→4 → Ctrl pure selection (多选 OFF) is PRESERVED (4 cells, Phase 0 rule: only 多选 ON boxes cancel on highlight switch); 多选 stays off; highlight 4 active; got ' + JSON.stringify(hlClearedCtrl))
    // Clear the preserved Ctrl selection, then turn 多选 ON explicitly, select 3 empty
    // cells, and click a filled given normally: highlight 4→5 switch cancels the multi
    // boxes; the 多选 button itself stays ON.
    await pressKey('Escape'); await sleep2(120)
    await clickSel('[data-sb-multi-toggle]', 'figure')
    await clickCell('r1c2'); await clickCell('r1c3'); await clickCell('r1c4')
    const multi3 = await probe()
    await clickCell('r1c1')
    await sleep2(240)
    const clickedFilled = await probe()
    classicAssert(errs, multi3.cells.length === 3 && multi3.multiPressed === 'true' && multi3.hlPressed === 'highlight:4', '多选 on + 3 empty cells keeps highlight 4 (empty clicks sticky); got ' + JSON.stringify(multi3))
    // 2026-12-27 晚（续六）: 多选 ON 下普通点已填 r1c1=5：高亮 4→5、旧多选框取消；**点中的 r1c1 直接选中（蓝色选中态）**，多选按钮保持 ON。
    classicAssert(errs, JSON.stringify(clickedFilled.cells) === JSON.stringify(['r1c1']) && clickedFilled.multiPressed === 'true' && clickedFilled.hlPressed === 'highlight:5' && clickedFilled.hlValues.includes('r1c1') && clickedFilled.selectedText === 'r1c1 · 给定 5', 'normal click on filled r1c1=5 while 多选 on: highlight 4→5 switch cancels the OLD multi boxes and selects the clicked r1c1 (blue); 多选 button stays ON; got ' + JSON.stringify(clickedFilled))
    // 多选 still on + 2 boxes → H+4 switch 5→4 cancels boxes, mode stays on
    await clickCell('r2c1'); await clickCell('r2c3')
    const multi2 = await probe()
    await clickSel('[data-sb-option="highlight:4"]', 'figure')
    await sleep2(220)
    const hlClearedMulti = await probe()
    classicAssert(errs, multi2.cells.length === 3 && JSON.stringify(multi2.cells) === JSON.stringify(['r1c1', 'r2c1', 'r2c3']) && multi2.multiPressed === 'true' && multi2.hlPressed === 'highlight:5', '多选 on: r1c1 stays selected + r2c1/r2c3 added (3 cells), highlight still 5; got ' + JSON.stringify(multi2))
    classicAssert(errs, hlClearedMulti.cells.length === 0 && hlClearedMulti.multiPressed === 'true' && hlClearedMulti.hlPressed === 'highlight:4', 'H+4 switch 5→4 cancels the 2 multi boxes; 多选 button stays ON; got ' + JSON.stringify(hlClearedMulti))
    // Ctrl while 多选 is ON: adds filled r2c2=3 to selection without switching highlight 4; mode stays on
    await clickCell('r2c1')
    await ctrlClick('r2c2')
    const ctrlWithMulti = await probe()
    classicAssert(errs, JSON.stringify(ctrlWithMulti.cells) === JSON.stringify(['r2c1', 'r2c2']) && ctrlWithMulti.multiPressed === 'true' && ctrlWithMulti.hlPressed === 'highlight:4', 'Ctrl+click filled r2c2=3 while 多选 on: adds to selection, 多选 stays on, highlight stays 4; got ' + JSON.stringify(ctrlWithMulti))
    // Filling a digit switches highlight 4→9 → multi boxes cancel; 多选 mode stays on
    await pressKey('q')
    await pressKey('9')
    await sleep2(240)
    const filledSwitch = await probe()
    classicAssert(errs, filledSwitch.r2c1 === '9' && filledSwitch.cells.length === 0 && filledSwitch.multiPressed === 'true' && JSON.stringify(filledSwitch.hlValues) === JSON.stringify(['r2c1']), 'fill r2c1=9 switches highlight 4→9 → multi boxes cancel (0 cells); 多选 stays on; highlight 9 on r2c1; got ' + JSON.stringify(filledSwitch))
    add('classic Ctrl 多选纯选择 + 高亮切换规则（Phase 0；续六：多选下点已填格也直接选中）：电脑端 Ctrl+click 只切换选中成员——多选按钮 off 保持 off / on 保持 on，且点已填格不切换高亮数字；高亮切换只取消「多选 ON」的旧框（H 按钮、点已填格、填数），点中的已填格直接成为选中（统一蓝 .24），多选按钮持久状态本身不变；Ctrl/Shift 纯选择（多选 off）的选区跨 H/XY/填数保留', errs.length === 0, 'Ctrl on filled givens while 多选 off: 4 boxes, multiPressed false, highlight 0; H+4 → 4 boxes KEPT, highlight 4; 多选 on + 3 boxes + click filled 5 → old boxes cleared, r1c1 selected, multi ON; +2 empty → r1c1/r2c1/r2c3 (3 cells); H+4 cancels; 0 boxes, mode on, highlight 5; 2 boxes + H+4 → 0 boxes, mode on, highlight 4; Ctrl fills r2c2 with 多选 on → 2 boxes, highlight 4; fill r2c1=9 switches 4→9 → 0 boxes, mode on, highlight r2c1', errs)
  }

  // ---- Phase 0 touch / stylus (2026-12-26): one-shot long-press/paint selection, pen
  // press-select, multi-touch/palm guard, 多选 ON drag paints, one-shot selection survives
  // fill while 多选 ON boxes still clear on highlight switch, Shift rectangle stays desktop.
  {
    const errs = []
    const spec = { id: 'MfTouch', variant: 'classic', title: '触控/笔 Phase 0', givens: { r1c1: 5, r2c2: 3, r4c4: 2, r5c5: 7 } }
    const text = JSON.stringify(spec)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(260)
    const res = await evalAsync(cdp, `(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const fig = () => document.querySelector('.chat figure');
      const st = () => { const f = fig(); const svg = f.querySelector('svg[data-sb-svg]'); const hp = f.querySelector('[data-sb-option^="highlight:"][aria-pressed="true"]'); const mb = f.querySelector('[data-sb-multi-toggle]'); const selEl = f.querySelector('[data-sb-selected]'); const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null }; return { cells: [...f.querySelectorAll('[data-sb-selection]')].map((e) => e.getAttribute('data-sb-selection-cell')).sort(), outline: svg.querySelectorAll('[data-sb-selection-outline]').length, peers: svg.querySelectorAll('[data-sb-peer]').length, multiPressed: mb ? mb.getAttribute('aria-pressed') : null, multiAttr: f.getAttribute('data-sb-multi-selection'), selMulti: selEl ? selEl.getAttribute('data-sb-multi-selection') : null, hl: hp ? hp.getAttribute('data-sb-option') : null, hlVals: [...svg.querySelectorAll('[data-sb-highlight="value"]')].map((e) => e.getAttribute('data-sb-highlight-cell')).sort(), text: selEl ? selEl.textContent : '', r3c1: val('r3c1'), r3c2: val('r3c2'), r4c4: val('r4c4'), hlOpt: (() => { const el = [...f.querySelectorAll('[data-sb-option][aria-pressed="true"]')].find((e) => /^(highlight|candidate|digit):[1-9]$/.test(e.getAttribute('data-sb-option') || '')); return el ? el.getAttribute('data-sb-option') : null })(), toolbar: f.querySelectorAll('[data-sb-toolbar]').length }; };
      const pt = (cell) => { const el = fig().querySelector('[data-cell="' + cell + '"]'); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
      const down = (cell, id, type, extra) => { const p = pt(cell); fig().querySelector('[data-cell="' + cell + '"]').dispatchEvent(new PointerEvent('pointerdown', Object.assign({ bubbles: true, cancelable: true, pointerId: id, pointerType: type, isPrimary: true, button: 0, buttons: 1, clientX: p.x, clientY: p.y }, extra || {}))); };
      const move = (cell, id, type) => { const p = pt(cell); window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: id, pointerType: type, isPrimary: true, buttons: 1, clientX: p.x, clientY: p.y })); };
      const up = (cell, id, type, extra) => { const p = pt(cell); window.dispatchEvent(new PointerEvent('pointerup', Object.assign({ bubbles: true, cancelable: true, pointerId: id, pointerType: type, isPrimary: true, button: 0, buttons: 0, clientX: p.x, clientY: p.y }, extra || {}))); };
      const click = (cell) => { const el = fig().querySelector('[data-cell="' + cell + '"]'); if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); };
      const key = (k) => { const code = /^[0-9]$/.test(k) ? 'Digit' + k : (k.length === 1 && /[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : k); window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true })); };
      const out = {};
      out.events = [];
      for (const evName of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'blur', 'focusout', 'focusin']) {
        document.addEventListener(evName, (ev) => { try { out.events.push(evName + ':' + (ev.target && ev.target.getAttribute ? (ev.target.getAttribute('data-cell') || ev.target.tagName) : '?')) } catch (e) { /* ignore */ } }, true);
      }
      // 1) touch long-press a FILLED given r4c4=2 with 高亮 0 → one-shot [r4c4], 多选 OFF, 高亮 stays 0
      down('r4c4', 501, 'touch'); await sleep(250); out.lpFilled250 = st(); await sleep(240); out.lpFilled490 = st(); await sleep(60); out.lpFilled550 = st(); await sleep(90); out.lpFilled = st(); out.activeAt640 = document.activeElement ? document.activeElement.tagName : null; out.errsAt640 = Array.isArray(window.__errors) ? window.__errors.slice() : []; up('r4c4', 501, 'touch'); await sleep(40); click('r4c4'); await sleep(120); out.lpFilledAfter = st();
      key('0'); await sleep(130); // clear the slow-tap 高亮 2 + selection so the drag step starts from 高亮 0
      // 2) touch long-press r3c1 + drag r3c2 → r3c3 → r3c4 = 4-cell PATH (not rectangle); no highlight switch
      down('r3c1', 502, 'touch'); await sleep(640); move('r3c2', 502, 'touch'); await sleep(70); move('r3c3', 502, 'touch'); await sleep(70); move('r3c4', 502, 'touch'); await sleep(70); out.lpDrag = st(); up('r3c4', 502, 'touch'); await sleep(40); click('r3c4'); await sleep(120); out.lpDragAfter = st();
      // 3) plain click r1c2 → single (one-shot ended)
      click('r1c2'); await sleep(120); out.afterPlainClick = st();
      // 3b) Phase 0.1: a finger tap with 9px drift on filled r4c4=2 is still a TAP → select + 高亮 2
      // (Phase 0 treated >6px as a scroll and dropped the click, so the highlight never switched).
      { const p0 = pt('r4c4'); down('r4c4', 505, 'touch'); await sleep(45); window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 505, pointerType: 'touch', isPrimary: true, buttons: 1, clientX: p0.x + 9, clientY: p0.y })); await sleep(40); up('r4c4', 505, 'touch'); await sleep(140); out.driftTap = st(); }
      key('0'); await sleep(120); // clear highlight + selection so the pen checks below start from 高亮 0
      // 4) pen: press on empty r3c3 selects IMMEDIATELY (while down); drag r3c4 → r3c5 paints; no highlight switch; trailing click suppressed
      down('r3c3', 503, 'pen'); await sleep(90); out.penDown = st();
      move('r3c4', 503, 'pen'); await sleep(70); move('r3c5', 503, 'pen'); await sleep(70); out.penDrag = st();
      up('r3c5', 503, 'pen'); await sleep(40); click('r3c5'); await sleep(120); out.penDragAfter = st();
      // 5) pen tap filled r4c4: press selects immediately; the tap's click still switches 高亮 to 2
      down('r4c4', 504, 'pen'); await sleep(70); out.penTapDown = st();
      up('r4c4', 504, 'pen'); await sleep(30); click('r4c4'); await sleep(140); out.penTapFilled = st();
      // 6) two-finger hold: second finger cancels the pending long-press; no selection, 多选 OFF
      key('Escape'); await sleep(120);
      down('r3c1', 510, 'touch'); await sleep(80); down('r3c2', 511, 'touch'); await sleep(680); out.twoFinger = st();
      up('r3c2', 511, 'touch'); await sleep(30); up('r3c1', 510, 'touch'); await sleep(40); click('r3c2'); await sleep(120); out.twoFingerAfter = st();
      // 7) REAL palm-sized touch (170×170 > 140px threshold) is ignored — no selection, release click dropped
      down('r3c3', 520, 'touch', { width: 170, height: 170 }); await sleep(680); out.palm = st(); up('r3c3', 520, 'touch', { width: 170, height: 170 }); await sleep(40); click('r3c3'); await sleep(140); out.palmAfter = st();
      // 7b) 2026-12-27 late: a fat-thumb contact (80×80, above the old 56px palm cutoff) is NOT a palm —
      // tapping filled r4c4=2 selects + switches 高亮 to 2 (old code silently dropped it).
      key('0'); await sleep(130);
      down('r4c4', 521, 'touch', { width: 80, height: 80 }); await sleep(70); up('r4c4', 521, 'touch', { width: 80, height: 80 }); await sleep(40); click('r4c4'); await sleep(160); out.fatThumb = st();
      key('0'); await sleep(130);
      // 8) 多选 ON + touch drag r3c1 → r3c2 → r3c4: paints 3 cells (r3c3 skipped), not a rectangle; 多选 stays ON
      const mb = fig().querySelector('[data-sb-multi-toggle]'); if (mb) mb.click(); await sleep(130);
      down('r3c1', 530, 'touch'); await sleep(40); move('r3c2', 530, 'touch'); await sleep(70); move('r3c4', 530, 'touch'); await sleep(70); out.multiDrag = st(); up('r3c4', 530, 'touch'); await sleep(40); click('r3c4'); await sleep(120); out.multiDragAfter = st();
      key('Escape'); await sleep(120);
      // 9) pen-drag 2-cell one-shot selection + fill 9: highlight switches 0→9 but the selection SURVIVES (only 多选 ON boxes clear)
      key('Escape'); await sleep(100); key('0'); await sleep(110);
      down('r3c1', 540, 'pen'); await sleep(40); move('r3c2', 540, 'pen'); await sleep(70); up('r3c2', 540, 'pen'); await sleep(40); click('r3c2'); await sleep(120);
      key('q'); await sleep(110); key('9'); await sleep(220); out.oneShotFill = st();
      // 10) Ctrl+click 4 cells (pure selection, 多选 OFF) + H+4 → selection is PRESERVED (Phase 0 rule)
      key('Escape'); await sleep(100);
      click('r1c2'); await sleep(80);
      for (const c of ['r1c1', 'r5c5', 'r1c3']) { const el = fig().querySelector('[data-cell="' + c + '"]'); if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, ctrlKey: true })); await sleep(90); }
      out.ctrl4 = st();
      key('r'); await sleep(90); { const el = fig().querySelector('[data-sb-option="highlight:4"]'); if (el) el.click(); } await sleep(200); out.ctrlHl = st();
      // 11) Shift+click rectangle stays a desktop shortcut (pure selection, 多选 OFF)
      key('Escape'); await sleep(100);
      click('r3c1'); await sleep(80);
      { const el = fig().querySelector('[data-cell="r3c3"]'); if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, shiftKey: true })); } await sleep(120);
      out.shiftRect = st();
      // 12) Phase 0.1: 填数 mode + a locked given selected (r4c4=2) → 1–9 fall back to 高亮 (not a disabled no-op)
      key('Escape'); await sleep(100);
      click('r4c4'); await sleep(100);
      key('q'); await sleep(110);
      { const el = fig().querySelector('[data-sb-option="digit:6"]'); if (el) el.click(); } await sleep(200);
      out.givenDigit = st();
      return out;
    })()`)
    const r = res || {}
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
    classicAssert(errs, rendered && rendered.ok === true, 'phase0 touch: card rendered')
    classicAssert(errs, ['lpFilled250', 'lpFilled490', 'lpFilled550', 'lpFilled'].every((k) => r[k] && r[k].cells.length === 0 && r[k].hl === null && r[k].multiPressed === 'false'), 'phase0 touch: holding on filled r4c4 for 250/490/550/640ms selects nothing and keeps 高亮 0 (no 500ms long-press timer / one-shot paint / auto-多选 any more; selection only happens on release); got ' + JSON.stringify({ at250: r.lpFilled250, at490: r.lpFilled490, at550: r.lpFilled550, at640: r.lpFilled, active: r.activeAt640, errs: r.errsAt640, events: (r.events || []).slice(0, 14) }))
    classicAssert(errs, r.lpFilledAfter && eq(r.lpFilledAfter.cells, ['r4c4']) && r.lpFilledAfter.hl === 'highlight:2' && r.lpFilledAfter.peers === 0, 'phase0.1 touch: a long-press WITHOUT drag is a slow tap — on release the filled r4c4=2 switches 高亮 to 2, selection kept, trailing click suppressed (no double apply); got ' + JSON.stringify(r.lpFilledAfter))
    classicAssert(errs, r.lpDrag && r.lpDrag.cells.length === 0 && r.lpDrag.multiPressed === 'false' && r.lpDrag.hl === null, 'phase0.2 touch: a finger drag r3c1→r3c2→r3c3→r3c4 with 多选 OFF no longer paints a one-shot PATH — it is a scroll/abandon gesture (no selection, 高亮 stays 0); got ' + JSON.stringify(r.lpDrag))
    classicAssert(errs, r.lpDragAfter && r.lpDragAfter.cells.length === 0 && r.lpDragAfter.hl === null && r.lpDragAfter.multiPressed === 'false', 'phase0.2 touch: drag release + trailing click add nothing (no selection, no 高亮 switch); got ' + JSON.stringify(r.lpDragAfter))
    classicAssert(errs, r.afterPlainClick && eq(r.afterPlainClick.cells, ['r1c2']) && r.afterPlainClick.multiPressed === 'false' && r.afterPlainClick.selMulti === 'false', 'phase0 touch: a plain click selects a single cell (r1c2), 多选 OFF; got ' + JSON.stringify(r.afterPlainClick))
    classicAssert(errs, r.driftTap && eq(r.driftTap.cells, ['r4c4']) && r.driftTap.hl === 'highlight:2' && r.driftTap.multiPressed === 'false' && r.driftTap.peers === 0, 'phase0.1 touch: a finger tap with 9px drift on filled r4c4=2 still selects + switches 高亮 to 2 (tap slop 14px; before: treated as scroll → no highlight); got ' + JSON.stringify(r.driftTap))
    classicAssert(errs, r.penDown && eq(r.penDown.cells, ['r3c3']) && r.penDown.multiPressed === 'false' && r.penDown.hl === null && r.penDown.outline === 1 && r.penDown.peers === 0, 'phase0 pen: pressing r3c3 selects IMMEDIATELY on pointerdown (before lift), one-shot, 高亮 unchanged; got ' + JSON.stringify(r.penDown))
    classicAssert(errs, r.penDrag && eq(r.penDrag.cells, ['r3c3', 'r3c4', 'r3c5']) && r.penDrag.multiPressed === 'false' && r.penDrag.selMulti === 'true' && r.penDrag.hl === null && /已选 3 格/.test(r.penDrag.text || ''), 'phase0 pen: dragging r3c3→r3c4→r3c5 paints a 3-cell one-shot path, 高亮 unchanged; got ' + JSON.stringify(r.penDrag))
    classicAssert(errs, r.penDragAfter && eq(r.penDragAfter.cells, ['r3c3', 'r3c4', 'r3c5']) && r.penDragAfter.hl === null && r.penDragAfter.multiPressed === 'false', 'phase0 pen: pen drag release keeps the selection, suppresses the click (no highlight switch); got ' + JSON.stringify(r.penDragAfter))
    classicAssert(errs, r.penTapDown && eq(r.penTapDown.cells, ['r4c4']) && r.penTapDown.hl === null && r.penTapFilled && eq(r.penTapFilled.cells, ['r4c4']) && r.penTapFilled.hl === 'highlight:2' && r.penTapFilled.multiPressed === 'false', 'phase0 pen: pen tap on filled r4c4 selects on press, then the tap click switches 高亮 to 2 (single selection kept); got down=' + JSON.stringify(r.penTapDown) + ' up=' + JSON.stringify(r.penTapFilled))
    classicAssert(errs, r.twoFinger && r.twoFinger.cells.length === 0 && r.twoFinger.multiPressed === 'false' && r.twoFingerAfter && r.twoFingerAfter.cells.length === 0 && r.twoFingerAfter.multiPressed === 'false', 'phase0 touch: two-finger hold must NOT trigger a long-press/selection/多选 (second finger cancels; trailing clicks dropped); got ' + JSON.stringify(r.twoFinger) + ' / ' + JSON.stringify(r.twoFingerAfter))
    classicAssert(errs, r.palm && r.palm.cells.length === 0 && r.palm.multiPressed === 'false' && r.palmAfter && r.palmAfter.cells.length === 0 && r.palmAfter.multiPressed === 'false', 'phase0.2 touch: a REAL palm-sized contact (170×170 > 140px threshold) is ignored and its release click dropped; got ' + JSON.stringify(r.palm) + ' / ' + JSON.stringify(r.palmAfter))
    classicAssert(errs, r.fatThumb && eq(r.fatThumb.cells, ['r4c4']) && r.fatThumb.hl === 'highlight:2' && r.fatThumb.multiPressed === 'false', 'phase0.2 touch: a fat-thumb contact (80×80, above the old 56px palm cutoff) is NOT ignored — tapping filled r4c4=2 selects + switches 高亮 2; got ' + JSON.stringify(r.fatThumb))
    classicAssert(errs, r.multiDrag && eq(r.multiDrag.cells, ['r3c1', 'r3c2', 'r3c4']) && r.multiDrag.multiPressed === 'true' && r.multiDrag.multiAttr === 'true' && /已选 3 格/.test(r.multiDrag.text || ''), 'phase0 touch: 多选 ON + drag r3c1→r3c2→r3c4 paints 3 cells (r3c3 skipped; not a rectangle), 多选 stays ON; got ' + JSON.stringify(r.multiDrag))
    classicAssert(errs, r.multiDragAfter && eq(r.multiDragAfter.cells, ['r3c1', 'r3c2', 'r3c4']) && r.multiDragAfter.multiPressed === 'true', 'phase0 touch: 多选 ON drag suppresses the trailing click (selection stays 3, 多选 stays ON); got ' + JSON.stringify(r.multiDragAfter))
    classicAssert(errs, r.oneShotFill && r.oneShotFill.r3c1 === '9' && r.oneShotFill.r3c2 === '9' && eq(r.oneShotFill.cells, ['r3c1', 'r3c2']) && r.oneShotFill.multiPressed === 'false' && r.oneShotFill.hlVals.includes('r3c1') && r.oneShotFill.hlVals.includes('r3c2') && r.oneShotFill.hlOpt === 'digit:9', 'phase0 touch: filling 9 on a pen-dragged 2-cell one-shot selection switches 高亮 0→9 (both 9s highlighted) and KEEPS the selection (only 多选 ON boxes clear on highlight switch); got ' + JSON.stringify(r.oneShotFill))
    classicAssert(errs, r.ctrl4 && eq(r.ctrl4.cells, ['r1c1', 'r1c2', 'r1c3', 'r5c5']) && r.ctrl4.multiPressed === 'false' && r.ctrlHl && eq(r.ctrlHl.cells, ['r1c1', 'r1c2', 'r1c3', 'r5c5']) && r.ctrlHl.hl === 'highlight:4' && r.ctrlHl.multiPressed === 'false', 'phase0 touch: Ctrl pure selection (4 cells, 多选 OFF) is PRESERVED across H+4 highlight switch; got ' + JSON.stringify(r.ctrl4) + ' / ' + JSON.stringify(r.ctrlHl))
    classicAssert(errs, r.shiftRect && eq(r.shiftRect.cells, ['r3c1', 'r3c2', 'r3c3']) && r.shiftRect.multiPressed === 'false' && r.shiftRect.selMulti === 'true' && /已选 3 格/.test(r.shiftRect.text || ''), 'phase0 touch: Shift+click rectangle r3c1→r3c3 remains a desktop pure-selection shortcut (多选 stays OFF); got ' + JSON.stringify(r.shiftRect))
    classicAssert(errs, r.givenDigit && eq(r.givenDigit.cells, ['r4c4']) && r.givenDigit.hlOpt === 'digit:6' && r.givenDigit.r4c4 === '2' && r.givenDigit.multiPressed === 'false', 'phase0.1: 填数 mode with a locked given selected (r4c4=2) → digit 6 falls back to 高亮 6 (pressed digit:6; no fill, given stays 2; before: all 1–9 disabled no-ops); got ' + JSON.stringify(r.givenDigit))
    add('phase0 触控/笔手势 (2026-12-27 late 更新；续四：选中不再画 peer 灰底 peers=0): 触屏按住已填格 250/490/550/640ms 期间不选中/不多选/不高亮（无长按计时器/一次性涂抹；松手=慢轻点→高亮切到该数字）；手指拖动（多选 OFF）不再是涂抹路径（滚动/放弃，不选中）；笔按下即选 + 笔拖逐格加选（2 格）不切高亮；笔点已填格切高亮；+9px 手指漂移轻点仍算轻点并切高亮；80×80 胖手指接触不再被当手掌（仍选中+切高亮）；170×170 真手掌忽略；双指按住不选中/不多选；多选 ON 拖动逐格加选（3 格）；笔拖 2 格选区填 9 后高亮 0→9 且选区保留；填数页只选给定格时数字键回退为高亮；Ctrl 纯选择跨 H+4 保留；Shift+点击矩形保留', errs.length === 0, 'hold 250–640ms: no selection/多选/高亮; release slow-tap → r4c4 + 高亮 2; finger drag = no paint; pen drag = one-shot path; fat thumb 80×80 taps, palm 170×170 ignored; 多选 ON drag paints 3 (r3c3 skipped); pen 2-cell selection + fill 9 keeps selection; Ctrl/Shift pure selection kept; given r4c4 + digit 6 → highlight 6, r4c4 stays 2', errs)
  }

  // ---- 重做 = 题目最初 on a snapshot-base classic card: base carries user values/
  // candidates/candColors; 重做 strips them to bare givens (NOT the snapshot), stays
  // clean across refresh, then edits/undo work from that original base. ----
  {
    const errs = []
    const spec = {
      id: 'MfRestart', variant: 'classic', title: '重做 题目最初', subtitle: 'snapshot base with progress',
      givens: { r1c1: 5, r2c2: 3, r5c5: 7 },
      values: { r1c2: 2, r3c1: 4 }, candidates: { r4c1: [1, 6], r8c8: [7] }, candColors: { r4c1: { '6': 'green' } },
    }
    const text = JSON.stringify(spec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure'); const svg = fig.querySelector('svg[data-sb-svg]');
      const btn = fig.querySelector('[data-sb-reset]'); const fb = fig.querySelector('[data-sb-tag-feedback]'); const tv = fig.querySelector('[data-sb-tag-value]');
      const val = (cell) => { const el = svg.querySelector('text[data-sb-value="' + cell + '"]'); return el ? el.textContent : null };
      const hist = fig.querySelector('[data-sb-history]');
      return {
        tag: tv ? tv.textContent : null, values: svg.querySelectorAll('text[data-sb-value]').length,
        r1c2: val('r1c2'), r3c1: val('r3c1'), r1c1: val('r1c1'),
        cands: [...svg.querySelectorAll('text[data-sb-candidate]')].map((e) => e.getAttribute('data-sb-candidate')).sort(),
        candBoxes: svg.querySelectorAll('[data-sb-cand-box]').length, candGreen: [...svg.querySelectorAll('[data-sb-cand-box]')].filter((e) => e.getAttribute('data-sb-cand-box-color') === 'green').length,
        edited: Boolean(fig.querySelector('[data-sb-edited]')), bar: Boolean(hist),
        steps: hist ? Number(hist.getAttribute('data-sb-history-steps')) : 0,
        blocks: hist ? [...hist.querySelectorAll('[data-sb-history-block]')].map((e) => ({ label: e.getAttribute('data-sb-history-label'), kind: e.getAttribute('data-sb-history-kind'), current: e.getAttribute('data-sb-history-current') === 'true' })) : [],
        draft: Object.keys(localStorage).filter((k) => k.indexOf('sudoku-board:edit') === 0),
        reset: btn ? { label: btn.textContent, disabled: btn.disabled, title: btn.title } : null, fb: fb ? fb.textContent : '',
        figureOverflow: Math.max(0, fig.scrollWidth - fig.clientWidth), bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    })()`)
    const openToolbar = async () => {
      let p = await probe()
      if (!p.reset) { await clickCell('r4c1'); await sleep2(180); p = await probe() }
      return p
    }
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(260)
    await clickCell('r4c1'); await sleep2(160)
    const base = await probe()
    classicAssert(errs, rendered && rendered.ok && base.tag === '@MfRestart#1e89f7dc' && base.values === 5 && base.r1c2 === '2' && base.r3c1 === '4' && base.cands.length === 3 && base.candGreen === 1 && base.edited === false && base.reset && /^重做(B)?$/.test(base.reset.label) && base.reset.disabled === false && /题目最初/.test(base.reset.title) && base.bar === false && base.steps === 0, 'snapshot-base card starts at 5 values (3 givens + 2 source fills) + 3 candidates + 1 candColor; 重做 enabled despite edited=false (base != 题目最初); got ' + JSON.stringify(base))
    // 重做 (2026-12-27 late): ONE click strips the snapshot to bare givens AND appends a 重启
    // node at the timeline end (开始 → 重启; 重启 current); no armed/confirm state.
    classicAssert(errs, await clickSel('[data-sb-reset]', 'figure'), '重做 click (single click, no confirm)')
    await sleep2(440)
    const restarted = await openToolbar()
    classicAssert(errs, restarted.values === 3 && restarted.r1c1 === '5' && restarted.r1c2 === null && restarted.r3c1 === null && restarted.cands.length === 0 && restarted.candBoxes === 0 && restarted.candGreen === 0 && restarted.tag === '@MfRestart#3e69ce72' && restarted.edited === false && restarted.reset && /^重做(B)?$/.test(restarted.reset.label) && restarted.reset.disabled === true && restarted.bar === true && restarted.steps === 1 && restarted.blocks.length === 2 && restarted.blocks[0].label === '开始' && restarted.blocks[1].label === '重启' && restarted.blocks[1].kind === 'restart' && restarted.blocks[1].current === true && restarted.draft.some((k) => k.indexOf('sudoku-board:edit:v1:') === 0) && /已重做/.test(restarted.fb) && /重启/.test(restarted.fb) && restarted.figureOverflow === 0 && restarted.bodyOverflow === 0, 'single 重做 click on snapshot base = 题目最初: only 3 givens, 0 candidates/candColors, tag @MfRestart#3e69ce72 (not base 1e89f7dc), edited=false, 重做 disabled; timeline 开始→重启 (重启 current, steps=1); draft keeps the timeline; got ' + JSON.stringify(restarted))
    // refresh (keepStorage): the clean 题目最初 state persists instead of reverting to the snapshot base.
    await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760, { keepStorage: true })')
    await sleep2(300)
    const reloaded = await openToolbar()
    classicAssert(errs, reloaded.values === 3 && reloaded.r1c2 === null && reloaded.r3c1 === null && reloaded.cands.length === 0 && reloaded.tag === '@MfRestart#3e69ce72' && reloaded.edited === false && reloaded.reset && reloaded.reset.disabled === true && reloaded.bar === true && reloaded.steps === 1 && reloaded.blocks.length === 2 && reloaded.blocks[1].label === '重启' && reloaded.blocks[1].current === true && reloaded.draft.some((k) => k.indexOf('sudoku-board:edit:v1:') === 0), 'refresh after 重做 keeps 题目最初 + timeline 开始→重启 (重启 current, 3 givens, 0 candidates, @MfRestart#3e69ce72, disabled 重做; draft kept); got ' + JSON.stringify(reloaded))
    // edit after restart: history starts from 题目最初; fill → edited/tag/reset enabled; undo → back to 题目最初 & disabled.
    await clickCell('r1c2'); await pressKey('q'); await pressKey('2'); await sleep2(280)
    const filled = await probe()
    classicAssert(errs, filled.values === 4 && filled.r1c2 === '2' && filled.tag !== '@MfRestart#3e69ce72' && filled.tag !== base.tag && filled.edited === true && filled.reset && filled.reset.disabled === false && filled.bar === true && filled.steps === 2 && filled.blocks.length === 3 && filled.blocks[1].label === '重启' && filled.blocks[2].label === '填 r1c2=2' && filled.blocks[2].current === true, 'edit after 重做: fill r1c2=2 → 4 values, new tag, edited, 重做 re-enabled, timeline 开始→重启→填 r1c2=2; got ' + JSON.stringify(filled))
    await pressKey('z'); await sleep2(280)
    const undone = await openToolbar()
    classicAssert(errs, undone.values === 3 && undone.r1c2 === null && undone.tag === '@MfRestart#3e69ce72' && undone.edited === false && undone.reset && undone.reset.disabled === true && undone.bar === true && undone.steps === 3 && undone.blocks.length === 3 && undone.blocks[0].label === '重启' && undone.blocks[1].label === '填 r1c2=2' && undone.blocks[2].label === '撤销：填 r1c2=2' && undone.blocks[2].kind === 'undo' && undone.blocks[2].current === true, 'undo after restart edit returns to 题目最初 / 重启 (3 givens, @MfRestart#3e69ce72, edited false, 重做 disabled; timeline 开始→重启→填→撤销：填 r1c2=2); got ' + JSON.stringify(undone))
    add('classic 重做 = 题目最初（快照底卡，单次点击 + 时间轴「重启」）: 当卡片底座本身带用户填数/候选/候选色（如 sidebar 从最新快照载入）时，重做不是回到快照底座，而是清空到只剩固定给定（经典盘）；重做前即使 edited=false 也可用；点一次立即生效（无两步确认）并在时间轴末尾追加「重启」节点（开始→重启，旧步骤保留、草稿保留时间轴）；清空候选/候选色；已改灭、重做禁用、tag 变回纯给定；刷新后保持题目最初 + 时间轴（草稿记住该状态而非快照底座）；之后编辑/撤销从「重启」起算（填→撤销：填 回到重启）', errs.length === 0, 'base @MfRestart#1e89f7dc 5 values + 3 candidates + 1 green box; single click → 3 givens/0 candidates/0 boxes/@MfRestart#3e69ce72/edited false/重做 disabled + timeline 开始→重启 (重启 current, draft kept); keepStorage refresh keeps 题目最初+时间轴; fill r1c2=2 → 开始→重启→填 edited+重做 enabled; Z → 撤销：填 r1c2=2 回到重启 (3 givens @MfRestart#3e69ce72 & disabled)', errs)
  }

  // ---- 链 tool 撤销: explicit 撤销 button in the 强链/弱链 row + numeric key 6.
  // Uses the SAME unified history as the info-row 撤销/Z (recorded 撤销：… node);
  // a pending source with no chain edit on top is cancelled; 清除 can be undone. ----
  {
    const errs = []
    const spec = {
      id: 'MfLinkUndo', variant: 'classic', title: '链撤销 test',
      givens: { r1c1: 5, r2c2: 3, r5c5: 7 },
      candidates: { r1c2: [1, 2], r1c3: [1, 2] },
      candColors: { r1c2: { 1: 'green' } },
    }
    const text = JSON.stringify(spec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure'); const svg = fig.querySelector('svg[data-sb-svg]');
      const bar = fig.querySelector('[data-sb-history]'); const fb = fig.querySelector('[data-sb-tag-feedback]');
      const attr = (el, a) => el ? el.getAttribute(a) : null;
      const nodes = bar ? [...bar.querySelectorAll('[data-sb-history-node]')] : [];
      const undoBtn = fig.querySelector('[data-sb-option="link:undo"]');
      const shared = fig.querySelector('[data-sb-undo]');
      const srcEl = svg.querySelector('[data-sb-link-source]');
      const firstCand = svg.querySelector('[data-sb-candidate]');
      const firstVal = svg.querySelector('[data-sb-value]');
      const firstBox = svg.querySelector('[data-sb-cand-box]');
      const linkEls = [...svg.querySelectorAll('[data-sb-link]')];
      const dotEls = [...svg.querySelectorAll('[data-sb-link-dot]')];
      const maskEls = [...svg.querySelectorAll('[data-sb-cand-mask]')];
      const greenBox = svg.querySelector('[data-sb-cand-box="r1c2:1"]');
      const greenMask = svg.querySelector('[data-sb-cand-mask="r1c2:1"]');
      const plainMask = svg.querySelector('[data-sb-cand-mask="r1c2:2"]');
      const greenGlyph = svg.querySelector('[data-sb-candidate="r1c2:1"]');
      const follows = (a, b) => Boolean(a && b && (a.compareDocumentPosition(b) & 4));
      return {
        activeTab: (fig.querySelector('[data-sb-tool][aria-pressed="true"]') || {}).getAttribute ? fig.querySelector('[data-sb-tool][aria-pressed="true"]').getAttribute('data-sb-tool') : null,
        options: [...fig.querySelectorAll('[data-sb-option]')].map((el) => el.getAttribute('data-sb-option')),
        links: linkEls.length,
        linkBelowDigits: linkEls.length > 0 && linkEls.every((el) => follows(el, firstCand) && follows(el, firstVal)) && dotEls.every((el) => follows(el, firstCand) && follows(el, firstVal)),
        linkAboveBoxes: Boolean(firstBox && linkEls.length > 0 && linkEls.every((el) => follows(firstBox, el)) && dotEls.every((el) => follows(firstBox, el))),
        masks: maskEls.length,
        linkBelowMasks: linkEls.length > 0 && maskEls.length > 0 && linkEls.every((el) => maskEls.every((m) => follows(el, m))) && dotEls.every((el) => maskEls.every((m) => follows(el, m))),
        masksBelowDigits: maskEls.length > 0 && maskEls.every((m) => follows(m, firstCand)),
        boxedMask: greenMask && greenBox && greenGlyph ? {
          kind: greenMask.getAttribute('data-sb-cand-mask-kind'), fill: greenMask.getAttribute('fill'), boxFill: greenBox.getAttribute('fill'),
          aboveBox: follows(greenBox, greenMask), belowGlyph: follows(greenMask, greenGlyph), plainKind: plainMask ? plainMask.getAttribute('data-sb-cand-mask-kind') : null,
          plainFill: plainMask ? plainMask.getAttribute('fill') : null, boxCount: svg.querySelectorAll('[data-sb-cand-box]').length,
        } : null,
        sourceAboveDigits: Boolean(srcEl && follows(firstCand, srcEl)),
        source: srcEl ? attr(srcEl, 'data-sb-link-source') : null,
        undo: undoBtn ? { label: undoBtn.textContent, disabled: undoBtn.disabled, title: undoBtn.title } : null,
        sharedUndo: shared ? { disabled: shared.disabled } : null,
        bar: bar ? { count: Number(attr(bar, 'data-sb-history-count')), labels: nodes.map((n) => attr(n, 'data-sb-history-label')) } : null,
        fb: fb ? fb.textContent : '',
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(260)
    await clickCell('r1c2')
    await pressKey('a')
    await sleep2(180)
    const initial = await probe()
    classicAssert(errs, rendered && rendered.ok && initial.activeTab === 'link' && JSON.stringify(initial.options) === JSON.stringify(['linkkind:strong', 'linkkind:weak', 'linkkind:auto', 'link:hide', 'link:clear', 'link:undo', 'link:grouped']) && initial.undo && initial.undo.label === '撤销' && initial.undo.disabled === true && initial.links === 0 && initial.source === null && initial.sharedUndo && initial.sharedUndo.disabled === true && initial.bar === null, '链 options = 7 incl 撤销 + 分组; 撤销 disabled at start (no chain/source/history); got ' + JSON.stringify(initial))
    // pending source only → 撤销 enabled; clicking cancels the source (no history node)
    await clickSel('[data-sb-candidate-hit="r1c2:1"]', 'figure'); await sleep2(180)
    const pending = await probe()
    classicAssert(errs, pending.links === 0 && pending.source === 'r1c2:1' && pending.undo.disabled === false && pending.sharedUndo.disabled === true && /链起点 r1c2:1/.test(pending.fb), 'pending source: 链撤销 enabled even without history; got ' + JSON.stringify(pending))
    classicAssert(errs, await clickSel('[data-sb-option="link:undo"]', 'figure'), 'click 链撤销 (pending source)')
    await sleep2(200)
    const cancelled = await probe()
    classicAssert(errs, cancelled.source === null && cancelled.links === 0 && cancelled.undo.disabled === true && cancelled.bar === null && /已取消链起点/.test(cancelled.fb), '链撤销 with only a pending source cancels the source (no edit, no timeline node); got ' + JSON.stringify(cancelled))
    // add strong link → 撤销 enabled; click it → shared unified undo appends 撤销：链 …
    await clickSel('[data-sb-candidate-hit="r1c2:1"]', 'figure'); await clickSel('[data-sb-candidate-hit="r1c2:2"]', 'figure'); await sleep2(220)
    const added = await probe()
    classicAssert(errs, added.links === 1 && added.source === 'r1c2:2' && added.undo.disabled === false && added.sharedUndo.disabled === false && added.bar && added.bar.count === 2 && JSON.stringify(added.bar.labels) === JSON.stringify(['开始', '链 强 r1c2:1 — r1c2:2']), 'strong link added: 1 link, source r1c2:2, undo enabled, history node 链 强…; got ' + JSON.stringify(added))
    classicAssert(errs, added.linkBelowDigits === true && added.linkAboveBoxes === true && added.sourceAboveDigits === true, 'z-order: chain path + endpoint dots render ABOVE candidate background boxes (visible on colour/双值 boxes) yet BELOW candidate digits and placed values, so numbers stay readable; hollow source ring frames the source above digits; got ' + JSON.stringify({ below: added.linkBelowDigits, aboveBoxes: added.linkAboveBoxes, srcAbove: added.sourceAboveDigits }))
    classicAssert(errs, added.masks === 4 && added.linkBelowMasks === true && added.masksBelowDigits === true && added.boxedMask && added.boxedMask.kind === 'box' && added.boxedMask.fill === added.boxedMask.boxFill && added.boxedMask.aboveBox === true && added.boxedMask.belowGlyph === true && added.boxedMask.plainKind === 'cell' && added.boxedMask.plainFill && added.boxedMask.boxCount === 1, 'fake background masks: one non-persisted path per candidate (4), ABOVE the chain layer and BELOW the glyphs; boxed r1c2:1 mask matches the real box fill (border kept), unboxed r1c2:2 uses the cell background fill; no extra data-sb-cand-box; got ' + JSON.stringify({ masks: added.masks, linkBelowMasks: added.linkBelowMasks, masksBelowDigits: added.masksBelowDigits, boxedMask: added.boxedMask }))
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-link-masks-760.png')))
    classicAssert(errs, await clickSel('[data-sb-option="link:undo"]', 'figure'), 'click 链撤销 after adding link')
    await sleep2(240)
    const undone = await probe()
    classicAssert(errs, undone.links === 0 && undone.source === null && /已撤销：链 强 r1c2:1 — r1c2:2/.test(undone.fb) && /已记入时间轴/.test(undone.fb) && undone.bar && undone.bar.count === 3 && JSON.stringify(undone.bar.labels) === JSON.stringify(['开始', '链 强 r1c2:1 — r1c2:2', '撤销：链 强 r1c2:1 — r1c2:2']) && undone.undo.disabled === true && undone.sharedUndo.disabled === true, '链撤销 uses unified history: removes the link, appends 撤销：链 强… (recorded), then disables (effective stack back at 开始); got ' + JSON.stringify(undone))
    // numeric key 6 undoes a freshly added link (same handler)
    await clickSel('[data-sb-candidate-hit="r1c2:1"]', 'figure'); await clickSel('[data-sb-candidate-hit="r1c2:2"]', 'figure'); await sleep2(200)
    const added2 = await probe()
    await pressKey('6'); await sleep2(240)
    const undoneKey = await probe()
    classicAssert(errs, added2.links === 1 && undoneKey.links === 0 && /已撤销：链 强 r1c2:1 — r1c2:2/.test(undoneKey.fb) && undoneKey.bar && undoneKey.bar.count === 5 && undoneKey.bar.labels[2] === '撤销：链 强 r1c2:1 — r1c2:2' && undoneKey.undo.disabled === true, 'numeric key 6 in link mode triggers 链撤销; got ' + JSON.stringify({ added: added2.links, links: undoneKey.links, bar: undoneKey.bar, fb: undoneKey.fb }))
    // clear then chain undo restores the cleared link (records 撤销：清除全部链)
    await clickSel('[data-sb-candidate-hit="r1c2:1"]', 'figure'); await clickSel('[data-sb-candidate-hit="r1c2:2"]', 'figure'); await sleep2(200)
    classicAssert(errs, await clickSel('[data-sb-option="link:clear"]', 'figure'), 'click 清除')
    await sleep2(220)
    const cleared = await probe()
    classicAssert(errs, cleared.links === 0 && cleared.undo.disabled === false && cleared.sharedUndo.disabled === false && /已清除全部链/.test(cleared.fb), '清除 leaves 链撤销 enabled (history top = 清除全部链); got ' + JSON.stringify(cleared))
    classicAssert(errs, await clickSel('[data-sb-option="link:undo"]', 'figure'), 'click 链撤销 after 清除')
    await sleep2(240)
    const clearedUndone = await probe()
    classicAssert(errs, clearedUndone.links === 1 && /已撤销：清除全部链/.test(clearedUndone.fb) && /已记入时间轴/.test(clearedUndone.fb) && clearedUndone.bar && clearedUndone.bar.count === 8 && clearedUndone.bar.labels[2] === '撤销：清除全部链' && clearedUndone.undo.disabled === false && clearedUndone.sharedUndo.disabled === false, '链撤销 after 清除 restores the link via unified history and records 撤销：清除全部链; got ' + JSON.stringify({ links: clearedUndone.links, bar: clearedUndone.bar, fb: clearedUndone.fb, undo: clearedUndone.undo, sharedUndo: clearedUndone.sharedUndo }))
    classicAssert(errs, await clickSel('[data-sb-option="link:undo"]', 'figure'), 'click 链撤销 again (undo restored link)')
    await sleep2(240)
    const twiceUndone = await probe()
    classicAssert(errs, twiceUndone.links === 0 && /已撤销：链 强 r1c2:1 — r1c2:2/.test(twiceUndone.fb) && twiceUndone.bar && twiceUndone.bar.count === 9 && twiceUndone.bar.labels[2] === '撤销 ×2', '链撤销 again walks further back via the same unified history (two consecutive undo nodes aggregate 撤销 ×2); got ' + JSON.stringify({ links: twiceUndone.links, bar: twiceUndone.bar, fb: twiceUndone.fb }))
    add('classic 链撤销: 强链/弱链选项行新增「撤销」第 6 项 + 数字键 6 — 与信息行「撤销」/ Z 共用统一历史（追加 撤销：链… / 撤销：清除全部链 记录）；可连续回退链；清除可用链撤销恢复；仅选起点（无编辑）时撤销取消起点且不记时间轴；无链/无起点/无可撤销时禁用', errs.length === 0, '7 options incl link:undo + link:grouped; initial disabled; pending source enabled→click cancels (no node); add link → click 撤销 → 0 links + 撤销：链 强 r1c2:1 — r1c2:2; add again → key 6 undoes; clear → 链撤销 restores 1 link + 撤销：清除全部链; click 撤销 again undoes restored link; 撤销 feedback 已重做/已记入时间轴; unified stack', errs)
  }

  // ---- grouped chain endpoints (Grouped X-Chain / 超X链): the 分组 state button builds a
  // same-digit candidate group draft, commits it as a chain endpoint on the second press,
  // and supports group→group / group→single / single→group strong+weak links, draft preview,
  // dedicated group frames + member rings + 组N badges, accent grouped-source frame, and
  // Escape cancelling a draft/source without touching the links.
  {
    const errs = []
    const spec = {
      id: 'MfGrouped', variant: 'classic', title: 'Grouped X-Chain probe',
      givens: { r5c5: 5 },
      candidates: {
        r1c2: [3, 4, 6], r1c4: [3, 8], r1c5: [3, 5, 6],
        r2c1: [3, 6], r2c5: [3, 8], r2c7: [3, 6], r2c9: [3, 6],
        r3c2: [3, 4, 6], r4c4: [3, 8],
        r6c5: [3, 5, 7, 9], r6c9: [3, 5, 6, 7],
      },
    }
    const text = JSON.stringify(spec)
    const probe = async () => evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure'); const svg = fig.querySelector('svg[data-sb-svg]');
      const bar = fig.querySelector('[data-sb-history]'); const fb = fig.querySelector('[data-sb-tag-feedback]');
      const attr = (el, a) => el ? el.getAttribute(a) : null;
      const opt = fig.querySelector('[data-sb-option="link:grouped"]');
      const links = [...svg.querySelectorAll('[data-sb-link]')];
      const frames = [...svg.querySelectorAll('[data-sb-link-group]')];
      const rings = [...svg.querySelectorAll('[data-sb-link-group-member]')];
      const badges = [...svg.querySelectorAll('[data-sb-link-group-badge-text]')].map((e) => e.textContent);
      const srcEl = svg.querySelector('[data-sb-link-source]');
      return {
        activeTab: (() => { const el = fig.querySelector('[data-sb-tool][aria-pressed="true"]'); return el ? attr(el, 'data-sb-tool') : null })(),
        options: [...fig.querySelectorAll('[data-sb-option]')].map((el) => attr(el, 'data-sb-option')),
        grouped: opt ? { label: opt.textContent.trim(), pressed: attr(opt, 'aria-pressed'), draft: attr(opt, 'data-sb-group-draft-count'), flag: attr(opt, 'data-sb-link-grouped'), disabled: opt.disabled } : null,
        links: links.map((el) => ({ kind: attr(el, 'data-sb-link-kind'), from: attr(el, 'data-sb-link-from'), to: attr(el, 'data-sb-link-to'), shape: attr(el, 'data-sb-link-shape'), d: attr(el, 'd'), grouped: attr(el, 'data-sb-link-grouped'), fromGroup: attr(el, 'data-sb-link-from-group'), toGroup: attr(el, 'data-sb-link-to-group'), fromCand: attr(el, 'data-sb-link-from-candidates'), toCand: attr(el, 'data-sb-link-to-candidates'), shape: attr(el, 'data-sb-link-shape') })),
        frames: frames.map((el) => ({ id: attr(el, 'data-sb-link-group'), role: attr(el, 'data-sb-link-group-role'), draft: attr(el, 'data-sb-link-group-draft'), cands: attr(el, 'data-sb-link-group-candidates'), count: attr(el, 'data-sb-link-group-count'), stroke: attr(el, 'stroke'), dash: attr(el, 'stroke-dasharray') })),
        rings: rings.map((el) => ({ member: attr(el, 'data-sb-link-group-member'), role: attr(el, 'data-sb-link-group-role'), id: attr(el, 'data-sb-link-group-id') })),
        badges,
        source: srcEl ? { value: attr(srcEl, 'data-sb-link-source'), group: attr(srcEl, 'data-sb-link-source-group'), tag: srcEl.tagName } : null,
        bar: bar ? {
          count: Number(attr(bar, 'data-sb-history-count')), current: Number(attr(bar, 'data-sb-history-current')),
          labels: [...bar.querySelectorAll('[data-sb-history-node]')].map((n) => attr(n, 'data-sb-history-label')),
          currentLabel: (() => { const n = bar.querySelector('[data-sb-history-current="true"]'); return n ? attr(n, 'data-sb-history-label') : null })(),
        } : null,
        fb: fb ? fb.textContent : '', hasHistory: Boolean(bar),
        overflow: Math.max(0, fig.scrollWidth - fig.clientWidth), bodyOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    })()`)
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760)')
    await sleep2(260)
    await clickCell('r2c1'); await pressKey('a'); await sleep2(220)
    const init = await probe()
    classicAssert(errs, rendered && rendered.ok && init.activeTab === 'link' && JSON.stringify(init.options) === JSON.stringify(['linkkind:strong', 'linkkind:weak', 'linkkind:auto', 'link:hide', 'link:clear', 'link:undo', 'link:grouped']) && init.grouped && init.grouped.label === '分组' && init.grouped.pressed === 'false' && init.grouped.flag === 'false' && init.grouped.draft === '0' && init.links.length === 0 && init.frames.length === 0 && init.rings.length === 0 && init.badges.length === 0 && init.hasHistory === false, '分组 is the 7th chain option (state button, initially off); no group frames/rings/badges yet; got ' + JSON.stringify({ opts: init.options, g: init.grouped, f: init.frames.length }))
    // 1) group→group strong (row-2 four threes split 2+2): 分组 → click two members → 分组 commit source → 分组 → two members → 分组 commit link
    await pressKey('7'); await sleep2(140)
    const on = await probe()
    classicAssert(errs, on.grouped.pressed === 'true' && on.grouped.label === '分组' && on.grouped.draft === '0' && /分组：点同数字候选加入\/移出分组/.test(on.fb), '数字键 7 presses 分组: grouped state on, draft empty, feedback explains group building; got ' + JSON.stringify({ g: on.grouped, fb: on.fb }))
    await clickSel('[data-sb-candidate-hit="r2c1:3"]', 'figure'); await sleep2(300)
    const afterFirst = await probe()
    await clickSel('[data-sb-candidate-hit="r2c5:3"]', 'figure'); await sleep2(300)
    const draft1 = await probe()
    classicAssert(errs, afterFirst.grouped && afterFirst.grouped.label === '分组 1' && afterFirst.grouped.draft === '1' && afterFirst.frames.length === 1 && afterFirst.frames[0].id === 'r2c1:3' && afterFirst.frames[0].role === 'draft' && afterFirst.rings.length === 1 && JSON.stringify(afterFirst.badges) === JSON.stringify(['组1']) && /分组：已选 r2c1:3/.test(afterFirst.fb), 'first grouped member click immediately previews a 1-cell group draft (分组 1, ring, 组1 badge); got ' + JSON.stringify({ g: afterFirst.grouped, frames: afterFirst.frames, rings: afterFirst.rings, badges: afterFirst.badges, fb: afterFirst.fb }))
    classicAssert(errs, draft1.grouped.pressed === 'true' && draft1.grouped.label === '分组 2' && draft1.grouped.draft === '2' && draft1.frames.length === 1 && draft1.frames[0].role === 'draft' && draft1.frames[0].draft === 'true' && draft1.frames[0].cands === 'r2c1:3,r2c5:3' && draft1.frames[0].dash === '5 4' && draft1.rings.length === 2 && JSON.stringify(draft1.rings.map((r) => r.member)) === JSON.stringify(['r2c1:3', 'r2c5:3']) && draft1.badges.length === 1 && draft1.badges[0] === '组2' && draft1.links.length === 0 && /分组 \+r2c5:3（当前 2 个；再点「分组」提交为链端点）/.test(draft1.fb), 'group draft preview: 分组 2 pressed, dashed teal frame around r2c1+r2c5, 2 member rings, 组2 badge, no link yet; got ' + JSON.stringify({ g: draft1.grouped, frames: draft1.frames, rings: draft1.rings, badges: draft1.badges, fb: draft1.fb }))
    await pressKey('7'); await sleep2(220)
    const src1 = await probe()
    classicAssert(errs, src1.grouped.pressed === 'false' && src1.grouped.label === '分组' && src1.links.length === 0 && src1.frames.length === 1 && src1.frames[0].role === 'source' && src1.frames[0].dash === null && src1.source && src1.source.value === 'group:r2c1+r2c5:3' && src1.source.group === 'true' && src1.source.tag === 'path' && src1.rings.length === 2 && /分组起点 组3@r2c1\+r2c5/.test(src1.fb), 'second 分组 press commits the group as pending grouped source (accent frame, 组3 badge, dashed→solid); grouped state off; got ' + JSON.stringify({ g: src1.grouped, frames: src1.frames, src: src1.source, fb: src1.fb }))
    await pressKey('7'); await sleep2(140)
    await clickSel('[data-sb-candidate-hit="r2c7:3"]', 'figure'); await clickSel('[data-sb-candidate-hit="r2c9:3"]', 'figure'); await sleep2(200)
    const draft2 = await probe()
    classicAssert(errs, draft2.grouped.label === '分组 2' && draft2.frames.length === 2 && draft2.rings.length === 4 && JSON.stringify(draft2.badges) === JSON.stringify(['组2', '组2']) && draft2.links.length === 0 && draft2.frames.find((f) => f.id === 'r2c7+r2c9:3').role === 'draft', 'second group draft while a grouped source is pending: 2 frames (source r2c1+r2c5 + draft r2c7+r2c9), 4 rings, two 组2 badges; got ' + JSON.stringify({ frames: draft2.frames, rings: draft2.rings.length, badges: draft2.badges }))
    await pressKey('7'); await sleep2(260)
    const link1 = await probe()
    classicAssert(errs, link1.links.length === 1 && link1.links[0].kind === 'strong' && link1.links[0].from === 'r2c1+r2c5:3' && link1.links[0].to === 'r2c7+r2c9:3' && link1.links[0].grouped === 'true' && link1.links[0].fromGroup === 'true' && link1.links[0].toGroup === 'true' && link1.links[0].fromCand === 'r2c1:3,r2c5:3' && link1.links[0].toCand === 'r2c7:3,r2c9:3' && link1.links[0].shape === 'arc' && /Q/.test(link1.links[0].d || '') && link1.frames.length === 2 && link1.rings.length === 4 && JSON.stringify(link1.badges) === JSON.stringify(['组2', '组2']) && link1.source && link1.source.value === 'group:r2c7+r2c9:3' && link1.source.group === 'true' && /强链 组3@r2c1\+r2c5 — 组3@r2c7\+r2c9/.test(link1.fb) && link1.bar && link1.bar.count === 2 && link1.bar.current === 1 && link1.bar.currentLabel === '链 强 组3@r2c1+r2c5 — 组3@r2c7+r2c9', 'group↔group strong link (row-2 3s split 2+2): one path with grouped endpoint ids/candidates, 2 frames, 4 rings, two 组2 badges, source becomes target group; history node records grouped labels; got ' + JSON.stringify({ links: link1.links, frames: link1.frames, src: link1.source, bar: link1.bar, fb: link1.fb }))
    // 2) group→single weak: current grouped source r2c7+r2c9 → click r2c5:3 (sees both in row 2; 4 threes in row 2 → weak only)
    await clickSel('[data-sb-candidate-hit="r2c5:3"]', 'figure'); await sleep2(260)
    const link2 = await probe()
    classicAssert(errs, link2.links.length === 2 && link2.links[1].kind === 'weak' && link2.links[1].from === 'r2c7+r2c9:3' && link2.links[1].to === 'r2c5:3' && link2.links[1].grouped === 'true' && link2.links[1].fromGroup === 'true' && link2.links[1].toGroup === null && link2.links[1].toCand === null && link2.source && link2.source.value === 'r2c5:3' && link2.source.group === null && link2.frames.length === 2 && link2.rings.length === 4 && /弱链 组3@r2c7\+r2c9 — r2c5:3/.test(link2.fb) && link2.bar.count === 3 && link2.bar.current === 2 && link2.bar.currentLabel === '链 弱 组3@r2c7+r2c9 — r2c5:3', 'group→single weak link: group r2c7+r2c9 → r2c5:3 is weak (4 row-2 threes, no strong partition), source moves to single r2c5:3 (hollow ring), grouped labels in history; got ' + JSON.stringify({ links: link2.links, src: link2.source, bar: link2.bar, fb: link2.fb }))
    // 3) single→group: start a group, try an invalid pair first (draft preserved + error), fix members, commit → strong box-2 link
    await pressKey('7'); await sleep2(140)
    await clickSel('[data-sb-candidate-hit="r1c4:3"]', 'figure'); await clickSel('[data-sb-candidate-hit="r4c4:3"]', 'figure'); await sleep2(220)
    const draftInv = await probe()
    classicAssert(errs, draftInv.grouped.label === '分组 2' && draftInv.grouped.pressed === 'true' && draftInv.links.length === 2 && draftInv.frames.length === 3 && draftInv.rings.length === 6 && draftInv.frames.find((f) => f.id === 'r1c4+r4c4:3').role === 'draft', 'invalid-candidate group draft preview: 2 links stay, 3 frames (2 link groups + draft r1c4+r4c4), 6 rings; got ' + JSON.stringify({ frames: draftInv.frames, n: draftInv.links.length }))
    await pressKey('7'); await sleep2(260)
    const invalid = await probe()
    classicAssert(errs, invalid.links.length === 2 && invalid.grouped.pressed === 'true' && invalid.grouped.label === '分组 2' && invalid.grouped.draft === '2' && invalid.frames.length === 3 && invalid.bar.count === 3 && invalid.bar.current === 2 && /不能连链：.*分组弱链要求/.test(invalid.fb) && /分组草稿保留/.test(invalid.fb), 'committing an invalid group against r2c5:3 is rejected with the grouped weak-link explanation; draft and grouped state stay so the user can adjust; no history node; got ' + JSON.stringify({ g: invalid.grouped, fb: invalid.fb, bar: invalid.bar }))
    await clickSel('[data-sb-candidate-hit="r4c4:3"]', 'figure'); await sleep2(160)
    const removedMember = await probe()
    classicAssert(errs, removedMember.grouped.label === '分组 1' && removedMember.frames.length === 3 && removedMember.frames.find((f) => f.id === 'r1c4:3' && f.role === 'draft') && removedMember.rings.length === 5 && /已从分组移出 r4c4:3（当前 1 个）/.test(removedMember.fb), 'clicking a draft member removes it from the draft (分组 1; 1 ring for the remaining draft cell); got ' + JSON.stringify({ g: removedMember.grouped, frames: removedMember.frames, fb: removedMember.fb }))
    await clickSel('[data-sb-candidate-hit="r1c5:3"]', 'figure'); await sleep2(180)
    const fixed = await probe()
    classicAssert(errs, fixed.grouped.label === '分组 2' && fixed.frames.find((f) => f.id === 'r1c4+r1c5:3' && f.role === 'draft' && f.cands === 'r1c4:3,r1c5:3') && /分组 \+r1c5:3（当前 2 个；再点「分组」提交为链端点）/.test(fixed.fb), 'draft fixed to r1c4+r1c5 (box-2 group); got ' + JSON.stringify({ g: fixed.grouped, frames: fixed.frames, fb: fixed.fb }))
    await pressKey('7'); await sleep2(280)
    const link3 = await probe()
    classicAssert(errs, link3.links.length === 3 && link3.links[2].kind === 'strong' && link3.links[2].from === 'r2c5:3' && link3.links[2].to === 'r1c4+r1c5:3' && link3.links[2].grouped === 'true' && link3.links[2].toGroup === 'true' && link3.links[2].toCand === 'r1c4:3,r1c5:3' && link3.links[2].fromGroup === null && link3.frames.length === 3 && link3.rings.length === 6 && JSON.stringify(link3.badges) === JSON.stringify(['组2', '组2', '组2']) && link3.source && link3.source.value === 'group:r1c4+r1c5:3' && link3.source.group === 'true' && /强链 r2c5:3 — 组3@r1c4\+r1c5/.test(link3.fb) && link3.bar.count === 4 && link3.bar.current === 3 && link3.bar.currentLabel === '链 强 r2c5:3 — 组3@r1c4+r1c5' && JSON.stringify(link3.bar.labels) === JSON.stringify(['链 强 组3@r2c1+r2c5 — 组3@r2c7+r2c9', '链 弱 组3@r2c7+r2c9 — r2c5:3', '链 强 r2c5:3 — 组3@r1c4+r1c5']) && link3.overflow === 0 && link3.bodyOverflow === 0, 'single→group strong link (box-2 3s: r1c4+r1c5 + r2c5): 3 links (group↔group strong, group→single weak, single→group strong), 3 group frames, 6 rings, three 组2 badges, new source = box-2 group; timeline recent 3 grouped labels; no overflow; got ' + JSON.stringify({ links: link3.links, frames: link3.frames, badges: link3.badges, src: link3.source, bar: link3.bar, fb: link3.fb }))
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-links-grouped-760.png')))
    // Escape cancels a pending draft/source without touching links
    await pressKey('7'); await sleep2(120)
    await clickSel('[data-sb-candidate-hit="r2c1:3"]', 'figure'); await sleep2(200)
    const escDraft = await probe()
    classicAssert(errs, escDraft.grouped.pressed === 'true' && escDraft.grouped.label === '分组 1' && escDraft.links.length === 3 && escDraft.frames.length === 4 && escDraft.rings.length === 7, 'draft started again while a grouped source is pending: 3 links intact, 4 frames (3 links + 1-cell draft r2c1:3), 7 rings; got ' + JSON.stringify({ g: escDraft.grouped, frames: escDraft.frames.length, rings: escDraft.rings.length }))
    await pressKey('Escape'); await sleep2(240)
    const esc = await probe()
    classicAssert(errs, esc.grouped.pressed === 'false' && esc.grouped.label === '分组' && esc.grouped.draft === '0' && esc.links.length === 3 && esc.frames.length === 3 && esc.rings.length === 6 && esc.source === null && JSON.stringify(esc.badges) === JSON.stringify(['组2', '组2', '组2']) && esc.bar.count === 4 && esc.bar.current === 3 && esc.overflow === 0, 'Escape cancels the pending group draft + grouped source state, leaving all 3 grouped links/frames/rings intact; got ' + JSON.stringify({ g: esc.grouped, links: esc.links.length, frames: esc.frames.length, src: esc.source, bar: esc.bar }))
    add('classic 链分组端点 (Grouped X-Chain / 超X链): 链选项行第 7 项「分组」状态按钮（数字键 7）— 开启后点同数字候选组成分组草稿（虚线青框 + 成员环 + 组N 徽标），再点「分组」提交为链端点（单↔组 / 组↔组，强/弱/自动校验：组内全部候选与另一端互见=弱链；两端恰好覆盖某单元全部同数字候选=强链）；分组起点带 accent 框；无效分组保留草稿并说明原因；Escape 取消草稿/起点不动已连链', errs.length === 0, '7 options incl link:grouped; draft 2 → source group; group↔group strong row2; group→single weak; invalid draft rejected (draft kept); single→group strong box2; 3 links/3 frames/6 rings/组2×3; history grouped labels; Escape clears draft/source, links intact; no overflow', errs)
  }

  // ---- 链弧线绕开不相关候选数: a straight chord crossing unrelated candidates is
  // re-routed as a quadratic arc around them (best clean bow on the roomier side) ----
  {
    const errs = []
    const spec = {
      id: 'MfAvoid', variant: 'classic', title: '链弧线绕开 test',
      givens: { r5c5: 9 },
      candidates: { r1c1: [1], r1c2: [1, 2, 3], r1c3: [1] },
    }
    const rendered = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(JSON.stringify(spec)) + ', 760)')
    await sleep2(260)
    await clickCell('r1c1')
    await pressKey('a')
    await sleep2(180)
    await clickSel('[data-sb-candidate-hit="r1c1:1"]', 'figure')
    await clickSel('[data-sb-candidate-hit="r1c3:1"]', 'figure')
    await sleep2(260)
    const probe = await evalAsync(cdp, `(() => {
      const fig = document.querySelector('.chat figure'); const svg = fig.querySelector('svg[data-sb-svg]'); const fb = fig.querySelector('[data-sb-tag-feedback]');
      const link = svg.querySelector('[data-sb-link]');
      const cands = [...svg.querySelectorAll('[data-sb-candidate]')].map((el) => ({ id: el.getAttribute('data-sb-candidate'), x: Number(el.getAttribute('x')), y: Number(el.getAttribute('y')) }));
      const src = svg.querySelector('[data-sb-link-source]');
      return {
        activeTab: (fig.querySelector('[data-sb-tool][aria-pressed="true"]') || {}).getAttribute ? fig.querySelector('[data-sb-tool][aria-pressed="true"]').getAttribute('data-sb-tool') : null,
        count: svg.querySelectorAll('[data-sb-link]').length,
        kind: link ? link.getAttribute('data-sb-link-kind') : null,
        shape: link ? link.getAttribute('data-sb-link-shape') : null,
        avoid: link ? link.getAttribute('data-sb-link-avoid') : null,
        d: link ? link.getAttribute('d') : null,
        dots: svg.querySelectorAll('[data-sb-link-dot]').length,
        source: src ? src.getAttribute('data-sb-link-source') : null,
        cands, fb: fb ? fb.textContent : '',
      };
    })()`)
    const valid = rendered && rendered.ok && probe.activeTab === 'link' && probe.count === 1 && probe.kind === 'weak' && probe.dots === 2 && probe.source === 'r1c3:1' && /弱链 r1c1:1 — r1c3:1/.test(probe.fb || '')
    classicAssert(errs, valid, 'weak link r1c1:1 → r1c3:1 added (auto weak; 1 appears 3× in row 1/box 1); got ' + JSON.stringify(probe))
    classicAssert(errs, probe.shape === 'arc' && probe.avoid === 'true' && /^M[-\d.]+ [-\d.]+Q[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+$/.test(probe.d || '') && !/L/.test(probe.d || ''), 'straight chord crosses r1c2 candidates 1/2/3 → path becomes a quadratic arc marked data-sb-link-avoid; got ' + JSON.stringify({ shape: probe.shape, avoid: probe.avoid, d: probe.d }))
    const m = /^M([-\d.]+) ([-\d.]+)Q([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)$/.exec(probe.d || '')
    const pos = Object.fromEntries((probe.cands || []).map((c) => [c.id, c]))
    if (m && pos['r1c1:1'] && pos['r1c3:1'] && pos['r1c2:1'] && pos['r1c2:2'] && pos['r1c2:3']) {
      const [ax, ay, cx, cy, bx, by] = m.slice(1).map(Number)
      const sample = (px, py) => {
        let best = Infinity
        for (let i = 0; i <= 240; i += 1) {
          const t = i / 240; const u = 1 - t
          const qx = u * u * ax + 2 * u * t * cx + t * t * bx
          const qy = u * u * ay + 2 * u * t * cy + t * t * by
          best = Math.min(best, Math.hypot(px - qx, py - qy))
        }
        return best
      }
      const ds = ['r1c2:1', 'r1c2:2', 'r1c2:3'].map((id) => ({ id, d: Number(sample(pos[id].x, pos[id].y).toFixed(2)) }))
      classicAssert(errs, Math.abs(ax - pos['r1c1:1'].x) < 0.02 && Math.abs(ay - pos['r1c1:1'].y) < 0.02 && Math.abs(bx - pos['r1c3:1'].x) < 0.02 && Math.abs(by - pos['r1c3:1'].y) < 0.02, 'arc endpoints are exactly r1c1:1 and r1c3:1; got ' + JSON.stringify({ a: [ax, ay], b: [bx, by] }))
      classicAssert(errs, ds.every((o) => o.d > 9.8), 'avoiding arc clears all three unrelated r1c2 candidates (sample distance > plate half 8 + stroke half 1.6): ' + JSON.stringify(ds))
      classicAssert(errs, Math.abs(cy - (ay + by) / 2) > 20, 'arc bows clearly off the straight chord (control point well below row 1); got control y ' + cy)
    } else classicAssert(errs, false, 'arc path/positions parse failed: ' + JSON.stringify(probe))
    shots.push(await classicShot(cdp, path.join(outDir, 'classic-mefr-link-avoid-760.png')))
    add('classic 链弧线绕开不相关候选数: r1c1:1 → r1c3:1 直线会穿过 r1c2 的候选 1/2/3 → 自动改画二次弧线绕开（Q 路径 + data-sb-link-avoid）并贴着两端点起止；半径/弧顶在空格内，后端的候选也保持间距；弱链虚线橙', errs.length === 0, '1 weak dashed link; shape=arc; avoid=true; d=M…Q…; endpoints r1c1:1/r1c3:1; min sample distance to r1c2:1/2/3 > 9.8; control bows >20px off chord', errs)
  }

  await runP2Checks({ cdp, evalAsync, sleep2, add, classicAssert, seedText })
  await runP12Checks({ cdp, evalAsync, sleep2, clickCell, pressKey, clickSel, add, classicAssert })

  {
    const errs = cdp.errorEvents.slice(errMark).map((e) => e.source + ': ' + e.text)
    add('classic errors', errs.length === 0, 'no CDP exceptions/console errors', errs)
  }

  const ok = checks.every((c) => c.ok)
  return { ok, checks, shots: shots.map((s) => ({ path: s.path, width: s.pngWidth, height: s.pngHeight, bytes: s.bytes })) }
}

/* ------------------------------- P2 multi-card listener/theme/pin gating (issue #7) */

async function runP2Checks(ctx) {
  const { cdp, evalAsync, sleep2, add, classicAssert, seedText } = ctx
  const errs = []
  // Instrument BEFORE mounting: track MutationObserver instances, active listeners
  // (add/removeEventListener) + invocation counts, and active intervals.
  await evalAsync(cdp, `(() => {
    const p = { mos: [], recs: [], intervals: [] };
    const OrigMO = window.MutationObserver;
    const origSetIntervalRaw = window.setInterval;
    const origClearIntervalRaw = window.clearInterval;
    window.MutationObserver = class TrackedMutationObserver extends OrigMO {
      constructor(cb) { super(cb); this.__off = false; p.mos.push(this); }
      disconnect() { this.__off = true; return super.disconnect(); }
    };
    const origAdd = EventTarget.prototype.addEventListener;
    const origRemove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (typeof fn !== 'function') return origAdd.call(this, type, fn, opts);
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      let rec = p.recs.find((r) => r.target === this && r.type === type && r.fn === fn && r.capture === capture);
      if (!rec) {
        const wrapped = function (event) { rec.calls += 1; return fn.call(this, event); };
        rec = { target: this, type: type, fn: fn, capture: capture, calls: 0, wrapped: wrapped };
        p.recs.push(rec);
      }
      return origAdd.call(this, type, rec.wrapped, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      const idx = p.recs.findIndex((r) => r.target === this && r.type === type && r.fn === fn && r.capture === capture);
      if (idx >= 0) { const rec = p.recs[idx]; p.recs.splice(idx, 1); return origRemove.call(this, type, rec.wrapped, opts); }
      return origRemove.call(this, type, fn, opts);
    };
    const origSetInterval = window.setInterval.bind(window);
    const origClearInterval = window.clearInterval.bind(window);
    window.setInterval = function (fn, ms) { const id = origSetInterval(fn, ms); p.intervals.push({ id: id, ms: ms }); return id; };
    window.clearInterval = function (id) { p.intervals = p.intervals.filter((x) => x.id !== id); return origClearInterval(id); };
    const targetName = (t) => (t === window ? 'window' : (t === document ? 'document' : 'other'));
    p.summary = () => {
      const byType = {};
      for (const r of p.recs) { const k = targetName(r.target) + ':' + r.type; byType[k] = (byType[k] || 0) + 1; }
      return {
        moLive: p.mos.filter((m) => !m.__off).length,
        styleNodes: document.querySelectorAll('style[data-sb-theme-css]').length,
        pinStyleNodes: document.querySelectorAll('style[data-sb-pin-style]').length,
        headThemes: document.querySelectorAll('head style[data-sb-theme-css]').length,
        inlineStyles: document.querySelectorAll('figure style, [data-sb-pin] style, .chat > style').length,
        intervals: p.intervals.map((x) => x.ms),
        byType: byType,
      };
    };
    p.resetCalls = () => { p.recs.forEach((r) => { r.calls = 0; }); };
    p.calls = (type) => p.recs.filter((r) => r.type === type).reduce((s, r) => s + r.calls, 0);
    p.observeTargets = () => ({ moLive: p.mos.filter((m) => !m.__off).length });
    p.__restore = () => {
      window.MutationObserver = OrigMO;
      EventTarget.prototype.addEventListener = origAdd;
      EventTarget.prototype.removeEventListener = origRemove;
      window.setInterval = origSetIntervalRaw;
      window.clearInterval = origClearIntervalRaw;
    };
    window.__p2probe = p;
    window.__p2restore = p.__restore;
    return true;
  })()`)
  await evalAsync(cdp, 'window.__renderPinnedCard(' + JSON.stringify(seedText) + ', 760, { cards: 4 })')
  await sleep2(650)
  const idle = await evalAsync(cdp, `(() => {
    const p = window.__p2probe; const s = p.summary();
    p.resetCalls();
    for (let i = 0; i < 20; i += 1) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }));
    for (let i = 0; i < 20; i += 1) {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 50 + i, pointerType: 'mouse', button: 0 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 50 + i, pointerType: 'mouse', button: 0 }));
    }
    const keyCalls = p.calls('keydown'); const ptrCalls = p.calls('pointerdown');
    return { s: s, keyCalls: keyCalls, ptrCalls: ptrCalls };
  })()`)
  const bt = idle.s.byType
  classicAssert(errs, idle.s.styleNodes === 1 && idle.s.pinStyleNodes === 1 && idle.s.headThemes === 1 && idle.s.inlineStyles === 0, 'P2: 4 cards share ONE <style data-sb-theme-css data-sb-pin-style> in <head>; no per-card/portal <style>; got ' + JSON.stringify({ styleNodes: idle.s.styleNodes, pinStyleNodes: idle.s.pinStyleNodes, headThemes: idle.s.headThemes, inlineStyles: idle.s.inlineStyles }))
  classicAssert(errs, idle.s.moLive === 1, 'P2: 4 cards share ONE live theme MutationObserver; got ' + idle.s.moLive)
  classicAssert(errs, idle.s.intervals.length === 0, 'P2: chat cards without a sessionId run 0 /live heartbeat intervals (perf p2 binds a session and asserts the single 10s heartbeat); got ' + JSON.stringify(idle.s.intervals))
  classicAssert(errs, bt['window:scroll'] === 1 && bt['window:resize'] === 1 && bt['window:orientationchange'] === 1 && !bt['window:wheel'] && !bt['window:pointerdown'] && !bt['window:keydown'] && !bt['document:pointerdown'], 'P2: idle 4 cards → pin scroll/resize/orientation only on latest (1 each), no wheel/pinch pointerdown/keydown/doc-pointerdown; got ' + JSON.stringify(bt))
  classicAssert(errs, (bt['window:cards-changed'] || 0) <= 2 && (bt['window:sidebar-open-changed'] || 0) <= 1 && (bt['window:pagehide'] || 0) === 1 && (bt['window:beforeunload'] || 0) === 1 && (bt['document:visibilitychange'] || 0) <= 2, 'P2: shared registries → cards-changed ≤2, sidebar-open-changed ≤1, pagehide/beforeunload 1 each, visibilitychange ≤2; got ' + JSON.stringify(bt))
  classicAssert(errs, idle.keyCalls === 0 && idle.ptrCalls === 0, 'P2: idle 4 cards → 20 keydown + 20 pointerdown invoke 0 card listeners; got ' + JSON.stringify({ keyCalls: idle.keyCalls, ptrCalls: idle.ptrCalls }))
  // Focus the middle (non-latest) card: only IT attaches keydown + outside-click listeners.
  const focused = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const p = window.__p2probe; const figs = Array.from(document.querySelectorAll('[data-sb-card]'));
    figs[1].focus(); await sleep(140);
    const focusedOk = document.activeElement === figs[1];
    const s = p.summary();
    p.resetCalls();
    for (let i = 0; i < 10; i += 1) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }));
    const cell = figs[1].querySelector('[data-cell="r1c2"]');
    for (let i = 0; i < 10; i += 1) {
      cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 70 + i, pointerType: 'mouse', button: 0 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 70 + i, pointerType: 'mouse', button: 0 }));
    }
    const keyCalls = p.calls('keydown'); const ptrCalls = p.calls('pointerdown');
    return { focusedOk: focusedOk, s: s, keyCalls: keyCalls, ptrCalls: ptrCalls };
  })()`)
  classicAssert(errs, focused.focusedOk === true, 'P2: focusing non-latest card 1 works; got ' + String(focused.focusedOk))
  classicAssert(errs, (focused.s.byType['window:keydown'] || 0) === 1 && (focused.s.byType['document:pointerdown'] || 0) === 1, 'P2: focused card 1 attaches exactly 1 keydown + 1 document pointerdown listener (latest pin listeners stay separate); got ' + JSON.stringify(focused.s.byType))
  classicAssert(errs, focused.keyCalls === 10 && focused.ptrCalls === 10, 'P2: 10 keydown + 10 pointerdown on the focused card invoke only its listeners (10/10, not 4×); got ' + JSON.stringify({ keyCalls: focused.keyCalls, ptrCalls: focused.ptrCalls }))
  // Keyboard shortcut acts ONLY on the focused card; other cards stay untouched.
  await evalAsync(cdp, `(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '5', code: 'Digit5', bubbles: true, cancelable: true })); return true })()`)
  await sleep2(180)
  const hl = await evalAsync(cdp, `(() => {
    const figs = Array.from(document.querySelectorAll('[data-sb-card]'));
    return {
      cards: figs.map((f) => f.querySelectorAll('[data-sb-highlight]').length),
      pressed: figs.map((f) => { const b = f.querySelector('[data-sb-option="highlight:5"]'); return b ? b.getAttribute('aria-pressed') : null; }),
    };
  })()`)
  classicAssert(errs, hl.cards[1] > 0 && hl.cards[0] === 0 && hl.cards[2] === 0 && hl.cards[3] === 0 && hl.pressed[1] === 'true' && hl.pressed[0] !== 'true', 'P2: key 5 highlights digit 5 ONLY in the focused card (cards ' + JSON.stringify(hl.cards) + ', pressed ' + JSON.stringify(hl.pressed) + ')')
  // Clear the highlight first (a non-zero highlight keeps the toolbar visible and therefore
  // keeps the keydown listener attached by design — `showToolbar` includes highlightDigit),
  // then outside click: focus clears; the per-card listeners detach again (0/0 idle).
  const afterOutside = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const p = window.__p2probe;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', code: 'Digit0', bubbles: true, cancelable: true }));
    await sleep(160);
    const figs = Array.from(document.querySelectorAll('[data-sb-card]'));
    const cleared = { hl: figs.map((f) => f.querySelectorAll('[data-sb-highlight]').length), keydownStill: Boolean(p.summary().byType['window:keydown']) };
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 90, pointerType: 'mouse', button: 0 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 90, pointerType: 'mouse', button: 0 }));
    await sleep(180);
    const s = p.summary();
    p.resetCalls();
    for (let i = 0; i < 5; i += 1) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }));
    for (let i = 0; i < 5; i += 1) document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 100 + i, pointerType: 'mouse', button: 0 }));
    return { cleared: cleared, byType: s.byType, keyCalls: p.calls('keydown'), ptrCalls: p.calls('pointerdown'), active: document.activeElement === document.body };
  })()`)
  classicAssert(errs, afterOutside.cleared.hl.every((n) => n === 0) && afterOutside.cleared.keydownStill === true, 'P2: key 0 clears highlight; highlight while active keeps toolbar+keydown listener; got ' + JSON.stringify(afterOutside.cleared))
  classicAssert(errs, !afterOutside.byType['window:keydown'] && !afterOutside.byType['document:pointerdown'] && !afterOutside.byType['window:pointerdown'] && afterOutside.keyCalls === 0 && afterOutside.ptrCalls === 0, 'P2: outside click (after clearing highlight) clears focus and detaches keydown/doc-pointerdown again (0 listeners / 0 calls); got ' + JSON.stringify(afterOutside))
  // Theme: ONE observer updates all 4 cards (dark → all value glyphs switch to the dark digit colour → light back).
  const theme = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const p = window.__p2probe;
    const fills = () => Array.from(document.querySelectorAll('[data-sb-card] [data-sb-value]')).map((n) => n.getAttribute('fill'));
    const lightFills = Array.from(new Set(fills()));
    document.body.setAttribute('data-ds-dark-theme', '');
    await sleep(320);
    const darkFills = Array.from(new Set(fills()));
    const darkSummary = p.summary();
    document.body.removeAttribute('data-ds-dark-theme');
    await sleep(320);
    const backFills = Array.from(new Set(fills()));
    return { lightFills: lightFills, darkFills: darkFills, backFills: backFills, moLive: darkSummary.moLive, styleNodes: darkSummary.styleNodes };
  })()`)
  classicAssert(errs, theme.darkFills.length === 1 && theme.darkFills[0] === '#f1f5fa' && theme.lightFills.indexOf('#f1f5fa') < 0 && theme.backFills.indexOf('#f1f5fa') < 0, 'P2: body[data-ds-dark-theme] re-renders ALL cards dark (value fill #f1f5fa) and back to light; got ' + JSON.stringify(theme))
  classicAssert(errs, theme.moLive === 1 && theme.styleNodes === 1, 'P2: theme switch uses the single shared observer + single style (observer still 1); got ' + JSON.stringify({ moLive: theme.moLive, styleNodes: theme.styleNodes }))
  // Pin: scrolling the transcript pins ONLY the newest card, and only the latest card owns
  // the pin listeners (scroll count stays 1).
  const pin = await evalAsync(cdp, `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const p = window.__p2probe;
    const sc = document.getElementById('pin-scroller');
    if (!sc) return { error: 'no #pin-scroller' };
    const cards = Array.from(sc.querySelectorAll('[data-sb-card]'));
    const latestBoard = cards[cards.length - 1].querySelector('[data-sb-board]');
    const scRect = sc.getBoundingClientRect();
    const topInContent = latestBoard.getBoundingClientRect().top - scRect.top + sc.scrollTop;
    const h = latestBoard.getBoundingClientRect().height || 400;
    sc.scrollTop = topInContent + Math.ceil(h * 0.9);
    await sleep(420);
    const s = p.summary();
    return { pins: document.querySelectorAll('[data-sb-pin]').length, minis: document.querySelectorAll('[data-sb-pin-mini]').length, byType: s.byType };
  })()`)
  classicAssert(errs, pin.pins === 1 && pin.minis === 0, 'P2: scrolling pins exactly ONE overlay (the newest card); got ' + JSON.stringify(pin))
  classicAssert(errs, pin.byType['window:scroll'] === 1 && pin.byType['window:resize'] === 1, 'P2: pin scroll listener still only from the newest card (scroll=1, resize=1) while pinned; got ' + JSON.stringify(pin.byType))
  // Unmount all 4 cards (while instrumentation is still active so removals are tracked):
  // the shared observer, intervals and every listener must be released.
  await evalAsync(cdp, 'window.__unmountBoard()')
  await sleep2(120)
  const unmounted = await evalAsync(cdp, `(() => {
    const p = window.__p2probe; const s = p.summary();
    return { moLive: s.moLive, styles: s.styleNodes, intervals: s.intervals.length, remaining: Object.keys(s.byType).length, byType: s.byType };
  })()`)
  classicAssert(errs, unmounted.moLive === 0 && unmounted.intervals === 0 && unmounted.byType['window:scroll'] === undefined && unmounted.byType['window:keydown'] === undefined && unmounted.byType['document:pointerdown'] === undefined && unmounted.byType['window:cards-changed'] === undefined && unmounted.byType['window:pagehide'] === undefined, 'P2: unmounting all cards releases the theme observer, intervals and all shared listeners (0 leftovers); got ' + JSON.stringify(unmounted))
  await evalAsync(cdp, `(() => { if (window.__p2restore) window.__p2restore(); return true })()`)
  add('classic P2 多卡监听/主题单例/键盘与置顶门控: 4 卡同页只注入 1 个 head <style>（theme+pin）、只 1 个主题 MutationObserver；pin 的 scroll/resize/orientation 监听仅最新卡；空闲卡 0 keydown/0 pointerdown（20+20 事件 0 调用）；聚焦中间卡后只该卡挂 1 keydown + 1 doc pointerdown（10+10 调用）且数字键只作用于该卡；点外部后监听归零；切换 dark 主题 4 卡一起变（单 observer）；滚动只置顶最新卡且 scroll 监听仍 1', errs.length === 0, '4 cards: style 1 (head) / inline 0 / MO 1 / intervals 0; idle listeners scroll=resize=orientationchange=1, keydown=0, doc pointerdown=0, cardsChanged≤2, sidebarOpenChanged≤1; idle 20+20 events → 0+0 calls; focused card 1 → 1 keydown+1 doc pointerdown, 10+10 calls, key 5 highlights only card 1; outside click → 0/0; dark theme → all cards #f1f5fa with MO still 1; scroll → 1 pin overlay (latest), scroll=1', errs)
}

/* ------------------------------- P1.2 draft + sidebar sync gating (issue #4) */

async function runP12Checks(ctx) {
  const { cdp, evalAsync, sleep2, clickCell, pressKey, clickSel, add, classicAssert } = ctx
  // ---- P1.2: draft v3 + UI key + refresh restore + quota fallback ----
  {
    const errs = []
    const spec = { id: 'MfP12', variant: 'classic', title: 'P1.2 草稿同步 test', givens: { r1c1: 5, r2c2: 3, r5c5: 7 } }
    const text = JSON.stringify(spec)
    await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760, { sessionId: "sess-p12" })')
    await sleep2(360)
    await evalAsync(cdp, `(() => {
      window.__p12WR = { main: [], ui: [], beat: 0 };
      window.__p12OrigSet = Storage.prototype.setItem;
      const orig = window.__p12OrigSet;
      Storage.prototype.setItem = function (k, v) {
        k = String(k); v = String(v);
        if (k.indexOf('sudoku-board:edit:v1:') === 0) window.__p12WR.main.push({ k: k, bytes: v.length, raw: v });
        else if (k.indexOf('sudoku-board:edit-ui:v1:') === 0) window.__p12WR.ui.push({ k: k, bytes: v.length, raw: v });
        else if (k === 'sudoku-board:sidebar-active') window.__p12WR.beat += 1;
        return orig.call(this, k, v);
      };
      return true;
    })()`)
    const readDraft = async () => evalAsync(cdp, `(() => {
      const ls = window.localStorage;
      const main = Object.keys(ls).filter((k) => k.indexOf('sudoku-board:edit:v1:') === 0).map((k) => ({ key: k, raw: ls.getItem(k), bytes: (ls.getItem(k) || '').length, parsed: JSON.parse(ls.getItem(k)) }));
      const ui = Object.keys(ls).filter((k) => k.indexOf('sudoku-board:edit-ui:v1:') === 0).map((k) => ({ key: k, raw: ls.getItem(k), bytes: (ls.getItem(k) || '').length, parsed: JSON.parse(ls.getItem(k)) }));
      const fig = document.querySelector('figure');
      const svg = fig ? fig.querySelector('svg[data-sb-svg]') : null;
      const bar = fig ? fig.querySelector('[data-sb-history]') : null;
      const writeKeys = ['main', 'ui', 'beat'].reduce((o, k) => { o[k] = window.__p12WR ? window.__p12WR[k] : null; return o }, {});
      return {
        main, ui, uiKeys: ui.length, writes: writeKeys,
        cells: fig ? [...fig.querySelectorAll('[data-sb-selection]')].map((el) => el.getAttribute('data-sb-selection-cell')).sort() : [],
        multiPressed: fig && fig.querySelector('[data-sb-multi-toggle]') ? fig.querySelector('[data-sb-multi-toggle]').getAttribute('aria-pressed') : null,
        toolbar: fig ? fig.querySelectorAll('[data-sb-toolbar]').length : 0,
        tag: fig && fig.querySelector('[data-sb-tag-value]') ? fig.querySelector('[data-sb-tag-value]').textContent : null,
        edited: Boolean(fig && fig.querySelector('[data-sb-edited]')),
        cands: svg ? [...svg.querySelectorAll('[data-sb-candidate]')].map((n) => n.getAttribute('data-sb-candidate')).sort() : [],
        fills: svg ? [...svg.querySelectorAll('[data-sb-value]')].filter((n) => !n.hasAttribute('data-sb-given')).map((n) => [n.getAttribute('data-sb-value'), n.textContent]) : [],
        history: bar ? { count: Number(bar.getAttribute('data-sb-history-count')), current: Number(bar.getAttribute('data-sb-history-current')), labels: [...bar.querySelectorAll('[data-sb-history-node]')].map((n) => n.getAttribute('data-sb-history-label')) } : null,
      };
    })()`)
    // (a) selection-only: 多选 + 3 cells → 0 main-draft writes; tiny UI key only
    await evalAsync(cdp, 'window.__p12WR.main.length = 0; window.__p12WR.ui.length = 0; true')
    await clickCell('r1c2')
    await clickSel('[data-sb-multi-toggle]')
    await sleep2(120)
    await clickCell('r3c4')
    await clickCell('r4c7')
    await sleep2(440)
    const selOnly = await readDraft()
    classicAssert(errs, selOnly.writes.main.length === 0, 'P1.2: pure selection clicks (多选 + 3 cells) write 0 full main-draft payloads; got ' + JSON.stringify(selOnly.writes.main.map((w) => w.bytes)))
    classicAssert(errs, selOnly.main.length === 0, 'P1.2: no main draft key before any edit (selection-only lives in the UI key); got ' + JSON.stringify(selOnly.main.map((m) => m.key)))
    {
      const lastUi = selOnly.ui.length ? selOnly.ui[selOnly.ui.length - 1] : null
      classicAssert(errs, selOnly.uiKeys === 1 && selOnly.ui.length >= 1 && selOnly.ui.every((u) => u.bytes < 1024) && lastUi && lastUi.parsed.v === 1 && JSON.stringify(lastUi.parsed.selection) === JSON.stringify(['r1c2', 'r3c4', 'r4c7']) && lastUi.parsed.multi === true, 'P1.2: selection + 多选 persisted in a separate tiny UI key (<1KB, v1, one key); got ' + JSON.stringify({ uiKeys: selOnly.uiKeys, writes: selOnly.ui.map((u) => ({ bytes: u.bytes, parsed: u.parsed })) }))
    }
    classicAssert(errs, JSON.stringify(selOnly.cells) === JSON.stringify(['r1c2', 'r3c4', 'r4c7']) && selOnly.multiPressed === 'true' && selOnly.toolbar === 1, 'P1.2: 3 cells + multi + toolbar; got ' + JSON.stringify({ cells: selOnly.cells, multi: selOnly.multiPressed, toolbar: selOnly.toolbar }))
    // (b) one edit that keeps the selection: candidate +2 on the 3 selected cells (a fill would
    // switch the highlight and cancel multi boxes, so the selection would legitimately clear).
    await evalAsync(cdp, 'window.__p12WR.main.length = 0; window.__p12WR.ui.length = 0; true')
    await pressKey('w')
    await sleep2(140)
    await pressKey('2')
    await sleep2(720)
    const edited = await readDraft()
    const wantCands = ['r1c2:2', 'r3c4:2', 'r4c7:2']
    classicAssert(errs, edited.main.length === 1 && edited.main[0].parsed.v === 3, 'P1.2: edit persists main draft v3 once after the debounce; got ' + JSON.stringify(edited.main.map((m) => ({ v: m.parsed.v, bytes: m.bytes }))))
    const h3 = edited.main.length ? edited.main[0].parsed.history : null
    classicAssert(errs, h3 && h3.entries.length === 2 && h3.entries[0].state && h3.entries[1].delta && !h3.entries[1].state && h3.current === 1, 'P1.2: v3 history = 首条全量 state + 后续 delta 链; got ' + JSON.stringify(h3 && h3.entries.map((e) => ({ label: e.label, state: Boolean(e.state), delta: Boolean(e.delta) }))))
    classicAssert(errs, JSON.stringify(edited.cands) === JSON.stringify(wantCands), 'P1.2: 候选 +2 on 3 selected cells → 3 candidate marks; got ' + JSON.stringify(edited.cands))
    classicAssert(errs, edited.writes.ui.length === 0, 'P1.2: an edit that keeps the selection does not rewrite the UI key; got ' + edited.writes.ui.length)
    classicAssert(errs, edited.main[0].bytes < 8 * 1024, 'P1.2: 2-entry v3 draft stays small; got ' + edited.main[0].bytes + ' bytes')
    // (c) refresh (keepStorage) → editor + timeline + selection + multi restored from v3 + UI key
    await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760, { sessionId: "sess-p12", keepStorage: true })')
    await sleep2(460)
    const reloaded = await readDraft()
    classicAssert(errs, JSON.stringify(reloaded.cands) === JSON.stringify(wantCands), 'P1.2: refresh restores the candidate marks from the v3 delta history; got ' + JSON.stringify(reloaded.cands))
    classicAssert(errs, JSON.stringify(reloaded.cells) === JSON.stringify(['r1c2', 'r3c4', 'r4c7']) && reloaded.multiPressed === 'true' && reloaded.toolbar === 1, 'P1.2: refresh restores selection + 多选 + toolbar from the UI key; got ' + JSON.stringify({ cells: reloaded.cells, multi: reloaded.multiPressed, toolbar: reloaded.toolbar }))
    classicAssert(errs, reloaded.history && reloaded.history.count === 2 && reloaded.history.current === 1 && reloaded.edited === true, 'P1.2: refresh restores the v3 timeline (2 entries, current 1, edited); got ' + JSON.stringify(reloaded.history) + ' edited=' + reloaded.edited)
    await clickSel('[data-sb-history-node="0"]')
    await sleep2(280)
    const back = await readDraft()
    await clickSel('[data-sb-history-node="1"]')
    await sleep2(260)
    const fwd = await readDraft()
    classicAssert(errs, back.cands.length === 0 && JSON.stringify(fwd.cands) === JSON.stringify(wantCands), 'P1.2: timeline look-back/forward works after the v3 reload (开始 → 0 candidates; 候选 → 3 candidates); got ' + JSON.stringify({ back: back.cands, fwd: fwd.cands }))
    // (d) quota fallback: payloads carrying a timeline are rejected by the mocked quota → degraded editor-only draft; refresh still recovers the current board
    await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760, { sessionId: "sess-quota", keepStorage: false })')
    await sleep2(360)
    await evalAsync(cdp, `(() => {
      window.__p12WR = { main: [], ui: [], beat: 0 };
      const orig = window.__p12OrigSet;
      Storage.prototype.setItem = function (k, v) {
        k = String(k); v = String(v);
        if (k.indexOf('sudoku-board:edit:v1:') === 0) {
          let carriesHistory = false
          try { carriesHistory = Boolean(JSON.parse(v).history) } catch (e) { carriesHistory = false }
          // Simulate quota exhaustion: any payload with a timeline is rejected, so saveDraft
          // must degrade: trimmed history still has one → editor-only (no history) fits.
          if (carriesHistory) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e }
          window.__p12WR.main.push({ bytes: v.length, raw: v });
        } else if (k.indexOf('sudoku-board:edit-ui:v1:') === 0) window.__p12WR.ui.push({ bytes: v.length });
        return orig.call(this, k, v);
      };
      return true;
    })()`)
    await clickCell('r1c2')
    await pressKey('q'); await pressKey('2')
    await sleep2(140)
    await clickCell('r1c3')
    await pressKey('q'); await pressKey('4')
    await sleep2(140)
    await clickCell('r1c4')
    await pressKey('q'); await pressKey('6')
    await sleep2(800)
    const quota = await readDraft()
    classicAssert(errs, quota.main.length >= 1, 'P1.2: quota fallback still persists a degraded draft (editor-only) when full payloads exceed quota; got ' + JSON.stringify(quota.main.map((m) => m.bytes)))
    const qRaw = quota.main.length ? JSON.parse(quota.main[quota.main.length - 1].raw) : null
    classicAssert(errs, qRaw && qRaw.v === 3 && qRaw.history === undefined, 'P1.2: degraded draft is v3 editor-only (no history); got v=' + (qRaw && qRaw.v) + ' history=' + (qRaw && qRaw.history ? 'present' : 'absent'))
    await evalAsync(cdp, 'Storage.prototype.setItem = window.__p12OrigSet; true')
    await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(text) + ', 760, { sessionId: "sess-quota", keepStorage: true })')
    await sleep2(460)
    const qReload = await readDraft()
    const qFills = qReload.fills.map((f) => f[0] + '=' + f[1]).sort()
    classicAssert(errs, qFills.length === 3 && qFills.indexOf('r1c2=2') >= 0 && qFills.indexOf('r1c3=4') >= 0 && qFills.indexOf('r1c4=6') >= 0, 'P1.2: after quota degradation + refresh the latest 3 fills are recovered; got ' + JSON.stringify(qFills))
    await evalAsync(cdp, 'Storage.prototype.setItem = window.__p12OrigSet; true')
    add('classic P1.2 草稿 v3 + 选区小 key + 刷新恢复 + 配额降级: 纯选区只写 <1KB UI key（0 次整盘草稿重写）；编辑防抖写 v3 增量历史（首条 state + 后续 delta）；刷新恢复候选/时间轴/选区/多选；时间轴回看/前进可解码；配额超限降级为仅当前盘面且刷新仍可恢复', errs.length === 0, 'selection-only: 0 main writes, UI key <1KB; candidate edit → 1 main write v3 (2 entries, delta chain) + UI unchanged; refresh restores 3 candidates + 3 cells/multi/toolbar + timeline; look-back/forward works; quota → editor-only v3, refresh recovers 3 fills', errs)
  }
  // ---- P1.2: sidebar visibility gate + unchanged-state skip + selection no full POST + resume align ----
  {
    const errs = []
    const spec = { id: 'MfP12S', variant: 'classic', title: 'P1.2 侧栏同步 test', givens: { r1c1: 5, r2c2: 3, r5c5: 7 } }
    const spec2 = { id: 'MfP12S2', variant: 'classic', title: 'P1.2 侧栏同步 test 2', givens: { r1c1: 5, r2c2: 3, r5c5: 7, r9c9: 8 } }
    const r = await evalAsync(cdp, 'window.__renderSidebar(' + JSON.stringify(spec) + ', { width: 420, height: 700, updatedAt: "2026-12-22T10:00:00.000Z" })')
    await sleep2(560)
    classicAssert(errs, r && r.ok && r.posts >= 1, 'P1.2: sidebar initial live-sync POST still fires (200ms debounce within settle); got ' + JSON.stringify(r))
    await evalAsync(cdp, `(() => {
      window.__p12WR = { main: [], ui: [], beat: 0 };
      if (!window.__p12OrigSet) window.__p12OrigSet = Storage.prototype.setItem;
      const orig = window.__p12OrigSet;
      Storage.prototype.setItem = function (k, v) {
        k = String(k); v = String(v);
        if (k.indexOf('sudoku-board:edit:v1:') === 0) window.__p12WR.main.push({ bytes: v.length });
        else if (k.indexOf('sudoku-board:edit-ui:v1:') === 0) window.__p12WR.ui.push({ bytes: v.length });
        else if (k === 'sudoku-board:sidebar-active') window.__p12WR.beat += 1;
        return orig.call(this, k, v);
      };
      window.__sidebarState.gets = 0; window.__sidebarState.posts = [];
      return true;
    })()`)
    // visible, no edits (~1.7s covers poll ticks): polling continues, no POST, no heartbeat write in window
    await sleep2(1700)
    const visibleIdle = await evalAsync(cdp, `({ gets: window.__sidebarState.gets, posts: window.__sidebarState.posts.length, beat: window.__p12WR.beat, main: window.__p12WR.main.length, nm304: window.__sidebarState.notModified304, condGets: window.__sidebarState.conditionalGets, etag: Boolean(window.__sidebarState.etag) })`)
    classicAssert(errs, visibleIdle.gets >= 1 && visibleIdle.gets <= 3, 'P1.2: visible 1.7s still polls current-card (follow latency ≤2s); got ' + JSON.stringify(visibleIdle))
    classicAssert(errs, visibleIdle.posts === 0 && visibleIdle.main === 0 && visibleIdle.beat === 0, 'P1.2: visible idle (state unchanged) → 0 live POSTs, 0 draft writes, 0 heartbeat writes in window; got ' + JSON.stringify(visibleIdle))
    // P3: after the first full 200 (ETag cached) polling sends If-None-Match → 304 empty body.
    classicAssert(errs, visibleIdle.etag === true && visibleIdle.condGets >= 1 && visibleIdle.nm304 >= 1, 'P3: sidebar polling uses conditional GET (ETag → If-None-Match → 304) while idle; got ' + JSON.stringify({ etag: visibleIdle.etag, condGets: visibleIdle.condGets, nm304: visibleIdle.nm304 }))
    // pure selection in sidebar: click r1c2 + Ctrl+click r3c4 (2 cells → persistent UI state,
    // 多选 stays off) → 0 live POSTs, 0 main-draft writes, one tiny UI key write
    await evalAsync(cdp, 'window.__sidebarState.gets = 0; window.__sidebarState.posts = []; window.__p12WR.main.length = 0; window.__p12WR.ui.length = 0; true')
    await evalAsync(cdp, `(() => { const el = document.querySelector('#sidebar-shell [data-cell="r1c2"]'); if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); return true })()`)
    await sleep2(150)
    await evalAsync(cdp, `(() => { const el = document.querySelector('#sidebar-shell [data-cell="r3c4"]'); if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, ctrlKey: true })); return true })()`)
    await sleep2(600)
    const sidebarSel = await evalAsync(cdp, `({ posts: window.__sidebarState.posts.map((p) => ({ bytes: JSON.stringify(p).length, purpose: p.state && p.state.purpose })), gets: window.__sidebarState.gets, main: window.__p12WR.main.length, ui: window.__p12WR.ui.slice(), uiKey: Object.keys(localStorage).filter((k) => k.indexOf('sudoku-board:edit-ui:v1:') === 0).length, cells: [...document.querySelectorAll('#sidebar-shell [data-sb-selection]')].map((el) => el.getAttribute('data-sb-selection-cell')).sort() })`)
    classicAssert(errs, sidebarSel.posts.length === 0, 'P1.2: sidebar pure selection clicks → 0 live POSTs (600ms window); got ' + JSON.stringify(sidebarSel.posts))
    classicAssert(errs, JSON.stringify(sidebarSel.cells) === JSON.stringify(['r1c2', 'r3c4']), 'P1.2: sidebar 2-cell selection via plain click + Ctrl+click; got ' + JSON.stringify(sidebarSel.cells))
    classicAssert(errs, sidebarSel.main === 0 && sidebarSel.ui.length >= 1 && sidebarSel.ui.every((w) => w.bytes < 1024) && sidebarSel.uiKey === 1, 'P1.2: sidebar selection → 0 main-draft writes, tiny UI key writes (<1KB, one key); got ' + JSON.stringify({ main: sidebarSel.main, ui: sidebarSel.ui, uiKey: sidebarSel.uiKey }))
    // edit (candidate 1 on r1c3) → debounced live POST + main draft write; state carries edited:true
    await evalAsync(cdp, 'window.__sidebarState.posts = []; window.__p12WR.main.length = 0; true')
    await evalAsync(cdp, `(() => { const el = document.querySelector('#sidebar-shell [data-cell="r1c3"]'); if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); return true })()`)
    await sleep2(160)
    await pressKey('w')
    await sleep2(160)
    await pressKey('1')
    await sleep2(780)
    const sidebarEdit = await evalAsync(cdp, `({ posts: window.__sidebarState.posts.map((p) => ({ sessionId: p.sessionId, purpose: p.state && p.state.purpose, edited: p.state && p.state.edited, stateId: p.state && p.state.stateId })), gets: window.__sidebarState.gets, main: window.__p12WR.main.slice() })`)
    classicAssert(errs, sidebarEdit.posts.length === 1 && sidebarEdit.posts[0].purpose === 'live' && sidebarEdit.posts[0].edited === true, 'P1.2: sidebar edit → exactly one debounced live-sync POST with edited=true; got ' + JSON.stringify(sidebarEdit.posts))
    classicAssert(errs, sidebarEdit.main.length === 1, 'P1.2: sidebar edit → one debounced main-draft write (v3); got ' + JSON.stringify(sidebarEdit.main))
    // hidden (~2.7s covers 2 poll ticks): 0 GET, 0 POST, 0 heartbeat write, 0 draft write, marker removed
    await evalAsync(cdp, 'window.__sidebarState.gets = 0; window.__sidebarState.posts = []; window.__sidebarState.notModified304 = 0; window.__p12WR.beat = 0; window.__p12WR.main.length = 0; window.__setSidebarHidden(true); true')
    await sleep2(2700)
    const hidden = await evalAsync(cdp, `({ gets: window.__sidebarState.gets, posts: window.__sidebarState.posts.length, beat: window.__p12WR.beat, main: window.__p12WR.main.length, marker: localStorage.getItem('sudoku-board:sidebar-active'), hidden: document.hidden, shell: document.getElementById('sidebar-shell') ? document.getElementById('sidebar-shell').style.display : null, nm304: window.__sidebarState.notModified304 })`)
    classicAssert(errs, hidden.hidden === true && hidden.shell === 'none', 'P1.2: hidden sim active (document.hidden + shell display:none); got ' + JSON.stringify({ hidden: hidden.hidden, shell: hidden.shell }))
    classicAssert(errs, hidden.gets === 0 && hidden.posts === 0 && hidden.beat === 0 && hidden.main === 0 && hidden.marker === null && hidden.nm304 === 0, 'P1.2: hidden 2.7s → 0 GET / 0 POST / 0 heartbeat write / 0 draft write / 0 conditional poll and marker removed; got ' + JSON.stringify(hidden))
    // restore visible + server current-card changed → immediate align: GET + adopt new card within 2s
    await evalAsync(cdp, `(() => { window.__sidebarState.gets = 0; window.__sidebarState.posts = []; window.__sidebarState.currentCard = ${JSON.stringify(spec2)}; window.__sidebarState.updatedAt = '2026-12-22T11:00:00.000Z'; window.__setSidebarHidden(false); return true })()`)
    await sleep2(1700)
    const resumed = await evalAsync(cdp, `(() => { const f = document.querySelector('#sidebar-shell figure'); const idEl = f ? f.querySelector('[data-sb-id]') : null; return { gets: window.__sidebarState.gets, posts: window.__sidebarState.posts.length, idText: idEl ? idEl.textContent : null, title: f ? f.textContent.indexOf('P1.2 侧栏同步 test 2') >= 0 : false, edited: Boolean(f && f.querySelector('[data-sb-edited]')) } })()`)
    classicAssert(errs, resumed.gets >= 1 && resumed.idText && resumed.idText.indexOf('MfP12S2') >= 0 && resumed.title === true, 'P1.2: becoming visible again immediately aligns (GET + adopts changed current-card within 2s); got ' + JSON.stringify(resumed))
    classicAssert(errs, resumed.edited === false, 'P1.2: adopted server board starts clean (edited false); got ' + JSON.stringify(resumed))
    await evalAsync(cdp, 'window.__setSidebarHidden(false); if (window.__p12OrigSet) Storage.prototype.setItem = window.__p12OrigSet; true')
    add('classic P1.2 侧栏同步门控: 可见空闲 0 POST/0 心跳写（轮询仍跟随，P3: ETag → If-None-Match → 304 空 body）；纯选区 0 live POST/0 整盘草稿（仅小 UI key）；编辑防抖 1 次 POST + 1 次草稿；不可见/后台 0 GET/0 POST/0 心跳并清 marker；恢复可见立即对齐（GET + 采纳变化的 current-card）', errs.length === 0, 'visible idle: poll GET 1–3, 0 POST/heartbeat/draft, conditional 304 ≥1; selection: 0 POST/main, tiny UI key; edit: 1 live POST edited:true + 1 main draft; hidden 2.7s: 0 GET/POST/heartbeat/draft/304 + marker null; resume: GET + adopts MfP12S2, edited false', errs)
  }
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
  const ctrlClick = async (cell) => {
    await evalAsync(cdp, `(() => {
      const el = document.querySelector('figure [data-cell="' + ${JSON.stringify(cell)} + '"]');
      if (!el) return false;
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, ctrlKey: true }));
      return true;
    })()`)
    await sleep2(140)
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

  // Add a third cell (r2c3 is a filled given: Ctrl+click is pure selection — no highlight
  // switch, so the multi boxes stay); still no composer activity.
  await ctrlClick('r2c3')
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

  // 提示 with the same multi-selection (toggle empty r2c2/r2c1 with plain clicks; r2c3 is a
  // filled given so toggle it with Ctrl+click — pure selection, no highlight switch/cancel)
  // → cells stay sorted row-major; tag includes them.
  await clickCell('r2c2') // toggle r2c2 off → r2c1+r2c3
  await clickCell('r2c2') // back on (deterministic 3 cells regardless of prior state)
  await clickCell('r2c1') // toggle off
  await clickCell('r2c1') // back on
  await ctrlClick('r2c3') // toggle off (Ctrl: keep boxes / no highlight switch)
  await ctrlClick('r2c3') // back on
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
