#!/usr/bin/env node
/**
 * 工具操作「闭环检测」(closed-loop checks) for the web Sudoku app.
 *
 * Each loop drives the REAL page with real mouse/keyboard input, then checks the whole
 * chain a user relies on:
 *
 *   操作 (click / key) → 界面可见结果 (DOM: values / candidates / fills / links / cand boxes /
 *   nets / ALS / highlight / selection / timeline) → 状态导出 JSON (导出状态) →
 *   记录导出 JSON (导出记录: snapshot + timeline) → 撤销 (Z / 撤销 option) →
 *   回看/前进 (timeline blocks) → 刷新 (draft / localStorage) → 重做 (single click: appends a 重启 node at the timeline end) → 导出/导入.
 *
 * Usage:
 *   node web/scripts/tool-loop-check.mjs                 # serve web/dist locally + headless Chrome
 *   node web/scripts/tool-loop-check.mjs --url <base>    # run against an already deployed page
 *   node web/scripts/tool-loop-check.mjs --only fill     # only loops whose name includes "fill"
 *   node web/scripts/tool-loop-check.mjs --json          # machine-readable report
 *   node web/scripts/tool-loop-check.mjs --out /tmp/tool-loop.json
 *
 * Needs: Node >= 22 (global WebSocket + fetch), Chrome/Chromium (CHROME_PATH or auto-detected),
 * built web/dist (`cd web && npm run build`). No npm dependencies.
 *
 * Exit code: 0 = all loops passed; 1 = at least one check failed; 2 = harness/setup error.
 */
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
import { LOGIC_TOOL_GROUPS } from '../../dsh/plugins/sudoku-board/lib/logic-tools.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const WEB = resolve(HERE, '..')
const DIST = join(WEB, 'dist')
const argv = process.argv.slice(2)
const flag = (name, def = '') => { const i = argv.indexOf('--' + name); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : 'true') : def }
const has = (name) => argv.includes('--' + name)
const URL_ARG = flag('url', '')
const ONLY = flag('only', '')
const ONLY_LIST = ONLY ? ONLY.split(',').map((x) => x.trim()).filter(Boolean) : []
const OUT = flag('out', '')
const JSON_OUT = has('json')
const VERBOSE = has('verbose')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* ------------------------------------------------------------------ Chrome + static server */

function findChrome() {
  const cands = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean)
  for (const c of cands) if (existsSync(c)) return c
  try {
    const base = join(homedir(), '.cache', 'ms-playwright')
    for (const d of readdirSync(base)) {
      if (!/^chromium/.test(d)) continue
      for (const rel of ['chrome-headless-shell', 'chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        const p = join(base, d, rel)
        if (existsSync(p)) return p
      }
    }
  } catch { /* ignore */ }
  return null
}

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer()
    s.once('error', rej)
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)) })
  })
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
}

async function startStaticServer() {
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('web/dist/index.html not found — run `cd web && npm run build` first')
  const server = createServer((req, res) => {
    try {
      const u = new URL(req.url, 'http://x')
      let p = decodeURIComponent(u.pathname)
      if (p.endsWith('/')) p += 'index.html'
      const file = join(DIST, p)
      if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return }
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' })
      res.end(readFileSync(file))
    } catch { res.writeHead(500); res.end('error') }
  })
  const port = await freePort()
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  return { server, base: 'http://127.0.0.1:' + port + '/' }
}

async function launchChrome() {
  const chrome = findChrome()
  if (!chrome) throw new Error('No Chrome/Chromium found — set CHROME_PATH')
  const port = await freePort()
  const profile = mkdtempSync(join(tmpdir(), 'sudoku-loop-chrome-'))
  const args = [
    '--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--no-sandbox', '--disable-dev-shm-usage',
    '--disable-background-networking', '--disable-sync', '--mute-audio',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=1280,900', 'about:blank',
  ]
  const child = spawn(chrome, args, { stdio: 'ignore' })
  const deadline = Date.now() + 20000
  let target = null
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (target) break
    } catch { /* not up yet */ }
    await sleep(150)
  }
  if (!target) { try { child.kill('SIGKILL') } catch { /* ignore */ } throw new Error('Chrome did not expose a page target') }
  return { child, port, profile, target }
}

/* ------------------------------------------------------------------ CDP client */

class CDP {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    this.listeners = new Map()
    this.exceptions = []
    this.consoleErrors = []
    ws.addEventListener('message', (ev) => {
      let msg
      try { msg = JSON.parse(ev.data) } catch { return }
      if (msg.id) {
        const p = this.pending.get(msg.id)
        if (!p) return
        this.pending.delete(msg.id)
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)))
        else p.resolve(msg.result)
        return
      }
      if (msg.method === 'Runtime.exceptionThrown') this.exceptions.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'exception')
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') this.consoleErrors.push((msg.params.args || []).map((a) => a.value || a.description || '').join(' '))
      if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) { try { fn(msg.params || {}) } catch { /* listener errors must not break the CDP pump */ } }
      }
    })
  }
  /** Subscribe to a CDP event (e.g. Fetch.requestPaused); returns an unsubscribe function. */
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set())
    this.listeners.get(method).add(fn)
    return () => { const set = this.listeners.get(method); if (set) { set.delete(fn); if (!set.size) this.listeners.delete(method) } }
  }
  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
}

/* ------------------------------------------------------------------ page driver */

class Page {
  constructor(cdp, base) {
    this.cdp = cdp
    this.base = base
    this.nav = 0
  }
  async eval(expression, { awaitPromise = true } = {}) {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise, userGesture: true })
    if (r.exceptionDetails) throw new Error('page eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'unknown'))
    return r.result?.value
  }
  async waitFor(expression, timeout = 12000, label = '') {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      try { if (await this.eval(expression)) return true } catch { /* keep polling */ }
      await sleep(80)
    }
    throw new Error('waitFor timeout' + (label ? ': ' + label : '') + ' — ' + String(expression).slice(0, 100))
  }
  async waitBoard() {
    // Live GitHub Pages can be slow/flaky; LOOP_BOARD_TIMEOUT lets a live run wait longer (default 15s).
    const boardTimeout = Number(process.env.LOOP_BOARD_TIMEOUT) || 15000
    await this.waitFor(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`, boardTimeout, 'board mounted')
    await this.waitFor(`!document.querySelector('[data-web-state-modal],[data-web-export-modal],[data-web-import-modal],[data-web-picker-modal]')`, 4000, 'no modal')
    await sleep(180)
  }
  async navigate(url) {
    await this.cdp.send('Page.navigate', { url: url + (url.includes('?') ? '&' : '?') + 'loop=' + (++this.nav) })
    await this.waitBoard()
  }
  async fresh() {
    await this.eval(`(() => { try { localStorage.clear() } catch (e) {} return true })()`)
    await this.navigate(this.base)
  }
  async reload() {
    await this.cdp.send('Page.reload', { ignoreCache: true })
    await sleep(120)
    await this.waitBoard()
    await sleep(180)
  }
  /** Click at the center of a selector (real mouse events). Returns false when missing/disabled. */
  async click(sel, { modifiers = 0, releaseModifiers = null, holdMs = 25, to = null, toModifiers = null, at = 'center', root = null, js = false, allowDisabled = false, inset = 3 } = {}) {
    const info = await this.eval(`(() => {
      const root = ${root ? 'document.querySelector(' + JSON.stringify(root) + ')' : 'null'} || document;
      const el = root.querySelector(${JSON.stringify(sel)});
      if (!el) return { missing: true };
      const disabled = !!el.disabled || el.getAttribute('aria-disabled') === 'true';
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { disabled, x: r.left, y: r.top, w: r.width, h: r.height };
    })()`)
    if (!info || info.missing) { const dbg = await this.eval(`(() => ({ level: (document.querySelector('[data-web-timer]')?.closest('header')||document.querySelector('.app-header')||{}).innerText?.replace(/\\s+/g,' ').slice(0,120), cands: document.querySelectorAll('[data-sb-candidate-hit]').length, steps: document.querySelector('figure [data-sb-history]')?.getAttribute('data-sb-history-steps'), blocks: [...document.querySelectorAll('figure [data-sb-history-block]')].map((e) => e.getAttribute('data-sb-history-label')).slice(-4), sel: document.querySelector('[data-sb-selected]')?.textContent, r2c5: [...document.querySelectorAll('[data-sb-candidate-hit]')].filter((e) => (e.getAttribute('data-sb-candidate-hit') || '').startsWith('r2c5:')).map((e) => e.getAttribute('data-sb-candidate-hit')), r2c5vals: [...document.querySelectorAll('figure [data-sb-value]')].filter((e) => ['r2c2','r2c5','r3c4'].includes(e.getAttribute('data-sb-value'))).map((e) => e.getAttribute('data-sb-value') + '=' + e.textContent.trim()) }))()`); throw new Error('click: missing ' + sel + ' | ' + JSON.stringify(dbg)) }
    if (info.disabled && !allowDisabled) return false
    if (info.w <= 0 || info.h <= 0) throw new Error('click: zero-size ' + sel)
    if (js) {
      await this.eval(`(() => { const root = ${root ? 'document.querySelector(' + JSON.stringify(root) + ')' : 'null'} || document; const el = root.querySelector(${JSON.stringify(sel)}); el.click(); return true })()`)
      await sleep(110)
      return true
    }
    let x = info.x + info.w / 2
    let y = info.y + info.h / 2
    if (at === 'corner') { const off = Number(inset) || 3; x = info.x + off; y = info.y + off }
    await sleep(40)
    if (process.env.LOOP_DEBUG) {
      const hit = await this.eval(`(() => { const el = document.elementFromPoint(${x}, ${y}); if (!el) return 'none'; return el.tagName + ' ' + [...el.attributes].map((a) => a.name + '=' + a.value).slice(0, 4).join(' ') })()`)
      console.error('[click]', sel, JSON.stringify({ x: Math.round(x), y: Math.round(y), hit }))
    }
    // Optional release target: press on `sel`, drag/release on another selector (`to`).
    // Optional separate release modifiers: simulates the macOS Cmd keyup landing a few ms
    // BEFORE the mouseup (press metaKey=4, release metaKey=0) — the real-hardware race that
    // the old modifier judgment (read off pointerup) got wrong.
    let rx = x
    let ry = y
    if (to) {
      const t = await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(to)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`)
      if (!t) throw new Error('click: missing release target ' + to)
      rx = t.x; ry = t.y
    }
    const relMod = releaseModifiers === null ? modifiers : releaseModifiers
    const base = { x, y, button: 'left', buttons: 1, clickCount: 1, modifiers }
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', modifiers })
    await this.cdp.send('Input.dispatchMouseEvent', Object.assign({ type: 'mousePressed' }, base))
    await sleep(holdMs)
    if (to) {
      await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rx, y: ry, button: 'left', buttons: 1, modifiers: toModifiers === null ? modifiers : toModifiers })
      await sleep(25)
    }
    await this.cdp.send('Input.dispatchMouseEvent', Object.assign({ type: 'mouseReleased' }, base, { x: rx, y: ry, buttons: 0, modifiers: relMod }))
    await sleep(110)
    return true
  }
  /** Real mouse click whose pointer drifts (dx, dy) while the button is down — hand jitter. */
  async jitterClick(sel, dx = 9, dy = 5, { modifiers = 0 } = {}) {
    const info = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return { missing: true };
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    })()`)
    if (!info || info.missing) throw new Error('jitterClick: missing ' + sel)
    const x = info.x, y = info.y
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', modifiers })
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers })
    await sleep(30)
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + dx, y: y + dy, button: 'left', buttons: 1, modifiers })
    await sleep(30)
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y: y + dy, button: 'left', buttons: 0, clickCount: 1, modifiers })
    await sleep(130)
    return true
  }
  /** Click a board cell. Top-left corner avoids candidate hit targets / value glyphs. */
  async cell(cell, opts = {}) {
    const hasValue = await this.eval(`!!document.querySelector('figure [data-sb-value="${cell}"]')`)
    return this.click(`[data-cell="${cell}"]`, Object.assign({ at: hasValue ? 'center' : 'corner' }, opts))
  }
  async cand(cell, digit, opts = {}) {
    return this.click(`[data-sb-candidate-hit="${cell}:${digit}"]`, opts)
  }
  /** 续二十二: click an empty cell at a candidate-free point (center, then corners/edges) — for
   *  multi-select-cells in 逻辑 mode where candidate hit targets cover most of the cell. */
  async cellSafe(cell) {
    const r = await this.eval(`(() => { const e = document.querySelector('[data-cell="${cell}"]'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })()`)
    if (!r) throw new Error('cellSafe: missing ' + cell)
    const pts = [[r.x + r.w / 2, r.y + r.h / 2], [r.x + 3, r.y + 3], [r.x + r.w - 3, r.y + 3], [r.x + 3, r.y + r.h - 3], [r.x + r.w - 3, r.y + r.h - 3], [r.x + r.w / 2, r.y + 3], [r.x + r.w / 2, r.y + r.h - 3], [r.x + 3, r.y + r.h / 2], [r.x + r.w - 3, r.y + r.h / 2]]
    let pick = pts[0]
    for (const [x, y] of pts) {
      const onCand = await this.eval(`(() => { const e = document.elementFromPoint(${x}, ${y}); return !!(e && e.closest && e.closest('[data-sb-candidate-hit]')) })()`)
      if (!onCand) { pick = [x, y]; break }
    }
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pick[0], y: pick[1], button: 'none' })
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pick[0], y: pick[1], button: 'left', buttons: 1, clickCount: 1 })
    await sleep(30)
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pick[0], y: pick[1], button: 'left', buttons: 0, clickCount: 1 })
    await sleep(160)
  }
  async tab(tool) {
    // 续二十: the web pages have no ALS tab — ALS is the 5th key inside 工具 (click 工具 → ALS).
    // DSH/ui-check (no logicTools) still render the ALS tab F; this helper handles both.
    const hasTab = await this.eval(`!!document.querySelector('[data-sb-tool="${tool}"]')`)
    if (!hasTab && tool === 'als') {
      const inTools = await this.eval(`!!document.querySelector('[data-sb-tool="tools"][aria-pressed="true"]')`)
      if (!inTools) {
        const okT = await this.click('figure [data-sb-tool="tools"]')
        if (!okT) throw new Error('tab failed: tools (for ALS)')
        await sleep(130)
      }
      const okA = await this.click('figure [data-sb-option="family:als"]')
      if (!okA) throw new Error('ALS key failed (open ALS via 工具)')
      await sleep(130)
      return
    }
    const ok = await this.click(`[data-sb-tool="${tool}"]`)
    if (!ok) throw new Error('tab failed: ' + tool)
    await sleep(90)
  }
  async opt(key) { return this.click(`[data-sb-option="${key}"]`) }
  async quick(name) {
    const map = {
      undo: '[data-sb-undo]', bilocal: '[data-sb-bilocal-toggle]', auto1: '[data-sb-autosingle-toggle]',
      multi: '[data-sb-multi-toggle]', reset: '[data-sb-reset]',
    }
    const ok = await this.click(map[name] || name)
    if (!ok) throw new Error('quick button disabled/missing: ' + name)
    await sleep(120)
    return ok
  }
  async key(k) {
    const code = /^[0-9]$/.test(k) ? 'Digit' + k : (k === 'Escape' || k === 'Backspace' || k === 'Enter' ? k : /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : k)
    await this.eval(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, code: ${JSON.stringify(code)}, bubbles: true, cancelable: true })); return true })()`)
    await sleep(120)
  }
  async escape() { await this.key('Escape') }
  async closeModal() {
    await this.eval(`(() => { const m = document.querySelector('[data-web-state-modal],[data-web-export-modal],[data-web-import-modal],[data-web-picker-modal]'); if (!m) return false; const b = [...m.querySelectorAll('button')].find((x) => /关闭|取消/.test(x.textContent || '')); if (b) { b.click(); return true } return false })()`)
    await sleep(160)
  }

  /** Visible board / toolbar / timeline snapshot (DOM truth). */
  async dom() {
    return this.eval(`(() => {
      const f = document.querySelector('figure');
      if (!f) return null;
      const svg = f.querySelector('svg[data-sb-svg]');
      const q = (s, r = svg) => [...r.querySelectorAll(s)];
      const attr = (el, n) => (el ? el.getAttribute(n) : null);
      const values = {};
      q('text[data-sb-value]').forEach((e) => { values[attr(e, 'data-sb-value')] = Number(e.textContent.trim()) });
      const givens = q('text[data-sb-value][data-sb-given]').map((e) => attr(e, 'data-sb-value'));
      const candidates = q('[data-sb-candidate]').map((e) => attr(e, 'data-sb-candidate'));
      const fills = {};
      q('rect[data-cell]').forEach((e) => { fills[attr(e, 'data-cell')] = attr(e, 'fill') });
      const hl = {
        values: q('[data-sb-highlight="value"]').map((e) => attr(e, 'data-sb-highlight-cell') + ':' + attr(e, 'data-sb-highlight-digit')),
        candidates: q('[data-sb-highlight="candidate"]').map((e) => attr(e, 'data-sb-highlight-cell') + ':' + attr(e, 'data-sb-highlight-digit')),
        rings: q('[data-sb-highlight-ring]').length,
        xy: [...new Set(q('[data-sb-highlight-xy]').map((e) => attr(e, 'data-sb-highlight-cell') || '').filter(Boolean))],
      };
      const sel = q('[data-sb-selection-cell]').map((e) => attr(e, 'data-sb-selection-cell'));
      const pressed = q('[data-sb-option][aria-pressed="true"]', f).map((e) => attr(e, 'data-sb-option'));
      const disabled = q('[data-sb-option]', f).filter((e) => e.disabled).map((e) => attr(e, 'data-sb-option'));
      const activeTab = attr(f.querySelector('[data-sb-tool][aria-pressed="true"]'), 'data-sb-tool') || '';
      const pressedOf = (s) => { const e = f.querySelector(s); return e ? e.getAttribute('aria-pressed') === 'true' : null };
      const hist = f.querySelector('[data-sb-history]');
      const blocks = q('[data-sb-history-block]', f).map((e) => ({
        first: Number(attr(e, 'data-sb-history-block')), label: attr(e, 'data-sb-history-label'), kind: attr(e, 'data-sb-history-kind'),
        future: attr(e, 'data-sb-history-future') === 'true', current: attr(e, 'data-sb-history-current') === 'true',
        count: Number(attr(e, 'data-sb-history-block-count') || 1),
      }));
      return {
        values, givens, candidates, fills, hl,
        selection: sel, multi: pressedOf('[data-sb-multi-toggle]'), bilocal: pressedOf('[data-sb-bilocal-toggle]'), auto1: pressedOf('[data-sb-autosingle-toggle]'),
        peerTints: q('[data-sb-peer]').length, selectionOutlines: q('[data-sb-selection-outline]').length,
        undoDisabled: attr(f.querySelector('[data-sb-undo]'), 'data-sb-undo-disabled') === 'true',
        resetDisabled: !!f.querySelector('[data-sb-reset]') && f.querySelector('[data-sb-reset]').disabled,
        activeTab, pressed, disabled,
        selectedText: (f.querySelector('[data-sb-selected]') || {}).textContent || '',
        note: (f.querySelector('[data-sb-toolbar-note]') || {}).textContent || '',
        edited: !!f.querySelector('[data-sb-edited]'),
        history: hist ? {
          count: Number(attr(hist, 'data-sb-history-count')), steps: Number(attr(hist, 'data-sb-history-steps')),
          current: Number(attr(hist, 'data-sb-history-current')), futureCount: Number(attr(hist, 'data-sb-history-future-count')),
          older: !!f.querySelector('[data-sb-history-older]'), expanded: attr(hist, 'data-sb-history-expanded') === 'true', blocks,
        } : null,
        links: q('[data-sb-link]').map((e) => ({ kind: attr(e, 'data-sb-link-kind'), from: attr(e, 'data-sb-link-from'), to: attr(e, 'data-sb-link-to'), shape: attr(e, 'data-sb-link-shape') })),
        linkSource: !!f.querySelector('[data-sb-link-source]'),
        candBoxes: q('[data-sb-cand-box]').map((e) => ({ key: attr(e, 'data-sb-cand-box'), color: attr(e, 'data-sb-cand-box-color') })),
        bilocalBoxes: q('[data-sb-bilocal-box]').map((e) => attr(e, 'data-sb-bilocal-box')),
        twoNets: q('[data-sb-two-net]').map((e) => ({ net: attr(e, 'data-sb-two-net'), color: attr(e, 'data-sb-two-color') })),
        twoPairPressed: q('[data-sb-two-preset][aria-pressed="true"]').map((e) => attr(e, 'data-sb-two-preset')),
        als: {
          notation: q('[data-sb-als-notation]').length,
          groups: [...new Set(q('[data-sb-als-group]').map((e) => attr(e, 'data-sb-als-group')))],
          legendRows: q('[data-sb-als-legend-row]', f).length,
          targets: [...new Set(q('[data-sb-als-target]').map((e) => attr(e, 'data-sb-als-target')))],
          hidden: !!f.querySelector('[data-sb-als-hidden]'),
        },
        draftKeys: Object.keys(localStorage).filter((k) => k.startsWith('sudoku-board:edit')).sort(),
        progress: (() => { try { return JSON.parse(localStorage.getItem('sudoku-board-web:progress:v1') || '{}') } catch { return {} } })(),
      };
    })()`)
  }

  _extract(text, kind) {
    const tick = String.fromCharCode(96).repeat(3)
    if (kind === 'state') {
      const marker = tick + 'json'
      const i = text.indexOf(marker)
      if (i < 0) throw new Error('export state: no json fence')
      const j = text.indexOf(tick, i + marker.length)
      return JSON.parse(text.slice(i + marker.length, j).trim())
    }
    const marker = tick + 'sudoku-board-export'
    const i = text.indexOf(marker)
    if (i < 0) throw new Error('export record: no sudoku-board-export fence')
    const j = text.indexOf(tick, i + marker.length)
    return JSON.parse(text.slice(i + marker.length, j).trim())
  }
  /** 导出状态 → state JSON (values/candidates/colors/links/candColors/twoNets/als/stateId/view). */
  async exportState() {
    await this.click('[data-web-state-open]')
    await this.waitFor(`!!document.querySelector('[data-web-state-text]') && document.querySelector('[data-web-state-text]').value.length > 50`, 5000, 'state export text')
    const text = await this.eval(`document.querySelector('[data-web-state-text]').value`)
    await this.closeModal()
    const state = this._extract(text, 'state')
    return { state, text }
  }
  /** 续三十五：完成卡会在本局刚做完时自动弹（会盖住工具栏）；测试里若只想验证盘面/导出，先关闭它。 */
  async closeFinishCard() {
    for (let i = 0; i < 3; i += 1) {
      const open = await this.eval(`!!document.querySelector('[data-web-finish-modal]')`)
      if (!open) return i > 0
      await this.click('[data-web-finish-close]'); await sleep(380)
    }
    return true
  }
  /** 导出记录 → self-contained snapshot + history + timeline. */
  async exportRecord() {
    await this.click('[data-web-export-open]')
    await this.waitFor(`!!document.querySelector('[data-web-export-text]') && document.querySelector('[data-web-export-text]').value.length > 50`, 5000, 'record export text')
    const text = await this.eval(`document.querySelector('[data-web-export-text]').value`)
    await this.closeModal()
    const rec = this._extract(text, 'record')
    return { rec, text }
  }
  /** Current toolbar feedback / note text (green/red feedback span, else the hint/note row). */
  async feedbackText() {
    return this.eval(`(() => { const a = document.querySelector('[data-sb-tag-feedback]'); const b = document.querySelector('[data-sb-toolbar-note]'); return String((a && a.textContent) || (b && b.textContent) || '').trim() })()`)
  }
  /** Set a controlled React textarea/input value through the native setter + input event. */
  async setInputValue(sel, value) {
    return this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const setter = Object.getOwnPropertyDescriptor(proto, 'value').set; setter.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  }
  async choosePuzzle(id) {
    await this.click('[data-web-puzzle-picker]')
    await this.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal')
    await this.click(`[data-puzzle-id="${id}"]`)
    await this.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed')
    await this.waitBoard()
    await sleep(250)
  }
  async resetPuzzle() {
    // 2026-12-27 late: 重做 is ONE click — it appends a 重启 node at the end of the timeline
    // and returns to 题目最初 (no second confirm / no armed button). Wait past the 360ms
    // draft debounce so the kept timeline (… → 重启) is persisted before assertions/reload.
    await this.quick('reset')
    await sleep(520)
  }
  async importPuzzle(gridText) {
    await this.click('[data-web-import-open]')
    await this.waitFor(`!!document.querySelector('[data-web-import-textarea]')`, 4000, 'import modal')
    await this.eval(`(() => {
      const ta = document.querySelector('[data-web-import-textarea]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, ${JSON.stringify(gridText)});
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`)
    await sleep(220)
    await this.click('[data-web-import-submit]')
    await sleep(500)
    await this.waitFor(`!document.querySelector('[data-web-import-modal]')`, 5000, 'import modal closed')
    await this.waitBoard()
    await sleep(250)
  }
}

/* ------------------------------------------------------------------ check helpers */

const S = {
  cell: (r, c) => 'r' + r + 'c' + c,
  candidatesOf: (st) => st.candidates || {},
  candidateKeys: (st) => { const out = []; for (const [cell, digits] of Object.entries(st.candidates || {})) for (const d of digits || []) out.push(cell + ':' + d); return out.sort() },
  valuesOf: (st) => st.values || {},
  valuesText: (st) => String(st.valuesText || ''),
  colorsOf: (st) => st.colors || {},
  linksOf: (st) => Array.isArray(st.links) ? st.links : [],
  candColorsOf: (st) => st.candColors || {},
  whiteKeys: (st) => { const out = []; for (const [cell, map] of Object.entries(st.candColors || {})) for (const [d, c] of Object.entries(map || {})) if (c === 'white') out.push(cell + ':' + d); return out.sort() },
  nonWhiteKeys: (st) => { const out = []; for (const [cell, map] of Object.entries(st.candColors || {})) for (const [d, c] of Object.entries(map || {})) if (c && c !== 'white') out.push(cell + ':' + d + '=' + c); return out.sort() },
  peerCells: (cell) => {
    const r = Number(cell[1]), c = Number(cell[3])
    const out = new Set()
    for (let i = 1; i <= 9; i += 1) { out.add('r' + r + 'c' + i); out.add('r' + i + 'c' + c) }
    const br = Math.floor((r - 1) / 3) * 3 + 1, bc = Math.floor((c - 1) / 3) * 3 + 1
    for (let rr = br; rr < br + 3; rr += 1) for (let cc = bc; cc < bc + 3; cc += 1) out.add('r' + rr + 'c' + cc)
    out.delete(cell)
    return out
  },
  /** Bi-local candidates: same digit in exactly two cells of a row / column / 3×3 box. */
  biLocalKeys: (st) => {
    const vals = S.valuesOf(st)
    const cands = S.candidatesOf(st)
    const keys = new Set()
    const units = []
    for (let r = 1; r <= 9; r += 1) units.push(Array.from({ length: 9 }, (_, i) => 'r' + r + 'c' + (i + 1)))
    for (let c = 1; c <= 9; c += 1) units.push(Array.from({ length: 9 }, (_, i) => 'r' + (i + 1) + 'c' + c))
    for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) {
      const u = []
      for (let r = br * 3 + 1; r <= br * 3 + 3; r += 1) for (let c = bc * 3 + 1; c <= bc * 3 + 3; c += 1) u.push('r' + r + 'c' + c)
      units.push(u)
    }
    for (const u of units) for (let d = 1; d <= 9; d += 1) {
      const hits = u.filter((cell) => !vals[cell] && Array.isArray(cands[cell]) && cands[cell].includes(d))
      if (hits.length === 2) { keys.add(hits[0] + ':' + d); keys.add(hits[1] + ':' + d) }
    }
    return [...keys].sort()
  },
  legalDigits: (st, cell) => {
    const vals = S.valuesOf(st)
    const used = new Set()
    for (const p of S.peerCells(cell)) if (vals[p] !== undefined) used.add(Number(vals[p]))
    return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d))
  },
  sameMap: (a, b) => { const ka = Object.keys(a || {}).sort(), kb = Object.keys(b || {}).sort(); if (JSON.stringify(ka) !== JSON.stringify(kb)) return false; return ka.every((k) => String(a[k]) === String(b[k])) },
  emptyCells: (st) => { const vals = S.valuesOf(st); const out = []; for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) { const k = S.cell(r, c); if (vals[k] === undefined) out.push(k) } return out },
  /** Find a unit (row/col/box) where digit d has exactly 3 candidate cells → grouped {a,b} + single {c} covers the unit (grouped strong link). */
  findGroupedTriple: (st) => {
    const cands = S.candidatesOf(st)
    const units = []
    for (let r = 1; r <= 9; r += 1) units.push({ name: 'row' + r, cells: Array.from({ length: 9 }, (_, i) => 'r' + r + 'c' + (i + 1)) })
    for (let c = 1; c <= 9; c += 1) units.push({ name: 'col' + c, cells: Array.from({ length: 9 }, (_, i) => 'r' + (i + 1) + 'c' + c) })
    for (let b = 0; b < 9; b += 1) { const br = Math.floor(b / 3) * 3, bc = (b % 3) * 3; const cells = []; for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) cells.push('r' + (br + r + 1) + 'c' + (bc + c + 1)); units.push({ name: 'box' + (b + 1), cells }) }
    for (const unit of units) for (let d = 1; d <= 9; d += 1) {
      const hits = unit.cells.filter((k) => Array.isArray(cands[k]) && cands[k].includes(d))
      if (hits.length === 3) return { a: hits[0], b: hits[1], c: hits[2], d, unit: unit.name }
    }
    return null
  },
  /** Find an ALS XY-Wing for the builder: A/B/C are 1-cell or 2-cell ALS groups (N cells, N+1 digits),
   *  X = restricted common A–C, Y = B–C, Z = common A∩B with target cells seeing every Z occurrence in A & B. */
  findAlsXyWing: (st) => {
    const vals = S.valuesOf(st)
    const cands = S.candidatesOf(st)
    const empty = S.emptyCells(st)
    const units = []
    const seen = new Set()
    for (const c of empty) {
      const ds = (cands[c] || []).slice().sort((a, b) => a - b)
      if (ds.length === 2) { units.push({ cells: [c], digits: ds }); seen.add(c) }
    }
    // 2-cell ALS: two empty cells in the same row / column / 3×3 box whose union has exactly 3 digits
    const pairSeen = new Set()
    for (const unit of [...Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => 'r' + (r + 1) + 'c' + (c + 1))), ...Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, r) => 'r' + (r + 1) + 'c' + (c + 1))), ...Array.from({ length: 9 }, (_, b) => { const br = Math.floor(b / 3) * 3, bc = (b % 3) * 3; const out = []; for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) out.push('r' + (br + r + 1) + 'c' + (bc + c + 1)); return out })]) {
      const cells = unit.filter((k) => vals[k] === undefined && (cands[k] || []).length >= 2)
      for (let i = 0; i < cells.length; i += 1) for (let j = i + 1; j < cells.length; j += 1) {
        const a = cells[i], b = cells[j]
        const pk = a < b ? a + '|' + b : b + '|' + a
        if (pairSeen.has(pk)) continue
        pairSeen.add(pk)
        const ds = [...new Set([...(cands[a] || []), ...(cands[b] || [])])].sort((x, y) => x - y)
        if (ds.length === 3) units.push({ cells: [a, b].sort(), digits: ds })
      }
    }
    const peer = (a, b) => S.peerCells(a).has(b)
    const occ = (u, d) => u.cells.filter((c) => (cands[c] || []).includes(d))
    const restricted = (u1, u2, d) => { const a = occ(u1, d), b = occ(u2, d); return a.length > 0 && b.length > 0 && a.every((x) => b.every((y) => peer(x, y))) }
    const disjoint = (u1, u2) => u1.cells.every((c) => !u2.cells.includes(c))
    const hasZ = (cell, d) => Array.isArray(cands[cell]) && cands[cell].includes(d)
    // singles first (smaller groups), then 2-cell groups
    units.sort((a, b) => a.cells.length - b.cells.length || a.cells[0].localeCompare(b.cells[0]))
    for (const C of units) {
      const restrictedUnits = []
      for (const d of C.digits) for (const U of units) {
        if (U === C || !disjoint(U, C) || !U.digits.includes(d)) continue
        if (restricted(U, C, d)) restrictedUnits.push({ U, d })
      }
      if (restrictedUnits.length < 2) continue
      for (const a of restrictedUnits) for (const b of restrictedUnits) {
        if (a.U === b.U || a.d === b.d || !disjoint(a.U, b.U)) continue
        const A = a.U, B = b.U, X = a.d, Y = b.d
        if (!A.digits.includes(X) || !B.digits.includes(Y) || !C.digits.includes(X) || !C.digits.includes(Y)) continue
        const zAll = A.digits.filter((d) => B.digits.includes(d) && d !== X && d !== Y)
        for (const Z of zAll) {
          const occA = occ(A, Z), occB = occ(B, Z)
          if (!occA.length || !occB.length) continue
          const targets = empty.filter((k) => !A.cells.includes(k) && !B.cells.includes(k) && hasZ(k, Z) && occA.every((o) => peer(k, o)) && occB.every((o) => peer(k, o)))
          if (targets.length) {
            return {
              groups: { A: { cells: A.cells, digits: A.digits.slice() }, B: { cells: B.cells, digits: B.digits.slice() }, C: { cells: C.cells, digits: C.digits.slice() } },
              x: X, y: Y, z: Z, targets: targets.slice().sort(),
            }
          }
        }
      }
    }
    return null
  },
}

/* ------------------------------------------------------------------ runner */

const loops = []
function loop(name, fn) { loops.push({ name, fn }) }
function makeChecker() {
  const checks = []
  const errors = []
  const check = (name, cond, detail) => {
    const ok = Boolean(cond)
    checks.push({ name, ok, detail: detail === undefined ? '' : String(detail) })
    if (!ok) errors.push(name + (detail !== undefined ? ' — ' + String(detail) : ''))
    return ok
  }
  return { check, checks, errors }
}

// 续二十八 (2026-12-29 11:43/11:44 user): on desktop the timer pill sits OUTSIDE ABOVE the right
// tools card — centred over the card, attached with an ~8px gap — instead of occupying a row
// inside the card. Contract: row=right, inside the right column wrapper
// ([data-sb-web-right-col]) but NOT inside the card ([data-sb-web-right]); the row bottom lands
// at/above the card top; the pill centre x matches the card centre x within 2.5px; the card keeps
// its rounded card geometry (radius/border/surface/shadow); the row never overlaps the board stage.
function timerOutsideCardOk(g, { v2 = false } = {}) {
  return Boolean(g) && g.row === 'right' && g.inRight === false && g.inCol === true
    && g.rowBottom <= g.cardTop + 1
    && g.rowBottomToCardTop >= 4 && g.rowBottomToCardTop <= 12
    && g.timerRowOverBoard === false && g.rowRightOfBoard === true
    && Math.abs(g.pillCenterOffset) <= 2.5 && Math.abs(g.rowCenterOffset) <= 2.5
    && g.timerCardRadius >= 20 && g.timerCardBorderW >= 1
    && !!g.timerCardBg && g.timerCardBg !== 'rgba(0, 0, 0, 0)'
    && !!g.timerCardShadow && g.timerCardShadow !== 'none'
    && (v2 ? g.barAbsent === false : g.barAbsent === true)
}

/* ================================================================== LOOPS */

loop('fill 填数：填入 + 自动清同候选 + 导出 + 撤销 + 刷新 + 重做', async (p, { check }) => {
  await p.fresh()
  const base = (await p.exportState()).state
  const baseId = base.stateId
  let d0 = await p.dom()
  check('fresh: 24 givens only', Object.keys(d0.values).length === d0.givens.length && d0.candidates.length === 0 && d0.edited === false, JSON.stringify({ values: Object.keys(d0.values).length, givens: d0.givens.length, cands: d0.candidates.length }))
  check('fresh: draft/progress empty', d0.draftKeys.length === 0 && Object.keys(d0.progress).length === 0, JSON.stringify({ draft: d0.draftKeys, progress: d0.progress }))

  const cell = S.emptyCells(base)[0]
  const d = S.legalDigits(base, cell)[0]
  const peers = [...S.peerCells(cell)]
  const peer = peers.find((q) => S.emptyCells(base).includes(q) && S.legalDigits(base, q).includes(d))
  check('test setup: empty cell + peer + legal digit', !!cell && !!peer && !!d, JSON.stringify({ cell, peer, d }))

  await p.tab('candidate')
  await p.cell(cell); await p.opt('candidate:' + d)
  await p.cell(peer); await p.opt('candidate:' + d)
  const pre = (await p.exportState()).state
  check('candidate setup: cell & peer both carry candidate d', (pre.candidates[cell] || []).includes(d) && (pre.candidates[peer] || []).includes(d), JSON.stringify({ cell: pre.candidates[cell], peer: pre.candidates[peer] }))

  await p.tab('digit')
  await p.cell(cell)
  const clicked = await p.opt('digit:' + d)
  check('digit option enabled for the selected empty cell', clicked === true)
  await sleep(120)
  const st = await p.dom()
  const post = (await p.exportState()).state
  check('DOM: filled value appears in the cell', st.values[cell] === d, JSON.stringify({ cell, value: st.values[cell] }))
  check('DOM: filled cell is marked 新填 (not given)', await p.eval(`!!document.querySelector('[data-sb-value="${cell}"]:not([data-sb-given])')`))
  check('DOM: peer candidate d auto-cleaned', !st.candidates.includes(peer + ':' + d), JSON.stringify(st.candidates.filter((x) => x.startsWith(peer + ':'))))
  check('DOM: cell candidate d gone (cell filled)', !st.candidates.includes(cell + ':' + d))
  check('export: values/valuesText include the fill', Number(post.values[cell]) === d && S.valuesText(post)[(Number(cell[1]) - 1) * 9 + (Number(cell[3]) - 1)] === String(d), JSON.stringify({ v: post.values[cell] }))
  check('export: candidate auto-cleaned in peer & cell', !(post.candidates[peer] || []).includes(d) && !(post.candidates[cell] || []).includes(d), JSON.stringify({ peer: post.candidates[peer], cell: post.candidates[cell] }))
  check('export: stateId changes after fill', post.stateId !== baseId, JSON.stringify({ baseId, post: post.stateId }))
  const hist = await p.exportRecord()
  const labels = hist.rec.timeline.entries.map((e) => e.label)
  check('record: timeline has the 填 label', labels.some((l) => l === '填 ' + cell + '=' + d), JSON.stringify(labels))
  check('record: snapshot matches export state', hist.rec.stateId === post.stateId && S.valuesText(hist.rec) === S.valuesText(post))
  check('DOM: timeline block shows 填', st.history.blocks.some((b) => b.label === '填 ' + cell + '=' + d), JSON.stringify(st.history.blocks))

  await p.quick('undo')
  const afterUndo = await p.dom()
  const undoState = (await p.exportState()).state
  const undoRec = await p.exportRecord()
  const undoLabels = undoRec.rec.timeline.entries.map((e) => e.label)
  check('undo: value removed from DOM', afterUndo.values[cell] === undefined, JSON.stringify({ cell, value: afterUndo.values[cell] }))
  check('undo: peer candidate d restored', afterUndo.candidates.includes(peer + ':' + d), JSON.stringify(afterUndo.candidates.filter((x) => x.startsWith(peer + ':'))))
  check('undo: export state back to the pre-fill state (candidates restored)', undoState.stateId === pre.stateId && undoState.stateId !== post.stateId, JSON.stringify({ pre: pre.stateId, got: undoState.stateId }))
  check('undo: recorded node 撤销：填 … in timeline', undoLabels.includes('撤销：填 ' + cell + '=' + d), JSON.stringify(undoLabels))
  check('undo: button stays enabled (can walk further back)', afterUndo.undoDisabled === false, JSON.stringify({ undoDisabled: afterUndo.undoDisabled }))

  await p.tab('digit'); await p.cell(cell); await p.opt('digit:' + d); await sleep(140)
  const redoState = (await p.exportState()).state
  await p.reload()
  const afterReload = await p.dom()
  const reloadState = (await p.exportState()).state
  check('refresh: fill persists in DOM', afterReload.values[cell] === d, JSON.stringify({ cell, value: afterReload.values[cell] }))
  check('refresh: export stateId identical after reload', reloadState.stateId === redoState.stateId, JSON.stringify({ before: redoState.stateId, after: reloadState.stateId }))
  check('refresh: timeline survives reload', afterReload.history.steps >= 3, JSON.stringify(afterReload.history))
  check('refresh: progress map marks the puzzle 做过', !!afterReload.progress['Nx25'] && afterReload.progress['Nx25'].edited === true, JSON.stringify(afterReload.progress))

  const preResetSteps = afterReload.history.steps
  await p.resetPuzzle()
  const resetDom = await p.dom()
  const resetState = (await p.exportState()).state
  const resetBlocks = resetDom.history.blocks
  const resetLast = resetBlocks[resetBlocks.length - 1] || {}
  check('重做: 单次点击立即回到题目最初（给定 only、候选 0、无标注；无「再点一次」确认/按钮仍叫重做）', Object.keys(resetDom.values).length === resetDom.givens.length && resetDom.candidates.length === 0 && resetDom.links.length === 0 && resetDom.resetDisabled === true && /已重做/.test(resetDom.note) && /重启/.test(resetDom.note) && !/再点一次/.test(resetDom.note), JSON.stringify({ v: Object.keys(resetDom.values).length, g: resetDom.givens.length, c: resetDom.candidates.length, note: resetDom.note.slice(0, 46) }))
  check('重做: stateId back to base; 时间轴末尾追加「重启」节点，前面的步骤保留', resetState.stateId === baseId && resetDom.history.steps === preResetSteps + 1 && resetLast.label === '重启' && resetLast.kind === 'restart' && resetLast.current === true && resetBlocks.length >= 2, JSON.stringify({ stateId: resetState.stateId, steps: resetDom.history.steps, pre: preResetSteps, blocks: resetBlocks.map((b) => b.label) }))
  check('重做: draft kept (timeline + 题目最初 survives refresh); progress cleared', resetDom.draftKeys.some((k) => k.startsWith('sudoku-board:edit:v1:')) && !resetDom.draftKeys.some((k) => k.startsWith('sudoku-board:edit-ui:v1:')) && Object.keys(resetDom.progress).length === 0, JSON.stringify({ draft: resetDom.draftKeys, progress: Object.keys(resetDom.progress) }))
  await p.reload()
  const afterResetReload = await p.dom()
  const afterResetBlocks = afterResetReload.history ? afterResetReload.history.blocks : []
  const afterResetLast = afterResetBlocks[afterResetBlocks.length - 1] || {}
  check('重做 + refresh: 仍是题目最初；时间轴保留 开始 → … → 重启（重启为当前节点）', Object.keys(afterResetReload.values).length === afterResetReload.givens.length && afterResetReload.resetDisabled === true && afterResetReload.history.steps === preResetSteps + 1 && afterResetLast.label === '重启' && afterResetLast.kind === 'restart' && afterResetLast.current === true, JSON.stringify({ v: Object.keys(afterResetReload.values).length, steps: afterResetReload.history.steps, last: afterResetLast }))
})

loop('candidate 候选：单点/取消 + 全标 + 只删 + 清空 + 撤销 + 刷新', async (p, { check }) => {
  await p.fresh()
  const base = (await p.exportState()).state
  const cell = S.emptyCells(base)[0]
  const [d1, d2] = S.legalDigits(base, cell).slice(0, 2)
  await p.tab('candidate')
  await p.cell(cell)
  await p.opt('candidate:' + d1); await p.opt('candidate:' + d2)
  let st = await p.dom(); let ex = (await p.exportState()).state
  check('candidate: DOM shows the two toggled candidates', st.candidates.includes(cell + ':' + d1) && st.candidates.includes(cell + ':' + d2), JSON.stringify(st.candidates))
  check('candidate: export candidates[cell] sorted [d1,d2]', JSON.stringify(ex.candidates[cell]) === JSON.stringify([d1, d2].sort((a, b) => a - b)), JSON.stringify(ex.candidates[cell]))
  check('candidate: stateId changes; history 候选 label recorded', ex.stateId !== base.stateId && st.history.blocks.some((b) => /候选/.test(b.label)), JSON.stringify(st.history.blocks.map((b) => b.label)))

  await p.cell(cell)
  await p.opt('candidate:' + d1)
  st = await p.dom(); ex = (await p.exportState()).state
  check('candidate toggle-off: only d2 remains', JSON.stringify(ex.candidates[cell]) === JSON.stringify([d2]), JSON.stringify(ex.candidates[cell]))

  const fillAllClicked = await p.opt('candidate:fillAll')
  await sleep(220)
  st = await p.dom(); ex = (await p.exportState()).state
  const fullCount = st.candidates.length
  check('全标候选: enabled & fills many cells', fillAllClicked === true && fullCount > 30, JSON.stringify({ fullCount }))
  check('全标候选: DOM candidates == export candidates', JSON.stringify(st.candidates.slice().sort()) === JSON.stringify(S.candidateKeys(ex)), JSON.stringify({ dom: fullCount, exp: S.candidateKeys(ex).length }))
  check('全标候选: no candidate on filled/given cells', Object.keys(ex.candidates).every((k) => ex.values[k] === undefined), 'candidate on filled cell')
  check('全标候选: history label 全标候选', st.history.blocks.some((b) => b.label === '全标候选'), JSON.stringify(st.history.blocks.map((b) => b.label)))

  const delCell = Object.keys(ex.candidates).find((k) => (ex.candidates[k] || []).length >= 2)
  const delDigits = ex.candidates[delCell].slice()
  const present = delDigits[0]
  const absent = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((d) => !delDigits.includes(d))
  await p.cell(delCell)
  const delOn = await p.opt('candidate:deleteOnly')
  await sleep(120)
  const afterDelOn = await p.dom()
  check('只删: toggle enabled & pressed', delOn === true && afterDelOn.pressed.includes('candidate:deleteOnly'), JSON.stringify(afterDelOn.pressed))
  await p.opt('candidate:' + absent)
  await sleep(100)
  const afterAbsent = (await p.exportState()).state
  check('只删: clicking an absent digit adds nothing', !(afterAbsent.candidates[delCell] || []).includes(absent), JSON.stringify({ delCell, absent, got: afterAbsent.candidates[delCell] }))
  await p.cell(delCell) // re-select: reading 导出状态 clears a plain single-cell selection
  await p.opt('candidate:' + present)
  await sleep(100)
  const afterPresent = (await p.exportState()).state
  check('只删: clicking a present digit removes it', !(afterPresent.candidates[delCell] || []).includes(present), JSON.stringify({ delCell, present, got: afterPresent.candidates[delCell] }))
  await p.opt('candidate:deleteOnly')
  await sleep(100)
  const delOff = await p.dom()
  check('只删: toggle off restores normal mode', !delOff.pressed.includes('candidate:deleteOnly'), JSON.stringify(delOff.pressed))

  // 清空候选 with a selected cell clears only that cell's candidate marks (values/fills kept)
  await p.cell(delCell)
  await p.opt('candidate:clear'); await sleep(160)
  st = await p.dom(); ex = (await p.exportState()).state
  const otherCands = S.candidateKeys(ex).filter((k) => !k.startsWith(delCell + ':'))
  check('清空候选 (所选格): delCell candidates gone, other cells kept', !(ex.candidates[delCell] || []).length && otherCands.length > 30, JSON.stringify({ delCell: ex.candidates[delCell], others: otherCands.length }))
  check('清空候选: values unchanged', Object.keys(ex.values).length === Object.keys(base.values).length, 'values changed')
  check('清空候选: history label 清空候选 r1c1', st.history.blocks.some((b) => b.label === '清空候选 ' + delCell), JSON.stringify(st.history.blocks.map((b) => b.label)))

  await p.quick('undo')
  const undoEx = (await p.exportState()).state
  check('undo 清空候选: delCell candidates restored to pre-clear set (present digit already removed by 只删)', JSON.stringify(undoEx.candidates[delCell] || []) === JSON.stringify(delDigits.filter((x) => x !== present)), JSON.stringify({ want: delDigits.filter((x) => x !== present), got: undoEx.candidates[delCell] }))
  check('undo 清空候选: recorded node 撤销：清空候选 …', (await p.exportRecord()).rec.timeline.entries.some((e) => e.label === '撤销：清空候选 ' + delCell), 'missing undo label')
  await p.quick('undo'); await sleep(160) // walk one more step back: 只删 removal undone
  const undo2 = (await p.exportState()).state
  check('undo 只删: present digit restored (walk further back)', JSON.stringify(undo2.candidates[delCell] || []) === JSON.stringify(delDigits), JSON.stringify({ want: delDigits, got: undo2.candidates[delCell] }))

  await p.cell(cell); await p.opt('candidate:' + d1); await sleep(160)
  const beforeReload = (await p.exportState()).state
  await p.reload()
  const afterReload = (await p.exportState()).state
  const domReload = await p.dom()
  check('refresh: candidates persist', JSON.stringify(afterReload.candidates[cell] || []) === JSON.stringify(beforeReload.candidates[cell] || []) && domReload.candidates.length === S.candidateKeys(afterReload).length, JSON.stringify({ cell: afterReload.candidates[cell] }))
  check('refresh: stateId identical', afterReload.stateId === beforeReload.stateId, JSON.stringify({ a: beforeReload.stateId, b: afterReload.stateId }))
})


loop('candhl 删候选不取消选中（续十七）：单格/多选/清空/只删/自动1 侧效应删掉高亮候选后选区保留（不 unfocus、工具条不收）；高亮底只在未选中的同数字候选格；撤销恢复候选与高亮底、选区仍在', async (p, { check }) => {
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(760)
  await p.cell('r3c8'); await sleep(220) // 已填 7 → 高亮 7（并选中 r3c8）
  let d = await p.dom()
  check('setup: 高亮 7 已开、候选格有高亮底（r1c1/r1c3 含 7）', d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':7')) && d.hl.candidates.includes('r1c1:7') && d.hl.candidates.includes('r1c3:7'), JSON.stringify({ v: d.hl.values, c: d.hl.candidates.length }))

  // (1) 单格：选中含高亮 7 的 r1c1 {6,7,9}，删非高亮 6（选区保留）→ 再删高亮 7（选区仍保留、不 unfocus）
  await p.cell('r1c1'); await sleep(220)
  d = await p.dom()
  check('选中含 7 的 r1c1：选区 [r1c1]、r1c1:7 在高亮底中', d.selection.join() === 'r1c1' && d.hl.candidates.includes('r1c1:7') && d.candidates.includes('r1c1:7'), JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith('r1c1:')) }))
  await p.key('6'); await sleep(240)
  d = await p.dom()
  check('删非高亮 6：r1c1 仍含高亮 7 → 保持选中、7 高亮底仍在', d.selection.join() === 'r1c1' && !d.candidates.includes('r1c1:6') && d.candidates.includes('r1c1:7') && d.hl.candidates.includes('r1c1:7'), JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith('r1c1:')) }))
  await p.key('7'); await sleep(280)
  d = await p.dom(); let ex = (await p.exportState()).state
  check('删高亮 7：r1c1 的 7 消失 → 仍选中 r1c1（不 unfocus）、r1c1:7 高亮底退场；其它 7 格仍高亮', !d.candidates.includes('r1c1:7') && !(ex.candidates.r1c1 || []).includes(7) && d.selection.join() === 'r1c1' && !d.hl.candidates.includes('r1c1:7') && d.hl.candidates.includes('r1c3:7') && d.hl.values.every((x) => x.endsWith(':7')), JSON.stringify({ sel: d.selection, cands: ex.candidates.r1c1, hlR1c1: d.hl.candidates.includes('r1c1:7') }))
  check('r1c1 仍是选中格（选中框 1、选中蓝底在；工具条仍在候选页签）', d.selectionOutlines === 1 && d.selection.length === 1 && d.activeTab === 'candidate' && d.hl.candidates.includes('r1c3:7'), JSON.stringify({ sel: d.selection, outlines: d.selectionOutlines, tab: d.activeTab }))

  // (2) 点 7 选项按钮删 r2c1:7 → 选区仍保留 r2c1
  await p.cell('r2c1'); await sleep(220)
  await p.opt('candidate:7'); await sleep(280)
  d = await p.dom(); ex = (await p.exportState()).state
  check('点 7 按钮删 r2c1:7：7 消失、r2c1 仍选中、高亮底退场', !(ex.candidates.r2c1 || []).includes(7) && d.selection.join() === 'r2c1' && d.selectionOutlines === 1 && !d.hl.candidates.includes('r2c1:7') && d.hl.candidates.includes('r1c3:7'), JSON.stringify({ sel: d.selection, cands: ex.candidates.r2c1 }))

  // (3) 多选批删：先 Escape 清选区 → 多选 ON → 选 r1c3,r1c5（都含 7）→ 按 7 → 两格仍选中、多选按钮仍 ON
  await p.escape(); await sleep(180)
  await p.quick('multi'); await sleep(180)
  await p.cell('r1c3'); await p.cell('r1c5'); await sleep(240)
  d = await p.dom()
  check('多选选中 r1c3,r1c5（都含 7）', d.selection.slice().sort().join() === 'r1c3,r1c5' && d.multi === true, JSON.stringify({ sel: d.selection, multi: d.multi }))
  await p.key('7'); await sleep(260)
  d = await p.dom(); ex = (await p.exportState()).state
  check('多选删 7：r1c3/r1c5 的 7 都消失、选区保留 r1c3,r1c5、多选仍 ON；其它 7 格仍高亮', !(ex.candidates.r1c3 || []).includes(7) && !(ex.candidates.r1c5 || []).includes(7) && d.selection.slice().sort().join() === 'r1c3,r1c5' && d.multi === true && !d.hl.candidates.includes('r1c3:7') && !d.hl.candidates.includes('r1c5:7') && d.hl.candidates.includes('r2c4:7'), JSON.stringify({ sel: d.selection, multi: d.multi, r1c3: ex.candidates.r1c3, r1c5: ex.candidates.r1c5 }))
  await p.escape(); await sleep(200)
  d = await p.dom()
  check('Escape 后多选 OFF、选区清空、高亮 7 保留', d.multi === false && d.selection.length === 0 && d.hl.candidates.includes('r2c4:7'), JSON.stringify({ multi: d.multi, hl: d.hl.candidates.length }))

  // (4) 清空：选中含 7 的 r7c3 → 清空 → 7 消失 → 选区仍保留 r7c3
  await p.cell('r7c3'); await sleep(220)
  d = await p.dom()
  check('清空前：r7c3 选中且含 7', d.selection.join() === 'r7c3' && d.candidates.includes('r7c3:7'), JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith('r7c3:')) }))
  await p.opt('candidate:clear'); await sleep(300)
  d = await p.dom()
  check('清空含高亮 7 的 r7c3：候选清空 → 仍选中 r7c3、高亮底退场', d.selection.join() === 'r7c3' && d.selectionOutlines === 1 && !d.candidates.some((x) => x.startsWith('r7c3:')) && !d.hl.candidates.includes('r7c3'), JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith('r7c3:')) }))

  // (5) 只删 ON：选中 r7c5（含 7）按 7 → 删 7 且仍选中；撤销恢复 7（高亮底回来、选区仍在）
  await p.opt('candidate:deleteOnly'); await sleep(180)
  await p.cell('r7c5'); await sleep(220)
  d = await p.dom()
  check('只删 ON：选中 r7c5（含 7）', d.selection.join() === 'r7c5' && d.candidates.includes('r7c5:7'), JSON.stringify({ sel: d.selection }))
  await p.key('7'); await sleep(280)
  d = await p.dom()
  check('只删 ON 删 r7c5:7：候选消失 → r7c5 仍选中、高亮底退场', d.selection.join() === 'r7c5' && !d.candidates.includes('r7c5:7') && !d.hl.candidates.includes('r7c5'), JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith('r7c5:')) }))
  await p.opt('candidate:deleteOnly'); await sleep(150)
  await p.quick('undo'); await sleep(320)
  d = await p.dom()
  check('撤销恢复 r7c5:7：候选 7 与高亮底回来、选区仍在 r7c5', d.candidates.includes('r7c5:7') && d.hl.candidates.includes('r7c5:7') && d.selection.join() === 'r7c5', JSON.stringify({ cand: d.candidates.includes('r7c5:7'), hl: d.hl.candidates.includes('r7c5'), sel: d.selection }))

  // (6) 高亮关闭时删 7：无高亮可退 → 选区保留
  await p.tab('highlight'); await p.opt('highlight:clear'); await sleep(220); await p.tab('candidate'); await sleep(180)
  d = await p.dom()
  check('高亮已清除（无候选高亮底）', d.hl.candidates.length === 0 && d.hl.values.length === 0, JSON.stringify({ c: d.hl.candidates.length, v: d.hl.values.length }))
  await p.cell('r8c3'); await sleep(220) // r8c3 {7,8}
  d = await p.dom()
  check('高亮关闭后选中 r8c3（含候选 7）', d.selection.join() === 'r8c3' && d.candidates.includes('r8c3:7'), JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith('r8c3:')) }))
  await p.key('7'); await sleep(280)
  d = await p.dom()
  check('高亮关闭时删 7：候选 7 删除、选区保留 [r8c3]', !d.candidates.includes('r8c3:7') && d.selection.join() === 'r8c3', JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith('r8c3:')) }))
  await p.escape(); await sleep(150)

  // (7) 自动1 侧效应：高亮 4、选中含候选 4 的 r2c1 → 开自动1（自动填 r2c8=4 并自动清 r2c1 的候选 4）
  //     → r2c1 失去高亮 4 但仍选中（不 unfocus）；撤销恢复候选 4 + 高亮底、选区仍在 r2c1。
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(780)
  await p.cell('r1c4'); await sleep(220) // 已填 4 → 高亮 4
  d = await p.dom()
  check('自动1 侧效应 setup: 高亮 4 已开（r2c1/r2c2/r2c8 的候选 4 在高亮候选里）', d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':4')) && d.hl.candidates.includes('r2c1:4') && d.hl.candidates.includes('r2c8:4'), JSON.stringify({ v: d.hl.values, c: d.hl.candidates.length }))
  await p.cell('r2c1'); await sleep(240)
  d = await p.dom()
  check('自动1 侧效应 setup: 选中含候选 4 的 r2c1、高亮候选含 r2c1:4、r2c8 尚未填', d.selection.join() === 'r2c1' && d.candidates.includes('r2c1:4') && d.hl.candidates.includes('r2c1:4') && d.values.r2c8 === undefined, JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith('r2c1:')), v8: d.values.r2c8 }))
  await p.quick('auto1'); await sleep(820)
  d = await p.dom(); ex = (await p.exportState()).state
  check('高亮 4 时开自动1：r2c8 自动填 4、r2c1 的候选 4 被自动清理 → r2c1 仍选中（不 unfocus）、不再有高亮底；自动1 仍 ON', Number(ex.values.r2c8) === 4 && !(ex.candidates.r2c1 || []).includes(4) && d.selection.join() === 'r2c1' && d.selectionOutlines === 1 && !d.hl.candidates.includes('r2c1') && d.auto1 === true && !d.multi, JSON.stringify({ v8: ex.values.r2c8, c1: ex.candidates.r2c1, sel: d.selection, outlines: d.selectionOutlines, hlR2c1: d.hl.candidates.includes('r2c1'), auto1: d.auto1 }))
  await p.quick('undo'); await sleep(420)
  d = await p.dom(); ex = (await p.exportState()).state
  check('撤销自动1：r2c1 的候选 4 回来、r2c8 回空、高亮底回来、选区仍在 r2c1；高亮仍 4', (ex.candidates.r2c1 || []).includes(4) && ex.values.r2c8 === undefined && d.selection.join() === 'r2c1' && d.candidates.includes('r2c1:4') && d.hl.candidates.includes('r2c1:4') && d.hl.values.every((x) => x.endsWith(':4')), JSON.stringify({ c1: ex.candidates.r2c1, sel: d.selection, hl: d.hl.candidates.includes('r2c1:4') }))
})

loop('auto1 自动1：全标→N 填入（裸单/区块唯一）+ 并入触发任务 + 撤销 + 重做关闭', async (p, { check }) => {
  await p.fresh()
  const easy = '530070000\n600195000\n098000060\n800060003\n400803001\n700020006\n060000280\n000419005\n000080079'
  await p.importPuzzle(easy)
  const d0 = await p.dom()
  check('import easy puzzle: 30 givens loaded as 自定义题目', d0.givens.length === 30 && Object.keys(d0.values).length === 30, JSON.stringify({ givens: d0.givens.length, values: Object.keys(d0.values).length }))
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const pre = (await p.exportState()).state
  const preFilled = Object.keys(pre.values).length
  await p.quick('auto1')
  await sleep(320)
  // 续三十五：easy30 在 全标+自动1 后会直接做完 → 自动弹「完成卡」；先收卡再读盘/导出（真实用户也是关了卡继续）。
  await p.closeFinishCard()
  const st = await p.dom(); const post = (await p.exportState()).state
  const filledNow = Object.keys(post.values).length
  check('自动1 ON: fills naked/hidden singles (fills grow)', filledNow > preFilled, JSON.stringify({ preFilled, filledNow }))
  const expV = Object.fromEntries(Object.entries(post.values).map(([k, v]) => [k, Number(v)]))
  const diffKeys = [...new Set([...Object.keys(st.values), ...Object.keys(expV)])].filter((k) => st.values[k] !== expV[k]).slice(0, 8)
  check('自动1: DOM values == export values', S.sameMap(st.values, expV), JSON.stringify({ domN: Object.keys(st.values).length, expN: Object.keys(expV).length, diff: diffKeys.map((k) => [k, st.values[k], expV[k]]) }))
  check('自动1: pressed state ON; auto batch node recorded', st.auto1 === true && st.history.blocks.some((b) => /自动1/.test(b.label)), JSON.stringify({ auto1: st.auto1, blocks: st.history.blocks.map((b) => b.label) }))
  const autoRec = await p.exportRecord()
  const autoEntry = autoRec.rec.timeline.entries.find((e) => /自动1/.test(e.label))
  check('自动1: record timeline carries the batch label', !!autoEntry, JSON.stringify(autoRec.rec.timeline.entries.map((e) => e.label)))
  await p.quick('undo')
  const undoEx = (await p.exportState()).state
  check('自动1 undo: fills back to pre-auto count', Object.keys(undoEx.values).length === preFilled, JSON.stringify({ got: Object.keys(undoEx.values).length, want: preFilled }))
  check('自动1 undo: candidates restored & recorded 撤销：自动1', JSON.stringify(S.candidateKeys(undoEx)) === JSON.stringify(S.candidateKeys(pre)) && (await p.exportRecord()).rec.timeline.entries.some((e) => /撤销：自动1/.test(e.label)), 'candidates/undo label mismatch')

  const cell = S.emptyCells(undoEx).find((k) => (undoEx.candidates[k] || []).length > 0)
  const d = undoEx.candidates[cell][0]
  await p.tab('digit'); await p.cell(cell); await p.opt('digit:' + d); await sleep(380)
  await p.closeFinishCard() // 续三十五：自动1 并入的填数若把盘做完也会弹完成卡
  const mergedEx = (await p.exportState()).state
  const mergedRec = await p.exportRecord()
  const last = mergedRec.rec.timeline.entries[mergedRec.rec.timeline.entries.length - 1]
  check('自动1 并入触发任务: node label 填 cell=d（自动1 …）', /^填 /.test(last.label) && /自动1/.test(last.label), JSON.stringify(last))
  check('自动1 并入: auto1 filled more cells in the same node', Object.keys(mergedEx.values).length > Object.keys(undoEx.values).length + 1, JSON.stringify({ before: Object.keys(undoEx.values).length, after: Object.keys(mergedEx.values).length }))
  await p.quick('undo')
  const backEx = (await p.exportState()).state
  check('自动1 并入: one undo reverts fill + auto batch', Object.keys(backEx.values).length === Object.keys(undoEx.values).length && JSON.stringify(S.candidateKeys(backEx)) === JSON.stringify(S.candidateKeys(undoEx)), JSON.stringify({ got: Object.keys(backEx.values).length, want: Object.keys(undoEx.values).length }))

  await p.resetPuzzle()
  const resetDom = await p.dom(); const resetEx = (await p.exportState()).state
  const autoResetBlocks = resetDom.history.blocks
  const autoResetLast = autoResetBlocks[autoResetBlocks.length - 1] || {}
  check('重做: auto1 off, fills back to 30 givens, 「重启」追加到时间轴末尾, draft kept / progress cleared', resetDom.auto1 === false && Object.keys(resetEx.values).length === 30 && autoResetLast.label === '重启' && autoResetLast.kind === 'restart' && autoResetLast.current === true && resetDom.draftKeys.some((k) => k.startsWith('sudoku-board:edit:v1:')) && Object.keys(resetDom.progress).length === 0, JSON.stringify({ auto1: resetDom.auto1, values: Object.keys(resetEx.values).length, last: autoResetLast, draft: resetDom.draftKeys.length, progress: Object.keys(resetDom.progress) }))
})


loop('a1hl 自动1 不切换高亮（2026-12-27 深夜（续十））：删候选/开自动1 引发的自动填入不把高亮跳成填入的数字；撤销后仍保留原高亮；显式填数/点已填格仍照常切换', async (p, { check }) => {
  const hlDigits = (d) => [...new Set(d.hl.values.concat(d.hl.candidates).map((x) => x.split(':')[1]))].sort().join(',')
  const hlAll7 = (d) => d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':7')) && d.hl.candidates.every((x) => x.endsWith(':7'))
  const candMap = (d) => { const m = {}; for (const k of d.candidates) { const [c, g] = k.split(':'); (m[c] = m[c] || []).push(Number(g)) } return m }
  // (A) 删候选引发自动1：高亮 7 → 选中 2 候选格 {a,b}（不含 7）→ 删 a → 自动填 b；高亮必须仍是 7
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(780)
  await p.cell('r3c8'); await sleep(220) // 点已填 7 → 高亮 7
  let d = await p.dom()
  check('setup: 高亮 7 已开', d.hl.values.every((x) => x.endsWith(':7')) && d.hl.candidates.every((x) => x.endsWith(':7')) && d.hl.candidates.includes('r1c1:7'), JSON.stringify({ v: d.hl.values, c: d.hl.candidates.length }))
  await p.quick('auto1'); await sleep(650) // 自动1 ON（先填掉单候选格；不影响高亮 7）
  d = await p.dom()
  let cm = candMap(d)
  const two = Object.entries(cm).find(([c, ds]) => ds.length === 2 && !ds.includes(7))
  if (!two) throw new Error('no 2-candidate cell without 7 found after auto1')
  const [cell2, ds2] = two
  const [delD, fillD] = ds2
  await p.cell(cell2); await sleep(240)
  await p.key(String(delD)); await sleep(420) // 删 delD → 只剩 fillD → 自动1 填入 fillD
  d = await p.dom()
  check('A 删候选 ' + delD + ' 引发自动1 填 ' + fillD + '：格已填 ' + fillD + '，高亮仍为 7（不跳成 ' + fillD + '）', d.values[cell2] === fillD && hlAll7(d) && hlDigits(d) === '7', JSON.stringify({ cell: cell2, value: d.values[cell2], hlDigits: hlDigits(d) }))
  check('A 自动1 后原选区保留、合并节点标签含自动1', d.selection.join() === cell2 && (await p.dom()).history.blocks.some((b) => /自动1/.test(b.label)), JSON.stringify({ sel: d.selection, blocks: d.history.blocks.map((b) => b.label) }))
  await p.closeFinishCard() // 续三十五：级联自动1 若把盘做完会弹完成卡；先收卡再撤销（撤销后自动关闭）
  await p.quick('undo'); await sleep(420)
  d = await p.dom()
  const ex = (await p.exportState()).state
  check('A 撤销：候选恢复 {a,b}、高亮仍为 7（不被清成 0）、选区保留', JSON.stringify((ex.candidates[cell2] || []).slice().sort()) === JSON.stringify(ds2.slice().sort()) && hlAll7(d) && hlDigits(d) === '7' && d.selection.join() === cell2, JSON.stringify({ c: ex.candidates[cell2], hlDigits: hlDigits(d), sel: d.selection }))

  // (B) 开自动1（N）整批填：选中 1 候选格（≠7）后开自动1 → 填入该格，高亮仍为 7；撤销后仍 7
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(780)
  await p.cell('r3c8'); await sleep(220)
  d = await p.dom(); cm = candMap(d)
  const one = Object.entries(cm).find(([c, ds]) => ds.length === 1 && ds[0] !== 7)
  if (!one) throw new Error('no 1-candidate cell without 7 found before auto1')
  const [cell1, ds1] = one; const fill1 = ds1[0]
  await p.cell(cell1); await sleep(240)
  await p.quick('auto1'); await sleep(750)
  d = await p.dom()
  check('B 选中 1 候选格 ' + cell1 + ' 后开自动1 填 ' + fill1 + '：高亮仍为 7', d.values[cell1] === fill1 && hlAll7(d) && hlDigits(d) === '7', JSON.stringify({ cell: cell1, value: d.values[cell1], hlDigits: hlDigits(d) }))
  await p.closeFinishCard() // 续三十五：开自动1 整批填若做完同样会弹卡；先收卡再撤销
  await p.quick('undo'); await sleep(420)
  d = await p.dom()
  check('B 撤销自动1：格回候选 ' + fill1 + '、高亮仍为 7、选区保留', !d.values[cell1] && d.candidates.includes(cell1 + ':' + fill1) && hlAll7(d) && d.selection.join() === cell1, JSON.stringify({ value: d.values[cell1], hlDigits: hlDigits(d), sel: d.selection }))

  // (C) 显式动作仍照常切高亮：填数 5 → 高亮 5；点已填 7 → 高亮 7
  await p.fresh()
  await p.tab('digit')
  await p.cell('r1c1'); await sleep(200)
  await p.key('5'); await sleep(300)
  d = await p.dom()
  check('C 显式填数 5 → 高亮切到 5（原行为不变）', d.values.r1c1 === 5 && [...new Set(d.hl.values.map((x) => x.split(':')[1]))].join() === '5' && d.hl.values.includes('r1c1:5'), JSON.stringify({ v: d.values.r1c1, hl: d.hl.values }))
  await p.cell('r3c8'); await sleep(260)
  d = await p.dom()
  check('C 点已填 7 → 高亮切到 7（原行为不变）', [...new Set(d.hl.values.map((x) => x.split(':')[1]))].join() === '7' && d.hl.values.every((x) => x.endsWith(':7')) && d.hl.values.length >= 3, JSON.stringify({ hl: d.hl.values }))
})

loop('color 着色：上色/多格/无色 + 导出 + 撤销 + 刷新', async (p, { check }) => {
  await p.fresh()
  const base = (await p.exportState()).state
  const [c1, c2] = S.emptyCells(base).slice(0, 2)
  await p.tab('color')
  await p.cell(c1); await p.opt('color:g'); await sleep(120)
  let st = await p.dom(); let ex = (await p.exportState()).state
  check('着色: DOM fill changes from blank', st.fills[c1] !== st.fills[c2], JSON.stringify({ c1: st.fills[c1], c2: st.fills[c2] }))
  check('着色: export colors[c1] === green', ex.colors && ex.colors[c1] === 'green', JSON.stringify(ex.colors))
  check('着色: stateId changes (cell fills are part of stateId; classic colours stay free annotations for rules)', ex.stateId !== base.stateId, JSON.stringify({ base: base.stateId, got: ex.stateId }))
  check('着色: history label 着色', st.history.blocks.some((b) => /着色/.test(b.label)), JSON.stringify(st.history.blocks.map((b) => b.label)))
  await p.cell(c2); await p.opt('color:r'); await sleep(120)
  ex = (await p.exportState()).state
  check('着色: two cells keep independent colours', ex.colors[c1] === 'green' && ex.colors[c2] === 'red', JSON.stringify(ex.colors))
  await p.cell(c1); await p.opt('color:clear'); await sleep(120)
  ex = (await p.exportState()).state
  check('无色: c1 colour cleared, c2 kept', !ex.colors[c1] && ex.colors[c2] === 'red', JSON.stringify(ex.colors))
  await p.quick('undo')
  ex = (await p.exportState()).state
  check('撤销: c1 green restored', ex.colors[c1] === 'green', JSON.stringify(ex.colors))
  const preReload = (await p.exportState()).state
  await p.reload()
  const afterReload = (await p.exportState()).state
  check('refresh: colours persist', afterReload.colors[c1] === 'green' && afterReload.colors[c2] === 'red', JSON.stringify(afterReload.colors))
  check('refresh: stateId stable across reload (== pre-reload stateId)', afterReload.stateId === preReload.stateId, JSON.stringify({ before: preReload.stateId, after: afterReload.stateId }))
  check('着色: stateId still differs from base (fills in stateId)', afterReload.stateId !== base.stateId, JSON.stringify({ base: base.stateId, got: afterReload.stateId }))
})

loop('highlight 高亮：已填格/数字/XY/sticky/清除 + 不改导出 + 刷新不持久', async (p, { check }) => {
  await p.fresh()
  const base = (await p.exportState()).state
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const full = (await p.exportState()).state
  const filledCell = Object.keys(base.values)[0]
  const filledDigit = Number(base.values[filledCell])
  await p.tab('highlight')
  await p.cell(filledCell); await sleep(160)
  let st = await p.dom()
  check('高亮: clicking a filled cell highlights its digit (shared state)', st.hl.values.length > 0 && st.hl.values.every((x) => x.endsWith(':' + filledDigit)) && st.hl.values.some((x) => x.startsWith(filledCell + ':')), JSON.stringify(st.hl.values))
  check('高亮: pressed option highlight:' + filledDigit, st.pressed.includes('highlight:' + filledDigit), JSON.stringify(st.pressed))
  const empty = S.emptyCells(full)[0]
  await p.cell(empty); await sleep(140)
  const sticky = await p.dom()
  check('高亮 sticky: selecting an empty cell keeps the highlight', sticky.hl.values.length > 0 && sticky.hl.values.every((x) => x.endsWith(':' + filledDigit)) && sticky.selection.includes(empty), JSON.stringify({ hl: sticky.hl.values.length, sel: sticky.selection }))
  await p.opt('highlight:xy'); await sleep(180)
  const xyDom = await p.dom()
  const xyCells = Object.keys(full.candidates).filter((k) => (full.candidates[k] || []).length === 2).sort()
  check('XY: highlights exactly the 2-candidate cells', xyDom.hl.xy.length > 0 && JSON.stringify(xyDom.hl.xy.slice().sort()) === JSON.stringify(xyCells), JSON.stringify({ dom: xyDom.hl.xy, want: xyCells }))
  await p.opt('highlight:clear'); await sleep(160)
  const cleared = await p.dom()
  check('清除: no highlight nodes/rings and selection cleared', cleared.hl.values.length === 0 && cleared.hl.rings === 0 && cleared.selection.length === 0 && cleared.hl.xy.length === 0, JSON.stringify({ hl: cleared.hl, sel: cleared.selection }))
  const afterHl = (await p.exportState()).state
  check('高亮: does not change stateId or exported snapshot', afterHl.stateId === full.stateId && JSON.stringify(afterHl.values) === JSON.stringify(full.values) && JSON.stringify(afterHl.candidates) === JSON.stringify(full.candidates), JSON.stringify({ full: full.stateId, after: afterHl.stateId }))
  await p.reload()
  const afterReload = await p.dom()
  check('refresh: highlight is view-only (not persisted)', afterReload.hl.values.length === 0 && afterReload.hl.rings === 0, JSON.stringify(afterReload.hl))
})

loop('link 链：自动强链/显式弱链/非法强链拒绝/隐藏/清除/撤销/刷新', async (p, { check }) => {
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const base = (await p.exportState()).state
  const baseId = base.stateId
  const biv = Object.keys(base.candidates).find((k) => (base.candidates[k] || []).length === 2)
  const [d1, d2] = base.candidates[biv].slice().sort((a, b) => a - b)
  await p.tab('link')
  await p.cand(biv, d1); await p.cand(biv, d2); await sleep(180)
  let st = await p.dom(); let ex = (await p.exportState()).state
  check('链 自动: bivalue same-cell pair becomes a strong link', st.links.length === 1 && st.links[0].kind === 'strong', JSON.stringify(st.links))
  check('链: export links[0] matches (strong, same cell)', S.linksOf(ex).length === 1 && S.linksOf(ex)[0].kind === 'strong', JSON.stringify(S.linksOf(ex)))
  check('链: stateId unchanged (annotations)', ex.stateId === baseId, JSON.stringify({ base: baseId, got: ex.stateId }))
  check('链: history label 链 强 …', st.history.blocks.some((b) => /^链 强 /.test(b.label)), JSON.stringify(st.history.blocks.map((b) => b.label)))
  const hideClicked = await p.opt('link:hide'); await sleep(160)
  const hidden = await p.dom(); const hiddenEx = (await p.exportState()).state
  check('链 隐藏: DOM lines omitted, export links kept', hideClicked === true && hidden.links.length === 0 && S.linksOf(hiddenEx).length === 1, JSON.stringify({ dom: hidden.links.length, exp: S.linksOf(hiddenEx).length }))
  await p.opt('link:hide'); await sleep(160)
  const shown = await p.dom()
  check('链 显示: lines back', shown.links.length === 1, JSON.stringify(shown.links.length))

  await p.escape()
  // same-cell pair in a cell with >=3 candidates is weak (not bivalue) → explicit weak link
  const weakCell = Object.keys(base.candidates).find((k) => (base.candidates[k] || []).length >= 3)
  const [w1, w2] = base.candidates[weakCell].slice().sort((a, b) => a - b).slice(0, 2)
  await p.opt('linkkind:weak'); await sleep(100)
  await p.cand(weakCell, w1); await p.cand(weakCell, w2); await sleep(180)
  st = await p.dom(); ex = (await p.exportState()).state
  const weak = st.links.filter((l) => l.kind === 'weak')
  check('链 弱链: explicit weak on same-cell pair (3-candidate cell) recorded as weak', weak.length === 1 && S.linksOf(ex).filter((l) => l.kind === 'weak').length === 1, JSON.stringify(st.links))

  const before = st.links.length
  let badPair = null
  for (let r = 1; r <= 9 && !badPair; r += 1) for (let d = 1; d <= 9 && !badPair; d += 1) {
    const hits = []
    for (let c = 1; c <= 9; c += 1) { const k = S.cell(r, c); if ((base.candidates[k] || []).includes(d)) hits.push(k) }
    if (hits.length >= 3) badPair = { a: hits[0], b: hits[1], d, row: r, count: hits.length }
  }
  check('test setup: found non-conjugate same-digit pair', !!badPair, JSON.stringify(badPair))
  await p.escape()
  await p.opt('linkkind:strong'); await sleep(100)
  await p.cand(badPair.a, badPair.d); await p.cand(badPair.b, badPair.d); await sleep(180)
  st = await p.dom()
  check('链 强链拒绝: non-strong pair rejected with explanation, no link added', st.links.length === before && /强链|不是强链|不成立|无效|弱链/.test(st.note), JSON.stringify({ before, after: st.links.length, note: st.note }))
  await p.escape()
  await p.opt('link:clear'); await sleep(180)
  const cleared = await p.dom(); const clearedEx = (await p.exportState()).state
  check('清除全部链: DOM 0 & export links gone; stateId unchanged', cleared.links.length === 0 && S.linksOf(clearedEx).length === 0 && clearedEx.stateId === baseId, JSON.stringify({ links: cleared.links.length, exp: S.linksOf(clearedEx).length }))
  const undoLink = await p.opt('link:undo'); await sleep(200)
  const restored = await p.dom(); const restoredEx = (await p.exportState()).state
  check('链撤销 (option 6): restores links', undoLink === true && restored.links.length === before && S.linksOf(restoredEx).length === before, JSON.stringify({ before, after: restored.links.length, exp: S.linksOf(restoredEx).length }))
  check('链撤销: record timeline has 撤销：清除全部链', (await p.exportRecord()).rec.timeline.entries.some((e) => /撤销：清除全部链/.test(e.label)), 'missing label')
  await p.reload()
  const afterReload = await p.dom(); const reloadEx = (await p.exportState()).state
  check('refresh: links persist (DOM & export)', afterReload.links.length === before && S.linksOf(reloadEx).length === before, JSON.stringify({ dom: afterReload.links.length, exp: S.linksOf(reloadEx).length }))
  check('refresh: stateId still base', reloadEx.stateId === baseId, JSON.stringify({ base: baseId, got: reloadEx.stateId }))
})

loop('linkarc 链弧度（续十五/十六）：横链、竖链都带轻微弧度；穿过候选时自适应绕开、弧高尽量小（不穿数字）', async (p, { check }) => {
  const auditLinks = async () => p.eval(`(() => {
    const svg = document.querySelector('figure svg[data-sb-svg]');
    const cands = {};
    [...svg.querySelectorAll('text[data-sb-candidate]')].forEach((e) => { const b = e.getBBox(); cands[e.getAttribute('data-sb-candidate')] = { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    const segMin = (pts, c) => { let m = 1e9; for (let i = 1; i < pts.length; i += 1) { const [ax, ay] = pts[i - 1]; const [bx, by] = pts[i]; const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy; let t = l2 > 0 ? ((c.x - ax) * dx + (c.y - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); m = Math.min(m, Math.hypot(c.x - (ax + dx * t), c.y - (ay + dy * t))); } return m; };
    const paths = [...svg.querySelectorAll('[data-sb-link]')].map((e) => { const len = e.getTotalLength(); const pts = []; for (let t = 0; t <= 1.0001; t += 0.01) { const pt = e.getPointAtLength(len * t); pts.push([pt.x, pt.y]); } return { key: e.getAttribute('data-sb-link'), shape: e.getAttribute('data-sb-link-shape'), avoid: e.getAttribute('data-sb-link-avoid'), d: e.getAttribute('d'), pts }; });
    return paths.map((p) => {
      const [aId, bId] = p.key.split('-');
      const a = cands[aId] || { x: p.pts[0][0], y: p.pts[0][1] };
      const b = cands[bId] || { x: p.pts[p.pts.length - 1][0], y: p.pts[p.pts.length - 1][1] };
      const dx = b.x - a.x, dy = b.y - a.y, ln = Math.hypot(dx, dy) || 1;
      let bulge = 0;
      for (const [px, py] of p.pts) { const dd = Math.abs((px - a.x) * (-dy / ln) + (py - a.y) * (dx / ln)); if (dd > bulge) bulge = dd; }
      let min = 1e9, minId = ''; const hits = [];
      for (const id of Object.keys(cands)) { if (p.key.includes(id)) continue; const c = cands[id]; const dd = segMin(p.pts, c); if (dd < min) { min = dd; minId = id; } if (dd < 8.0) hits.push([id, Math.round(dd * 10) / 10]); }
      return { key: p.key, shape: p.shape, avoid: p.avoid, d: p.d, bulge: Math.round(bulge * 10) / 10, min: Math.round(min * 10) / 10, minId, hits };
    });
  })()`)
  // ---- 横链：干净弦 → 轻微默认弧（约 6px，不绕行）----
  await p.fresh()
  await p.tab('candidate'); await sleep(140)
  await p.cell('r1c1'); await p.key('1'); await sleep(180)
  await p.cell('r1c3'); await p.key('1'); await sleep(180)
  await p.tab('link'); await sleep(160)
  await p.cand('r1c1', 1); await p.cand('r1c3', 1); await sleep(300); await p.escape(); await sleep(160)
  const hClear = await auditLinks()
  check('横链（干净弦）：shape=arc、无 avoid、轻微弧高 5–11（约 6px）、Q 曲线、不碰候选（续十六：横着也要一点弧度）', hClear.length === 1 && hClear[0].shape === 'arc' && hClear[0].avoid === null && hClear[0].bulge >= 5 && hClear[0].bulge <= 11 && /^M[-\d.]+ [-\d.]+Q/.test(hClear[0].d) && hClear[0].hits.length === 0, JSON.stringify(hClear))
  // ---- 横链：中间 r1c2:1 挡住 → 自适应绕弧（still 小弧）----
  await p.tab('candidate'); await sleep(140)
  await p.cell('r1c2'); await p.key('1'); await sleep(220)
  await p.tab('link'); await sleep(180)
  const hBlocked = await auditLinks()
  check('横链被中间 r1c2:1 挡住：自动绕弧（arc+avoid=true）、弧高 ≤16、到 r1c2:1 ≥9（不穿数字）', hBlocked.length === 1 && hBlocked[0].shape === 'arc' && hBlocked[0].avoid === 'true' && /^M[-\d.]+ [-\d.]+Q/.test(hBlocked[0].d) && hBlocked[0].bulge > 6 && hBlocked[0].bulge <= 16 && hBlocked[0].min >= 9 && hBlocked[0].hits.length === 0, JSON.stringify(hBlocked))
  // ---- 竖链：同列 3 对（r1c2:2→r3c2:2、r1c2:6→r4c2:6、r2c2:4→r4c2:4）----
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(780)
  const base = (await p.exportState()).state
  await p.tab('link'); await sleep(160)
  const pairs = [['r1c2', 2, 'r3c2'], ['r1c2', 6, 'r4c2'], ['r2c2', 4, 'r4c2']]
  for (const [fc, fd, tc] of pairs) {
    await p.cand(fc, fd); await p.cand(tc, fd); await sleep(220); await p.escape(); await sleep(140)
  }
  const ex = (await p.exportState()).state
  const rec = await p.exportRecord()
  const d = await p.dom()
  const nodes = (rec.rec.history || {}).nodes || []
  check('3 条同列竖链已建立（DOM/export 各 3 条；标注不改 stateId；时间轴 全标 + 3 个链节点）', d.links.length === 3 && (ex.links || []).length === 3 && ex.stateId === base.stateId && nodes.filter((n) => /^链 /.test(n)).length === 3 && nodes.slice(-3).every((n) => /^链 /.test(n)) && d.history.steps === 4, JSON.stringify({ dom: d.links.length, ex: (ex.links || []).length, steps: d.history.steps, nodes }))
  const audit = await auditLinks()
  check('竖链全部绕弧（shape=arc / avoid=true / d 为 Q 曲线；旧版 r1c2:2→r3c2:2、r1c2:6→r4c2:6 为直线 L）', audit.length === 3 && audit.every((a) => a.shape === 'arc' && a.avoid === 'true' && /^M[-\d.]+ [-\d.]+Q/.test(a.d)), JSON.stringify(audit.map((a) => ({ k: a.key, s: a.shape, av: a.avoid }))))
  check('弧线不穿过任何不相关候选数字：到全部非端点候选中心的最近距离 ≥ 8（旧版穿心 = 0，hits 命中）', audit.every((a) => a.hits.length === 0 && a.min >= 8), JSON.stringify(audit.map((a) => ({ k: a.key, min: a.min, id: a.minId, hits: a.hits }))))
  const v2 = audit.find((a) => /r1c2:2-r3c2:2/.test(a.key))
  check('r1c2:2→r3c2:2 绕开正中间的 r2c2:2：最近距离 ≥ 9.5（旧版 0 = 直线穿心）', !!v2 && v2.min >= 9.5 && v2.hits.length === 0, JSON.stringify(v2 && { min: v2.min, minId: v2.minId, hits: v2.hits }))
  const v3 = audit.find((a) => /r1c2:6-r4c2:6/.test(a.key)); const v5 = audit.find((a) => /r2c2:4-r4c2:4/.test(a.key))
  check('弧高自适应（最小弯曲，续十六）：V3 r1c2:6→r4c2:6 弧高 ≤22（R15 大弧 34）；V2/V5 ≤12（约 10）', !!v3 && !!v5 && v3.bulge <= 22 && v2.bulge <= 12 && v5.bulge <= 12, JSON.stringify({ v2: v2 && v2.bulge, v3: v3 && v3.bulge, v5: v5 && v5.bulge }))
})

loop('chainundo 链撤销只撤链（续十六）：链后夹了填数/候选等非链操作时，链撤销仍回退上一个链并保留其它编辑；无链可撤不误撤别的操作', async (p, { check }) => {
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(780)
  await p.tab('link'); await sleep(160)
  await p.cand('r1c2', 2); await p.cand('r3c2', 2); await sleep(240)
  await p.cand('r1c2', 6); await p.cand('r4c2', 6); await sleep(280)
  // 非链编辑：候选 +8 r1c1（不影响链端点）
  await p.tab('candidate'); await sleep(140)
  await p.cell('r1c1'); await p.key('8'); await sleep(240)
  await p.tab('link'); await sleep(180)
  const s1 = await p.dom(); let ex = (await p.exportState()).state
  await p.opt('link:undo'); await sleep(260)
  const s2 = await p.dom(); ex = (await p.exportState()).state
  check('链撤销 #1（链后夹了候选 +8 r1c1）：只撤最后一条链 r1c2:6→r4c2:6、保留候选 +8；记「撤销链：链 弱 r1c2:6 — r4c2:6」', s2.links.length === 1 && s2.links[0].from === 'r1c2:2' && s2.links[0].to === 'r3c2:2' && Boolean(ex.candidates && ex.candidates.r1c1 && ex.candidates.r1c1.includes(8)) && s2.history.blocks.some((b) => /^撤销链：链 弱 r1c2:6 — r4c2:6$/.test(b.label)) && /已撤销链：链 弱 r1c2:6 — r4c2:6（保留之后的其它操作/.test(s2.note || ''), JSON.stringify({ before: s1.links.length, after: s2.links.map((l) => l.from + '-' + l.to), cand: ex.candidates && ex.candidates.r1c1, blocks: s2.history.blocks.map((b) => b.label), note: s2.note }))
  await p.opt('link:undo'); await sleep(260)
  const s3 = await p.dom(); ex = (await p.exportState()).state
  check('链撤销 #2：只撤第一条链 → links 空、候选 +8 仍保留；记「撤销链：链 弱 r1c2:2 — r3c2:2」', s3.links.length === 0 && Boolean(ex.candidates && ex.candidates.r1c1 && ex.candidates.r1c1.includes(8)) && s3.history.blocks.some((b) => /^撤销链：链 弱 r1c2:2 — r3c2:2$/.test(b.label)), JSON.stringify({ links: s3.links.length, cand: ex.candidates && ex.candidates.r1c1, blocks: s3.history.blocks.map((b) => b.label) }))
  const stepsBefore = s3.history.steps
  await p.opt('link:undo'); await sleep(240)
  const s4 = await p.dom(); ex = (await p.exportState()).state
  check('链撤销 #3（已无链可撤）：提示「没有可撤销的链操作」，不误撤候选 +8、不新增时间轴节点', s4.links.length === 0 && /没有可撤销的链操作/.test(s4.note || '') && s4.history.steps === stepsBefore && Boolean(ex.candidates && ex.candidates.r1c1 && ex.candidates.r1c1.includes(8)), JSON.stringify({ links: s4.links.length, steps: s4.history.steps, before: stepsBefore, note: s4.note, cand: ex.candidates && ex.candidates.r1c1 }))
  // 统一撤销 Z 仍可回退「撤销链」节点（恢复第一条链），候选仍在
  await p.key('z'); await sleep(280)
  const s5 = await p.dom(); ex = (await p.exportState()).state
  check('统一撤销 Z：回退「撤销链：链 弱 r1c2:2 — r3c2:2」→ 第一条链恢复、候选 +8 仍在', s5.links.length === 1 && s5.links[0].from === 'r1c2:2' && s5.links[0].to === 'r3c2:2' && Boolean(ex.candidates && ex.candidates.r1c1 && ex.candidates.r1c1.includes(8)) && /已撤销：撤销链：/.test(s5.note || ''), JSON.stringify({ links: s5.links.map((l) => l.from + '-' + l.to), cand: ex.candidates && ex.candidates.r1c1, note: s5.note }))
})

loop('candcolor 候选色：上色/换色/清除 + 撤销 + 刷新 + stateId 不变', async (p, { check }) => {
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const base = (await p.exportState()).state
  const key = S.candidateKeys(base)[0]
  const [cell, d] = key.split(':')
  await p.tab('candcolor')
  await p.cand(cell, Number(d)); await sleep(160)
  let st = await p.dom(); let ex = (await p.exportState()).state
  const box = st.candBoxes.find((b) => b.key === key)
  check('候选色: candidate gets a background box (blue)', !!box && box.color === 'blue', JSON.stringify(st.candBoxes.slice(0, 4)))
  check('候选色: export candColors[cell][d] === blue', S.candColorsOf(ex)[cell] && S.candColorsOf(ex)[cell][d] === 'blue', JSON.stringify(S.candColorsOf(ex)))
  check('候选色: stateId unchanged', ex.stateId === base.stateId, JSON.stringify({ base: base.stateId, got: ex.stateId }))
  await p.opt('candcolor:red'); await sleep(100)
  await p.cand(cell, Number(d)); await sleep(160)
  ex = (await p.exportState()).state
  check('候选色 换色: blue → red', S.candColorsOf(ex)[cell][d] === 'red', JSON.stringify(S.candColorsOf(ex)[cell]))
  const clearClicked = await p.opt('candcolor:clear'); await sleep(160)
  st = await p.dom(); ex = (await p.exportState()).state
  check('候选色 清除: boxes gone & export candColors empty', clearClicked === true && st.candBoxes.length === 0 && Object.keys(S.candColorsOf(ex)).length === 0, JSON.stringify({ boxes: st.candBoxes.length, cc: S.candColorsOf(ex) }))
  await p.quick('undo'); ex = (await p.exportState()).state
  check('候选色 撤销: red restored', S.candColorsOf(ex)[cell][d] === 'red', JSON.stringify(S.candColorsOf(ex)[cell]))
  await p.reload()
  const reloadEx = (await p.exportState()).state; const reloadDom = await p.dom()
  check('refresh: candColors persist in DOM & export', S.candColorsOf(reloadEx)[cell][d] === 'red' && reloadDom.candBoxes.some((b) => b.key === key && b.color === 'red'), JSON.stringify(reloadDom.candBoxes.slice(0, 4)))
})

loop('bilocal 双值：B 自动白框/自动跟随/保留其它候选色/关闭移除/刷新', async (p, { check }) => {
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const base = (await p.exportState()).state
  const baseId = base.stateId
  const biKeys = S.biLocalKeys(base)
  check('test setup: board has bi-local candidates', biKeys.length > 0, JSON.stringify({ biKeys: biKeys.length }))
  const painted = biKeys[0]
  const [pCell, pDigit] = painted.split(':')
  await p.tab('candcolor'); await p.cand(pCell, Number(pDigit)); await sleep(160)
  await p.quick('bilocal'); await sleep(240)
  let st = await p.dom(); let ex = (await p.exportState()).state
  const whites = S.whiteKeys(ex)
  check('双值 B: white boxes appear (DOM & export)', st.bilocal === true && st.bilocalBoxes.length > 0 && whites.length === st.bilocalBoxes.length, JSON.stringify({ on: st.bilocal, dom: st.bilocalBoxes.length, exp: whites.length }))
  check('双值: every white candidate is bi-local; every uncoloured bi-local is white', whites.every((k) => biKeys.includes(k)) && biKeys.every((k) => whites.includes(k) || k === painted), JSON.stringify({ missing: biKeys.filter((k) => !whites.includes(k) && k !== painted), extra: whites.filter((k) => !biKeys.includes(k)) }))
  check('双值: existing candidate colour preserved (blue, not white)', S.candColorsOf(ex)[pCell][pDigit] === 'blue' && !st.bilocalBoxes.includes(painted), JSON.stringify({ painted, cc: S.candColorsOf(ex)[pCell] }))
  check('双值: stateId unchanged', ex.stateId === baseId, JSON.stringify({ base: baseId, got: ex.stateId }))

  const cell = S.emptyCells(base).find((k) => (base.candidates[k] || []).length > 0 && k !== pCell)
  const d = base.candidates[cell][0]
  await p.tab('digit'); await p.cell(cell); await p.opt('digit:' + d); await sleep(320)
  const followEx = (await p.exportState()).state; const followDom = await p.dom()
  const biAfter = S.biLocalKeys(followEx)
  const whitesAfter = S.whiteKeys(followEx)
  check('双值 自动跟随: whites re-synced to the new bi-local set', whitesAfter.every((k) => biAfter.includes(k)) && biAfter.every((k) => whitesAfter.includes(k) || k === painted), JSON.stringify({ missing: biAfter.filter((k) => !whitesAfter.includes(k) && k !== painted), extra: whitesAfter.filter((k) => !biAfter.includes(k)) }))
  check('双值 自动跟随: DOM boxes match export whites', followDom.bilocalBoxes.length === whitesAfter.length, JSON.stringify({ dom: followDom.bilocalBoxes.length, exp: whitesAfter.length }))
  check('双值: still auto-follow ON & blue preserved after fill', followDom.bilocal === true && S.candColorsOf(followEx)[pCell][pDigit] === 'blue', JSON.stringify({ on: followDom.bilocal, painted: S.candColorsOf(followEx)[pCell] }))

  await p.quick('bilocal'); await sleep(260)
  st = await p.dom(); ex = (await p.exportState()).state
  check('双值 OFF: all whites removed, blue preserved', st.bilocal === false && st.bilocalBoxes.length === 0 && S.whiteKeys(ex).length === 0 && S.candColorsOf(ex)[pCell][pDigit] === 'blue', JSON.stringify({ on: st.bilocal, whites: S.whiteKeys(ex).length, cc: S.candColorsOf(ex)[pCell] }))

  await p.quick('bilocal'); await sleep(260)
  const onEx = (await p.exportState()).state
  await p.reload()
  const reloadDom = await p.dom(); const reloadEx = (await p.exportState()).state
  check('refresh: whites & auto-follow persist after reload', reloadDom.bilocal === true && reloadDom.bilocalBoxes.length > 0 && S.whiteKeys(reloadEx).length === reloadDom.bilocalBoxes.length && S.candColorsOf(reloadEx)[pCell][pDigit] === 'blue', JSON.stringify({ on: reloadDom.bilocal, boxes: reloadDom.bilocalBoxes.length, whites: S.whiteKeys(reloadEx).length }))
  check('refresh: stateId unchanged by 双值 + reload', reloadEx.stateId === onEx.stateId && reloadEx.stateId !== baseId, JSON.stringify({ baseId, on: onEx.stateId, reload: reloadEx.stateId }))
})

loop('two 双色：4 对预设/起点/网络/隐藏/显示/取消/K 清除保留/刷新', async (p, { check }) => {
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const base = (await p.exportState()).state
  const baseId = base.stateId
  const biv = Object.keys(base.candidates).filter((k) => (base.candidates[k] || []).length === 2)
  const startCell = biv[0]; const startDigit = base.candidates[startCell].slice().sort((a, b) => a - b)[0]
  const startKey = startCell + ':' + startDigit
  await p.tab('two')
  check('双色: 4 preset pair buttons present', (await p.eval(`document.querySelectorAll('[data-sb-two-preset]').length`)) === 4, '')
  // 续二十 (20:52–20:59 user): 4 对配色重调 — 夜航蓝/亮黄 不动；深绿/亮绿；紫/亮粉；中国红/晴空蓝（晴空蓝不再近白）
  const pairMeta = await p.eval(`(() => [...document.querySelectorAll('figure [data-sb-two-preset]')].map((b) => ({ label: b.querySelector('span').textContent.trim(), sw: [...b.querySelectorAll('span')].filter((s) => getComputedStyle(s).width === '12px').map((s) => getComputedStyle(s).backgroundColor) })))()`)
  check('双色 4 对配色（续二十）：夜航蓝/亮黄不变；深绿/亮绿；紫/亮粉；中国红/晴空蓝 — 标签与色块都对（深绿 rgb(10,85,68)/亮绿 rgb(134,245,142)；紫 rgb(107,36,201)/亮粉 rgb(255,184,220)；中国红 rgb(153,27,27)/晴空蓝 rgb(125,211,252)）', JSON.stringify(pairMeta.map((x) => x.label)) === JSON.stringify(['夜航蓝/亮黄', '深绿/亮绿', '紫/亮粉', '中国红/晴空蓝']) && JSON.stringify(pairMeta.map((x) => x.sw)) === JSON.stringify([['rgb(18, 63, 158)', 'rgb(255, 224, 102)'], ['rgb(10, 85, 68)', 'rgb(134, 245, 142)'], ['rgb(107, 36, 201)', 'rgb(255, 184, 220)'], ['rgb(153, 27, 27)', 'rgb(125, 211, 252)']]), JSON.stringify(pairMeta))
  // 续十七 (17:35 user): 颜色对「选中」必须有蓝色高亮（浅蓝底+蓝字），不用等设起点/画网才亮；
  // 「已显示但未选中」是另一种次级状态（白底+蓝边+蓝字），不能和选中混。
  const pairStyle = () => p.eval(`(() => [...document.querySelectorAll('figure [data-sb-two-preset]')].map((b) => { const cs = getComputedStyle(b); return { id: b.getAttribute('data-sb-two-preset'), active: b.getAttribute('data-sb-two-active'), pressed: b.getAttribute('aria-pressed'), bg: cs.backgroundColor, color: cs.color, border: cs.borderColor }; }))()`)
  const SOFT = 'rgb(237, 242, 255)', COBALT = 'rgb(27, 70, 181)', WHITE = 'rgb(255, 255, 255)'
  let ps = await pairStyle()
  let navyP = ps.find((x) => x.id === 'navy-yellow'), pineP = ps.find((x) => x.id === 'pine-pink')
  check('双色 选中态: 进入双色页签，当前选中的 夜航蓝/亮黄 立即浅蓝底+蓝字（未设起点也高亮）；未选中的 深绿/亮绿 白底', navyP.active === 'true' && navyP.pressed === 'false' && navyP.bg === SOFT && navyP.color === COBALT && pineP.bg === WHITE && pineP.color !== COBALT, JSON.stringify({ navy: navyP, pine: pineP }))
  await p.opt('two:pair:pine-pink'); await sleep(220)
  ps = await pairStyle(); navyP = ps.find((x) => x.id === 'navy-yellow'); pineP = ps.find((x) => x.id === 'pine-pink')
  check('双色 选中态: 点未设起点的 深绿/亮绿 → 蓝色选中立即出现（浅蓝底+蓝字；不用等“用了这个颜色”）；原选中 夜航蓝 回到白底', pineP.active === 'true' && pineP.pressed === 'false' && pineP.bg === SOFT && pineP.color === COBALT && navyP.active === 'false' && navyP.bg === WHITE, JSON.stringify({ navy: navyP, pine: pineP }))
  await p.opt('two:pair:navy-yellow'); await sleep(160)
  await p.opt('two:pair:navy-yellow'); await sleep(120)
  await p.cand(startCell, startDigit); await sleep(260)
  let st = await p.dom(); let ex = (await p.exportState()).state
  await p.opt('two:pair:pine-pink'); await sleep(220)
  ps = await pairStyle(); navyP = ps.find((x) => x.id === 'navy-yellow'); pineP = ps.find((x) => x.id === 'pine-pink')
  check('双色 选中 vs 显示: 选 深绿/亮绿（无起点）→ 它蓝色选中；已显示网但未选中的 夜航蓝/亮黄 → 白底+蓝边+蓝字（两种状态不混）', pineP.active === 'true' && pineP.pressed === 'false' && pineP.bg === SOFT && pineP.color === COBALT && navyP.active === 'false' && navyP.pressed === 'true' && navyP.bg === WHITE && navyP.color === COBALT && navyP.border.indexOf('27, 70, 181') >= 0, JSON.stringify({ navy: navyP, pine: pineP }))
  await p.opt('two:pair:navy-yellow'); await sleep(160) // 先选中它（未选中 → 只选中，不隐藏）
  st = await p.dom(); ex = (await p.exportState()).state
  check('双色: setting a start paints a net (DOM two-net nodes > 0)', st.twoNets.length > 0, JSON.stringify({ nets: st.twoNets.length }))
  check('双色: export twoNets["navy-yellow"] = cell:digit', (ex.twoNets || {})['navy-yellow'] === startKey, JSON.stringify(ex.twoNets))
  check('双色: stateId unchanged; history 双色 label', ex.stateId === baseId && st.history.blocks.some((b) => /双色/.test(b.label)), JSON.stringify({ stateId: ex.stateId, blocks: st.history.blocks.map((b) => b.label) }))
  await p.opt('two:pair:navy-yellow'); await sleep(240)
  const hiddenDom = await p.dom(); const hiddenEx = (await p.exportState()).state
  check('双色 隐藏: net paint gone, start retained in export', hiddenDom.twoNets.length === 0 && (hiddenEx.twoNets || {})['navy-yellow'] === startKey, JSON.stringify({ dom: hiddenDom.twoNets.length, nets: hiddenEx.twoNets }))
  await p.opt('two:pair:navy-yellow'); await sleep(240)
  const shownDom = await p.dom()
  check('双色 显示: net paints again', shownDom.twoNets.length > 0, JSON.stringify({ nets: shownDom.twoNets.length }))
  await p.escape()
  await p.tab('candcolor')
  const someKey = S.candidateKeys(base).find((k) => !k.startsWith(startCell + ':'))
  const [ccCell, ccDigit] = someKey.split(':')
  await p.cand(ccCell, Number(ccDigit)); await sleep(160)
  await p.opt('candcolor:clear'); await sleep(220)
  const afterK = (await p.exportState()).state; const afterKDom = await p.dom()
  check('K 清除: clears manual candColors only, keeps twoNets start & net paint', Object.keys(S.candColorsOf(afterK)).filter((k) => Object.values(S.candColorsOf(afterK)[k] || {}).some((c) => c !== 'white')).length === 0 && (afterK.twoNets || {})['navy-yellow'] === startKey && afterKDom.twoNets.length > 0, JSON.stringify({ cc: S.candColorsOf(afterK), nets: afterK.twoNets, paint: afterKDom.twoNets.length }))
  await p.tab('two')
  const otherCell = biv.find((k) => k !== startCell) || biv[1]
  const otherDigit = base.candidates[otherCell].slice().sort((a, b) => a - b)[0]
  await p.opt('two:pair:pine-pink'); await sleep(120)
  await p.cand(otherCell, otherDigit); await sleep(260)
  const twoEx = (await p.exportState()).state; const twoDom = await p.dom()
  check('双色 多网络: two presets coexist with their own starts', (twoEx.twoNets || {})['navy-yellow'] === startKey && (twoEx.twoNets || {})['pine-pink'] === otherCell + ':' + otherDigit && twoDom.twoNets.length > 0, JSON.stringify(twoEx.twoNets))
  await p.opt('two:pair:navy-yellow'); await sleep(120)
  await p.cand(startCell, startDigit); await sleep(260)
  const cancelEx = (await p.exportState()).state
  check('双色 取消: clicking its start again removes that net, other kept', !(cancelEx.twoNets || {})['navy-yellow'] && (cancelEx.twoNets || {})['pine-pink'] === otherCell + ':' + otherDigit, JSON.stringify(cancelEx.twoNets))
  await p.reload()
  const reloadEx = (await p.exportState()).state; const reloadDom = await p.dom()
  check('refresh: twoNets start & paint persist', (reloadEx.twoNets || {})['pine-pink'] === otherCell + ':' + otherDigit && reloadDom.twoNets.length > 0, JSON.stringify({ nets: reloadEx.twoNets, paint: reloadDom.twoNets.length }))
})

loop('als ALS：按选区自动推断（不再手动分组）/命中：ALS-XY-Wing 即执行按钮/执行清标注/撤销清标注/刷新', async (p, { check }) => {
  await p.fresh()
  await p.choosePuzzle('Nx34') // 地狱练习 ⑤ — full candidates contain an ALS XY-Wing
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const base = (await p.exportState()).state
  const baseId = base.stateId
  const wing = S.findAlsXyWing(base)
  check('test setup: Nx34 + 全标; found an ALS XY-Wing (1–2 cell groups)', !!wing, wing ? JSON.stringify({ A: wing.groups.A.cells, B: wing.groups.B.cells, C: wing.groups.C.cells, x: wing.x, y: wing.y, z: wing.z, targets: wing.targets }) : 'none')
  if (!wing) return
  const all = [...wing.groups.A.cells, ...wing.groups.B.cells, ...wing.groups.C.cells].sort()
  const selectAll = async () => { await p.escape(); await sleep(160); await p.tab('tools'); await sleep(260); for (const c of all) await p.cell(c); await sleep(220) }
  const noGroupOpt = () => p.eval(`!!document.querySelector('figure [data-sb-option="als:group:A"]')`)
  await selectAll()
  await p.click('figure [data-sb-option="family:als"]'); await sleep(720)
  const st = await p.dom(); const ex = (await p.exportState()).state
  const als0 = Array.isArray(ex.als) && ex.als.length === 1 ? ex.als[0] : null
  const exTargets = als0 ? (als0.targets || []).map((t) => t.cell).sort() : []
  const optsA = await p.eval(`[...document.querySelectorAll('figure [data-sb-option]')].map((e) => e.getAttribute('data-sb-option'))`)
  // 续四十–续四十二（13:30/13:34/13:36）：ALS 查看态不再有 隐藏/A/B/C/X/Y/Z/目标/清除 子菜单，只剩一个「命中：ALS-XY-Wing」按钮（als:execute）
  check('ALS 自动推断：选 A/B/C 全部格 → 点 ALS 直接落标注（不跳 A/B/C 构建页：无 als:group 选项；子菜单只剩「命中：ALS-XY-Wing」= als:execute）；notation+legend+target 渲染', st.als.notation > 0 && st.als.legendRows > 0 && st.als.targets.length === exTargets.length && JSON.stringify(st.als.targets.slice().sort()) === JSON.stringify(exTargets) && JSON.stringify(optsA) === JSON.stringify(['als:execute']) && !(await noGroupOpt()), JSON.stringify({ opts: optsA, notation: st.als.notation, targets: st.als.targets }))
  const gA = als0 ? als0.groups.A.cells : []; const gB = als0 ? als0.groups.B.cells : []; const gC = als0 ? als0.groups.C.cells : []
  const gUnion = [...new Set([...gA, ...gB, ...gC])].sort()
  const gDisjoint = !gA.some((c) => gB.includes(c) || gC.includes(c)) && !gB.some((c) => gC.includes(c))
  check('ALS 自动推断：export als[0] 为 als-xy-wing；A/B/C 互不相交且合起来=所选的 16 格；时间轴记「ALS：按选区推断 ALS-XY-Wing：X=… Y=… Z=…」；stateId/候选不变（标注层）', !!als0 && als0.type === 'als-xy-wing' && gDisjoint && JSON.stringify(gUnion) === JSON.stringify(all) && ex.stateId === baseId && st.history.blocks.some((b) => /^ALS：按选区推断 ALS-XY-Wing：X=\d+ Y=\d+ Z=/.test(b.label)), JSON.stringify({ disjoint: gDisjoint, union: gUnion.length, blocks: st.history.blocks.map((b) => b.label.slice(0, 30)) }))
  await p.quick('undo'); await sleep(380)
  const undoDom = await p.dom(); const undoEx = (await p.exportState()).state
  check('ALS 撤销：notation 消失、export als 空；退回工具页（不变成 A/B/C 构建器：无 als:group 选项）；时间轴记「撤销：ALS：按选区推断…」', undoDom.als.notation === 0 && (undoEx.als || []).length === 0 && !(await noGroupOpt()), JSON.stringify({ notation: undoDom.als.notation, tab: undoDom.activeTab, als: (undoEx.als || []).length }))
  // 撤销后重选全部 A/B/C 再点 ALS → 再次自动推断（命中按钮回来）；点「命中：ALS-XY-Wing」= 执行删数并清标注
  await selectAll()
  await p.click('figure [data-sb-option="family:als"]'); await sleep(720)
  const reDom = await p.dom(); const reEx = (await p.exportState()).state
  const reOpts = await p.eval(`[...document.querySelectorAll('figure [data-sb-option]')].map((e) => e.getAttribute('data-sb-option'))`)
  check('ALS 撤销后重选全部 A/B/C 再点 ALS → 再次自动推断成功（notation 回来；只剩「命中：ALS-XY-Wing」按钮）', reDom.als.notation > 0 && JSON.stringify(reOpts) === JSON.stringify(['als:execute']), JSON.stringify({ notation: reDom.als.notation, opts: reOpts }))
  const targetPairs = (als0 && als0.targets || []).flatMap((t) => (t.digits || []).map((d) => [t.cell, String(d)]))
  const reCand = reEx.candidates || {}
  const markedTargets = targetPairs.filter(([c, d]) => Array.isArray(reCand[c]) && reCand[c].map(String).includes(d))
  await p.click('figure [data-sb-option="als:execute"]'); await sleep(900)
  const execDom = await p.dom(); const execEx = (await p.exportState()).state
  const execCand = execEx.candidates || {}
  const removed = markedTargets.filter(([c, d]) => !(Array.isArray(execCand[c]) && execCand[c].map(String).includes(d)))
  check('点「命中：ALS-XY-Wing」直接执行：目标删数已删（候选移除）、notation 清 0、export als 空、工具标注清掉（无 ghost 层）、时间轴记「执行 ALS 删数：…」、反馈「ALS 标注已清除」；stateId 变化（候选已改）', markedTargets.length > 0 && removed.length === markedTargets.length && execDom.als.notation === 0 && (execEx.als || []).length === 0 && execEx.stateId !== reEx.stateId && execDom.history.blocks.some((b) => /^执行 ALS 删数：/.test(b.label)) && execDom.history.blocks.some((b) => /^执行 ALS 删数：/.test(b.label) && b.label.length > 8), JSON.stringify({ markedTargets, removed, notation: execDom.als.notation, als: (execEx.als || []).length, blocks: execDom.history.blocks.map((b) => b.label.slice(0, 36)) }))
  // 撤销执行：候选恢复、时间轴记「撤销：执行 ALS 删数…」；工具标注仍为清空（不回到识别态标注）
  await p.quick('undo'); await sleep(420)
  const undoExecDom = await p.dom(); const undoExecEx = (await p.exportState()).state
  const undoExecCand = undoExecEx.candidates || {}
  const restored = markedTargets.filter(([c, d]) => Array.isArray(undoExecCand[c]) && undoExecCand[c].map(String).includes(d))
  check('撤销执行 ALS：候选恢复（保留执行前的删数状态）、stateId 回到执行前、notation 仍 0/export als 空（撤销后工具标注也清掉，不回到 ALS 识别态）、时间轴记「撤销：执行 ALS 删数…」', restored.length === markedTargets.length && undoExecEx.stateId === reEx.stateId && undoExecDom.als.notation === 0 && (undoExecEx.als || []).length === 0 && undoExecDom.history.blocks.some((b) => /^撤销：执行 ALS 删数/.test(b.label)), JSON.stringify({ restored: restored.length, stateIdSame: undoExecEx.stateId === reEx.stateId, notation: undoExecDom.als.notation, blocks: undoExecDom.history.blocks.map((b) => b.label.slice(0, 36)) }))
  // 再推断一次 → 刷新后 ALS notation + export als persist
  await selectAll()
  await p.click('figure [data-sb-option="family:als"]'); await sleep(720)
  const beforeReload = (await p.exportState()).state
  await p.reload()
  const reloadDom = await p.dom(); const reloadEx = (await p.exportState()).state
  check('refresh: ALS notation + export als persist', reloadDom.als.notation > 0 && Array.isArray(reloadEx.als) && reloadEx.als.length === 1 && reloadEx.stateId === beforeReload.stateId, JSON.stringify({ notation: reloadDom.als.notation, als: (reloadEx.als || []).length }))
})

loop('multi 多选/选区：Ctrl 纯选择 + 多选持久/刷新/Escape/高亮切换取消/导出 view', async (p, { check }) => {
  await p.fresh()
  const base = (await p.exportState()).state
  const [c1, c2, c3] = S.emptyCells(base).slice(0, 3)
  await p.cell(c1); await p.cell(c2, { modifiers: 2 }); await p.cell(c3, { modifiers: 2 }); await sleep(160)
  let st = await p.dom()
  check('Ctrl+click: 3 cells selected, 多选 button stays OFF', JSON.stringify(st.selection.slice().sort()) === JSON.stringify([c1, c2, c3].sort()) && st.multi === false, JSON.stringify({ sel: st.selection, multi: st.multi }))
  const selState = (await p.exportState()).state
  check('export view: selectedCells carries the 3 cells (multiMode false)', JSON.stringify((selState.view || {}).selectedCells || []) === JSON.stringify([c1, c2, c3].sort()) && (selState.view || {}).multiMode === false, JSON.stringify(selState.view))
  check('selection: no board edit; stateId unchanged', selState.stateId === base.stateId && Object.keys(selState.values).length === Object.keys(base.values).length)
  await p.escape(); await p.escape()
  const d0 = await p.dom()
  check('Escape: clears selection', d0.selection.length === 0, JSON.stringify(d0.selection))
  await p.quick('multi'); await sleep(120)
  await p.cell(c1); await p.cell(c2); await sleep(160)
  st = await p.dom()
  check('多选 ON: tapping toggles cells (2 selected, multi pressed)', JSON.stringify(st.selection.slice().sort()) === JSON.stringify([c1, c2].sort()) && st.multi === true, JSON.stringify({ sel: st.selection, multi: st.multi }))
  check('多选: draft UI key written (selection/multi persisted)', st.draftKeys.some((k) => k.startsWith('sudoku-board:edit-ui:v1:')), JSON.stringify(st.draftKeys))
  await p.reload()
  const reloaded = await p.dom()
  check('refresh: selection + 多选 mode restored from draft', JSON.stringify(reloaded.selection.slice().sort()) === JSON.stringify([c1, c2].sort()) && reloaded.multi === true, JSON.stringify({ sel: reloaded.selection, multi: reloaded.multi }))
  await p.tab('highlight')
  await p.opt('highlight:5'); await sleep(200)
  const afterHl = await p.dom()
  check('高亮切换: cancels multi-selection (2+ cells) while 多选 button stays ON', afterHl.selection.length === 0 && afterHl.multi === true, JSON.stringify({ sel: afterHl.selection, multi: afterHl.multi }))
  await p.cell(c1); await sleep(120)
  const single = await p.dom()
  check('多选 ON: single cell selected keeps 多选 pressed', JSON.stringify(single.selection) === JSON.stringify([c1]) && single.multi === true, JSON.stringify({ sel: single.selection, multi: single.multi }))
  await p.escape(); await sleep(120)
  const esc = await p.dom()
  check('Escape: clears selection + drops persisted UI state (多选 off)', esc.selection.length === 0 && esc.multi === false && !esc.draftKeys.some((k) => k.startsWith('sudoku-board:edit-ui:v1:')), JSON.stringify({ sel: esc.selection, multi: esc.multi, draft: esc.draftKeys }))
})

loop('cmdclick Mac Cmd+click 一次性多选（Meta 真实修饰键）：按下/松开 Cmd 时序 + 已填格高亮保持 + 跨格 + 紧跟普通点击 + 快速连续点', async (p, { check }) => {
  const hlDigits = (d) => [...new Set(d.hl.values.concat(d.hl.candidates).map((x) => x.split(':')[1]))].sort().join(',')
  const sameSet = (a, b) => JSON.stringify((a || []).slice().sort()) === JSON.stringify((b || []).slice().sort())
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(780)
  const base = (await p.exportState()).state
  let d = await p.dom()
  check('setup: Nx25 全标候选、r1c4=4 / r2c3=8 已填、无选区/无高亮', d.values.r1c4 === 4 && d.values.r2c3 === 8 && d.selection.length === 0 && d.hl.values.length === 0 && d.hl.candidates.length === 0, JSON.stringify({ v14: d.values.r1c4, v23: d.values.r2c3, sel: d.selection }))

  // (1) 按住 Cmd（真实 Meta=4，不是 Ctrl=2）连续点 3 格：纯选择、多选按钮保持 OFF、高亮不变
  await p.cell('r1c1', { modifiers: 4 }); await p.cell('r1c2', { modifiers: 4 }); await p.cell('r1c3', { modifiers: 4 }); await sleep(160)
  d = await p.dom()
  check('Cmd+click（Meta 按住）：3 格入选、多选按钮保持 OFF、无高亮', sameSet(d.selection, ['r1c1', 'r1c2', 'r1c3']) && d.multi === false && hlDigits(d) === '', JSON.stringify({ sel: d.selection, multi: d.multi, hl: hlDigits(d) }))
  const ex = (await p.exportState()).state
  check('Cmd+click: 不编辑盘面（stateId 不变）+ export view selectedCells/multiMode=false', ex.stateId === base.stateId && sameSet((ex.view || {}).selectedCells, ['r1c1', 'r1c2', 'r1c3']) && (ex.view || {}).multiMode === false, JSON.stringify({ same: ex.stateId === base.stateId, view: ex.view }))

  // (2) 续十三核心：Cmd 比鼠标左键早几毫秒松开（pointerdown 带 Cmd / pointerup 不带）——仍按修饰点击判定
  await p.escape(); await sleep(160)
  await p.cell('r1c1', { modifiers: 4, releaseModifiers: 0 })
  await p.cell('r1c2', { modifiers: 4, releaseModifiers: 0 })
  await p.cell('r1c3', { modifiers: 4, releaseModifiers: 0 }); await sleep(180)
  d = await p.dom()
  check('Cmd 早于鼠标左键松开（press meta=4 / release meta=0）：3 格全部入选（旧版只剩最后一格）、多选 OFF、无高亮', sameSet(d.selection, ['r1c1', 'r1c2', 'r1c3']) && d.multi === false && hlDigits(d) === '', JSON.stringify({ sel: d.selection, multi: d.multi }))

  // (3) 抖动场景：先按住 Cmd 点 r1c1，再点 r1c2 时提前松 Cmd → r1c1 不能被替换丢选
  await p.escape(); await sleep(160)
  await p.cell('r1c1', { modifiers: 4 })
  await p.cell('r1c2', { modifiers: 4, releaseModifiers: 0, holdMs: 70 }); await sleep(160)
  d = await p.dom()
  check('Cmd 抖动（r1c1 后点 r1c2 时提前松 Cmd）：选区 [r1c1,r1c2]（旧版 r1c1 被替换丢选）', sameSet(d.selection, ['r1c1', 'r1c2']) && d.multi === false, JSON.stringify({ sel: d.selection }))

  // (4) 已填格：高亮 4 + 选中 r1c4；Cmd+click 已填 8（r2c3）且提前松 Cmd → 加选、高亮仍 4（旧版切 8 且清掉 r1c4）
  await p.escape(); await sleep(160)
  await p.cell('r1c4'); await sleep(160)
  d = await p.dom()
  check('setup: 普通点已填 4（r1c4）→ 高亮 4、选中 [r1c4]', sameSet(d.selection, ['r1c4']) && hlDigits(d) === '4', JSON.stringify({ sel: d.selection, hl: hlDigits(d) }))
  await p.cell('r2c3', { modifiers: 4, releaseModifiers: 0 }); await sleep(180)
  d = await p.dom()
  check('高亮 4 时 Cmd+click 已填 8（提前松 Cmd）：加选 r2c3、高亮仍 4（不切 8、不清选区）', sameSet(d.selection, ['r1c4', 'r2c3']) && hlDigits(d) === '4', JSON.stringify({ sel: d.selection, hl: hlDigits(d) }))

  // (5) 取消选中：已选 r1c1；Cmd+click 同格且提前松 Cmd → 退选（旧版仍保持选中）
  await p.escape(); await p.escape(); await sleep(200)
  await p.cell('r1c1', { modifiers: 4 }); await sleep(140)
  await p.cell('r1c1', { modifiers: 4, releaseModifiers: 0 }); await sleep(180)
  d = await p.dom()
  check('Cmd+click 已选格取消选中（提前松 Cmd）：选区清空', d.selection.length === 0 && d.multi === false, JSON.stringify({ sel: d.selection }))

  // (6) 按下后才按 Cmd（press meta=0 / release meta=4）仍按修饰点击（原生 click 兜底）
  await p.escape(); await sleep(160)
  await p.cell('r1c1'); await sleep(120)
  await p.cell('r1c2', { modifiers: 0, releaseModifiers: 4 }); await sleep(180)
  d = await p.dom()
  check('按下后才按 Cmd（press meta=0 / release meta=4）：加选 r1c2，r1c1 保留', sameSet(d.selection, ['r1c1', 'r1c2']), JSON.stringify({ sel: d.selection }))

  // (7) 跨格按下/松开（Cmd 按住）：按下格入选；紧接着的普通点击不能被残留的尾随 click 保护吞掉
  await p.escape(); await sleep(160)
  await p.cell('r1c1', { modifiers: 4, to: '[data-cell="r1c2"]' }); await sleep(120)
  d = await p.dom()
  check('Cmd+click 跨格（按 r1c1 / 松 r1c2）：按下的格 r1c1 入选', sameSet(d.selection, ['r1c1']), JSON.stringify({ sel: d.selection }))
  await p.cell('r1c3'); await sleep(160)
  d = await p.dom()
  check('跨格 Cmd+click 后紧跟普通点 r1c3：普通点生效、选区 [r1c3]（旧版被残留保护吞掉仍停在 r1c1）', sameSet(d.selection, ['r1c3']), JSON.stringify({ sel: d.selection }))

  // (8) 快速连续 Cmd+click（hold 10ms）4 格（含已填格 r1c4）
  await p.escape(); await sleep(160)
  for (const cell of ['r1c1', 'r1c2', 'r1c3', 'r1c4']) await p.cell(cell, { modifiers: 4, holdMs: 10 })
  await sleep(160)
  d = await p.dom()
  check('快速连续 Cmd+click 4 格（hold 10ms，含已填 4）：4 格全入选、多选 OFF', sameSet(d.selection, ['r1c1', 'r1c2', 'r1c3', 'r1c4']) && d.multi === false, JSON.stringify({ sel: d.selection, multi: d.multi }))
})

loop('toolkeys 工具快捷键 QWER + ASDF（经典）：Q 填数/W 候选/E 着色/R 高亮/A 链/S 候选色/D 双色/F 工具；旧 G/H/L/K/T 失效；8 页签（工具最后、原 ALS 位置）；ALS 走工具键；Selected 只蓝框；角标/aria/提示同步', async (p, { check }) => {
  await p.fresh()
  const tabs = await p.eval(`[...document.querySelectorAll('[data-sb-tool]')].map((e) => ({ tool: e.getAttribute('data-sb-tool'), key: (e.querySelector('[data-sb-tool-key]') || { getAttribute: () => null }).getAttribute('data-sb-tool-key'), aria: e.getAttribute('aria-keyshortcuts'), title: e.getAttribute('title'), pressed: e.getAttribute('aria-pressed') }))`)
  const tools = tabs.map((t) => t.tool)
  const keys = tabs.map((t) => t.key)
  // 续二十 (2026-12-28 20:14 user): 「测试页里 "ALS" 去掉，然后 "工具"放到 "ALS"的位置，快捷键还是F」
  check('经典 8 工具页签（续二十）：填数/候选/着色/高亮/链/候选色/双色/工具 —— 工具在最后（原 ALS 位置），ALS 不再是独立页签；角标 Q W E R A S D F', JSON.stringify(tools) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools']) && JSON.stringify(keys) === JSON.stringify(['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F']) && !tools.includes('als'), JSON.stringify({ tools, keys }))
  check('aria-keyshortcuts 与角标一致（Q/W/E/R/A/S/D/F）', tabs.every((t) => t.aria === t.key), JSON.stringify(tabs.map((t) => t.aria)))
  check('工具页签提示：逻辑（快捷键 F）', tabs[7].title === '逻辑（快捷键 F）', JSON.stringify(tabs[7].title))
  // 提示行：候选模式（无选中）时 note 行显示快捷键提示（高亮模式 note 行显示高亮说明）
  await p.tab('candidate'); await sleep(180)
  const hintText = (await p.dom()).note || ''
  check('工具条提示写「快捷键 Q/W/E/R/A/S/D/F 切页签」（无旧 H/L/K/T 键位）', /快捷键 Q\/W\/E\/R\/A\/S\/D\/F 切页签/.test(hintText) && !/Q\/W\/E\/H\/L\/K\/T|H 高亮|L 链|K 候选色|T 双色/.test(hintText), JSON.stringify(hintText.slice(0, 80)))
  const base = (await p.exportState()).state
  const seq = [['q', 'digit'], ['w', 'candidate'], ['e', 'color'], ['r', 'highlight'], ['a', 'link'], ['s', 'candcolor'], ['d', 'two'], ['f', 'tools']]
  const got = []
  for (const [k, want] of seq) {
    await p.key(k); await sleep(150)
    const d = await p.dom()
    got.push([k, d.activeTab, want, d.selection.length, d.history.steps])
  }
  check('按 Q/W/E/R/A/S/D/F 依次切到 填数/候选/着色/高亮/链/候选色/双色/工具（8/8；F = 工具、不再是 ALS）', got.every((g) => g[1] === g[2] && g[3] === 0 && g[4] === 0), JSON.stringify(got.map((g) => g[0] + '→' + g[1])))
  await p.key('q'); await sleep(130)
  const oldKeys = []
  for (const k of ['g', 'h', 'l', 'k', 't']) { await p.key(k); await sleep(130); oldKeys.push([k, (await p.dom()).activeTab]) }
  check('旧工具键 G/H/L/K/T 不再切页签（停在 填数；G 退役，不再是工具）', oldKeys.every((o) => o[1] === 'digit'), JSON.stringify(oldKeys))
  await p.key('a'); await sleep(130)
  check('A = 链；再按 F = 工具（不再是 ALS）', (await p.dom()).activeTab === 'link' && (await p.key('f'), await sleep(150), (await p.dom()).activeTab === 'tools'), JSON.stringify({ afterA: 'link', afterF: 'tools' }))
  // ALS 仍是工具页签里的第 5 个键：工具 → ALS → 构建器（工具页签保持按下），再按 F/点工具回 5 键
  await p.click('figure [data-sb-option="family:als"]'); await sleep(360)
  let d = await p.dom()
  const alsOpts = await p.eval(`[...document.querySelectorAll('figure [data-sb-option]')].map((e) => e.getAttribute('data-sb-option'))`)
  const alsTabs = await p.eval(`[...document.querySelectorAll('[data-sb-tool]')].map((e) => e.getAttribute('data-sb-tool') + (e.getAttribute('aria-pressed') === 'true' ? '*' : ''))`)
  const alsFbNoSel = await p.eval(`(document.querySelector('figure [data-sb-tag-feedback]') || {}).textContent || ''`)
  check('ALS 键（续三十二）：工具 → 点 ALS 无选区 → 不跳 A/B/C 构建器（无 als:group/als:generate 选项）；留工具页 7 键 + 清空所选，反馈提示先选 A/B/C 三组所有格；8 页签、无 ALS 页签、tools*；不改盘面/时间轴', JSON.stringify(alsTabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools*']) && JSON.stringify(alsOpts.slice(0, 8)) === JSON.stringify(['family:remainders', 'family:subsets', 'family:fish', 'family:wings', 'family:unique', 'family:chains', 'family:rings', 'family:als']) && alsOpts.length === 9 && /^tool:clear/.test(alsOpts[8] || '') && /先把 A\/B\/C/.test(alsFbNoSel) && (await p.exportState()).state.stateId === base.stateId, JSON.stringify({ alsTabs, alsOpts, fb: alsFbNoSel.slice(0, 60), active: d.activeTab, stateSame: (await p.exportState()).state.stateId === base.stateId, steps: d.history.steps }))
  await p.key('f'); await sleep(160)
  const backOpts = await p.eval(`[...document.querySelectorAll('figure [data-sb-option]')].map((e) => e.getAttribute('data-sb-option'))`)
  check('工具页按 F → 仍是「工具」页签 8 键（剩余/数对/鱼/翼/唯一解/数链/数环/ALS + 清空所选，按难度排序）；仍不改盘面/时间轴', JSON.stringify(backOpts) === JSON.stringify(['family:remainders', 'family:subsets', 'family:fish', 'family:wings', 'family:unique', 'family:chains', 'family:rings', 'family:als', 'tool:clear']) && (await p.dom()).history.steps === 0, JSON.stringify({ backOpts }))
  // 续二十 (20:51 user): 「数对/数链/鱼这些按钮怎么风格和其它的按钮不一样…字都大一圈…没有遵循统一风格」
  const styleOf = async (sel) => p.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return { fs: s.fontSize, fw: s.fontWeight, ls: s.letterSpacing, h: Math.round(r.height), br: s.borderRadius, bg: s.backgroundColor, bgi: s.backgroundImage, bc: s.borderColor, col: s.color, sh: s.boxShadow, pad: s.padding } })()`)
  const parkMouse = async () => { await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4 }); await sleep(120) }
  await parkMouse()
  await p.key('r'); await sleep(220)
  const refStyle = await styleOf('figure [data-sb-option="highlight:xy"]')
  const refClear = await styleOf('figure [data-sb-option="highlight:clear"]')
  await parkMouse()
  await p.key('f'); await sleep(240)
  await parkMouse()
  const toolStyles = {}
  for (const id of ['family:remainders', 'family:subsets', 'family:fish', 'family:wings', 'family:unique', 'family:chains', 'family:rings', 'family:als', 'tool:clear']) toolStyles[id] = await styleOf(`figure [data-sb-option="${id}"]`)
  const sameStyle = (a, b) => !!a && !!b && a.fs === b.fs && a.fw === b.fw && a.ls === b.ls && a.h === b.h && a.br === b.br && a.bg === b.bg && a.bgi === b.bgi && a.bc === b.bc && a.col === b.col && a.sh === b.sh && a.pad === b.pad
  check('工具键统一风格（续二十 20:51；续二十五加唯一解）：数对/数链/翼/鱼/剩余/唯一解/ALS/清空所选 vs 高亮页的 XY/清除 → 同字号 13px / 字重 600 / 同高 46 / 圆角 10 / 底色 rgb(255,255,255) / 无渐变 / 同边框色 / 同文字色 / 字距 normal / 同阴影 / 同内边距（只保留小图标）', sameStyle(refStyle, toolStyles['family:subsets']) && sameStyle(refStyle, toolStyles['family:fish']) && sameStyle(refStyle, toolStyles['family:remainders']) && sameStyle(refStyle, toolStyles['family:unique']) && sameStyle(refClear, toolStyles['tool:clear']) && Object.values(toolStyles).every((st) => st.fs === '13px' && st.fw === '600' && st.bgi === 'none' && st.ls === 'normal' && st.h === 46 && st.bg === 'rgb(255, 255, 255)' && st.br === '10px'), JSON.stringify({ refStyle, refClear, toolStyles }))
  const ex = (await p.exportState()).state
  check('切页签/进 ALS/回工具不改盘面/不写时间轴（stateId 不变、steps=0）', ex.stateId === base.stateId && (await p.dom()).history.steps === 0, JSON.stringify({ same: ex.stateId === base.stateId }))

  // 续二十 (2026-12-28 20:22 user): 「Selected 的UI…只是边框变蓝，背景不需要淡蓝色。淡蓝色是用在其他地方的」
  await p.fresh()
  await p.click('[data-cell="r5c5"]'); await sleep(260)
  const selPaint = await p.eval(`(() => {
    const rects = [...document.querySelectorAll('[data-sb-selection]')].map((e) => ({ cell: e.getAttribute('data-sb-selection-cell'), fill: e.getAttribute('fill'), stroke: e.getAttribute('stroke') }));
    const o = document.querySelector('[data-sb-selection-outline]');
    const fills = [...document.querySelectorAll('figure svg [fill]')].map((e) => (e.getAttribute('fill') || '').replace(/\s/g, ''));
    return { rects, outline: o ? { stroke: o.getAttribute('stroke'), w: o.getAttribute('stroke-width'), fill: o.getAttribute('fill') } : null, wash24: fills.filter((f) => f === 'rgba(11,79,189,.24)').length, pale14: fills.filter((f) => f === 'rgba(11,79,189,.14)').length };
  })()`)
  check('Selected 只蓝边框：选中 r5c5 → data-sb-selection rect fill=none（背景不淡蓝）；outline 蓝边 stroke=#0b4fbd 3.2；全盘无 rgba(11,79,189,.24) 填充', selPaint.rects.length === 1 && selPaint.rects[0].cell === 'r5c5' && selPaint.rects[0].fill === 'none' && selPaint.rects[0].stroke === 'none' && !!selPaint.outline && selPaint.outline.stroke === '#0b4fbd' && selPaint.outline.w === '3.2' && selPaint.outline.fill === 'none' && selPaint.wash24 === 0, JSON.stringify(selPaint))
  await p.click('[data-cell="r1c4"]'); await sleep(300)
  const hlPaint = await p.eval(`(() => {
    const sel = document.querySelector('[data-sb-selection-cell="r1c4"]');
    const hl = [...document.querySelectorAll('[data-sb-highlight]')].map((e) => ({ cell: e.getAttribute('data-sb-highlight-cell'), fill: e.getAttribute('fill'), kind: e.getAttribute('data-sb-highlight') }));
    const fills = [...document.querySelectorAll('figure svg [fill]')].map((e) => (e.getAttribute('fill') || '').replace(/\s/g, ''));
    return { selFill: sel ? sel.getAttribute('fill') : null, hl, wash24: fills.filter((f) => f === 'rgba(11,79,189,.24)').length, pale14: fills.filter((f) => f === 'rgba(11,79,189,.14)').length, outline: (() => { const o = document.querySelector('[data-sb-selection-outline]'); return o ? { stroke: o.getAttribute('stroke'), w: o.getAttribute('stroke-width') } : null })() };
  })()`)
  const selHl = hlPaint.hl.find((x) => x.cell === 'r1c4')
  const otherHl = hlPaint.hl.filter((x) => x.cell !== 'r1c4')
  check('Selected 蓝框 + 高亮淡蓝保留（续二十一 21:36 修）：点已填 r1c4(4) → 选中 rect fill=none + 蓝边；r1c4 仍是高亮格 → 自身淡蓝 tint 保留 rgba(11,79,189,.14)（selected 不再把高亮格盖成白底）；其它高亮 4 的格同样淡蓝；全部高亮格都有 .14（pale14==hl.length）；无 .24 选中底', hlPaint.selFill === 'none' && selHl && selHl.fill === 'rgba(11,79,189,.14)' && otherHl.length > 0 && otherHl.every((x) => x.fill === 'rgba(11,79,189,.14)') && hlPaint.pale14 === hlPaint.hl.length && hlPaint.wash24 === 0 && hlPaint.outline && hlPaint.outline.stroke === '#0b4fbd', JSON.stringify({ selFill: hlPaint.selFill, selHl, other: otherHl.length, otherFill: otherHl[0] && otherHl[0].fill, pale14: hlPaint.pale14, wash24: hlPaint.wash24 }))
})

loop('quickkeys 信息行快捷键 Z 撤销 / X 双值 / C 自动1 / V 多选 / B 重做；XY 高亮改 Y（续十七）', async (p, { check }) => {
  await p.fresh()
  const info = await p.eval(`(() => {
    const q = (s) => document.querySelector('figure ' + s);
    const attr = (e, n) => (e ? e.getAttribute(n) : null);
    const keyOf = (s) => { const e = q(s); const b = e ? e.querySelector('[data-sb-quick-key]') : null; return b ? b.getAttribute('data-sb-quick-key') : null };
    const txt = (s) => { const e = q(s); return e ? e.textContent : null };
    return {
      undo: { aria: attr(q('[data-sb-undo]'), 'aria-keyshortcuts'), key: keyOf('[data-sb-undo]'), text: txt('[data-sb-undo]') },
      bilocal: { aria: attr(q('[data-sb-bilocal-toggle]'), 'aria-keyshortcuts'), key: keyOf('[data-sb-bilocal-toggle]'), text: txt('[data-sb-bilocal-toggle]') },
      auto1: { aria: attr(q('[data-sb-autosingle-toggle]'), 'aria-keyshortcuts'), key: keyOf('[data-sb-autosingle-toggle]'), text: txt('[data-sb-autosingle-toggle]') },
      multi: { aria: attr(q('[data-sb-multi-toggle]'), 'aria-keyshortcuts'), key: keyOf('[data-sb-multi-toggle]'), text: txt('[data-sb-multi-toggle]') },
      reset: { aria: attr(q('[data-sb-reset]'), 'aria-keyshortcuts'), key: keyOf('[data-sb-reset]'), text: txt('[data-sb-reset]') },
      note: (q('[data-sb-toolbar-note]') || {}).textContent || '',
    };
  })()`)
  check('信息行 5 个按钮快捷键角标/aria：撤销 Z、双值 X、自动1 C、多选 V、重做 B', info.undo.key === 'Z' && info.undo.aria === 'Z' && info.bilocal.key === 'X' && info.bilocal.aria === 'X' && info.auto1.key === 'C' && info.auto1.aria === 'C' && info.multi.key === 'V' && info.multi.aria === 'V' && info.reset.key === 'B' && info.reset.aria === 'B', JSON.stringify(info))
  check('按钮文字带角标：撤销Z / 双值X / 自动1C / 多选V / 重做B', info.undo.text === '撤销Z' && info.bilocal.text === '双值X' && info.auto1.text === '自动1C' && info.multi.text === '多选V' && info.reset.text === '重做B', JSON.stringify([info.undo.text, info.bilocal.text, info.auto1.text, info.multi.text, info.reset.text]))

  await p.tab('candidate'); await sleep(220)
  let d = await p.dom()
  check('提示行写 Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做', /Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做/.test(d.note || ''), JSON.stringify((d.note || '').slice(0, 120)))

  await p.opt('candidate:fillAll'); await sleep(760)
  // Z 撤销：删一个候选 → Z → 候选回来、记「撤销：…」、选区仍在
  const ex0 = (await p.exportState()).state
  const pick = Object.entries(ex0.candidates).find(([c, ds]) => ds.length >= 2)
  const cell = pick[0]; const dg = Number(pick[1][0])
  await p.cell(cell); await sleep(220)
  await p.key(String(dg)); await sleep(280)
  d = await p.dom() // DOM-only here: opening exportState is an outside click and would clear plain single selection
  check('Z 前置：删 ' + cell + ':' + dg + ' 生效、选区仍 ' + cell, !d.candidates.includes(cell + ':' + dg) && d.selection.join() === cell, JSON.stringify({ sel: d.selection, c: d.candidates.filter((x) => x.startsWith(cell + ':')) }))
  await p.key('z'); await sleep(360)
  d = await p.dom()
  check('Z = 撤销：候选 ' + cell + ':' + dg + ' 回来、时间轴记「撤销：…」、选区仍保留', d.candidates.includes(cell + ':' + dg) && d.history.blocks.some((b) => /^撤销：/.test(b.label)) && d.selection.join() === cell, JSON.stringify({ sel: d.selection, blocks: d.history.blocks.map((b) => b.label), c: d.candidates.filter((x) => x.startsWith(cell + ':')) }))

  // X 双值：开/关（stateId 不变、白框出现/消失）
  const stIdBefore = (await p.exportState()).state.stateId
  let ex = null
  await p.key('x'); await sleep(320)
  ex = (await p.exportState()).state; d = await p.dom()
  check('X = 双值：开（bilocal true、白框出现、stateId 不变）', d.bilocal === true && d.bilocalBoxes.length > 0 && ex.stateId === stIdBefore, JSON.stringify({ bilocal: d.bilocal, boxes: d.bilocalBoxes.length, same: ex.stateId === stIdBefore }))
  await p.key('x'); await sleep(280)
  d = await p.dom()
  check('X 再按：双值关（bilocal false、白框消失）', d.bilocal === false && d.bilocalBoxes.length === 0, JSON.stringify({ bilocal: d.bilocal, boxes: d.bilocalBoxes.length }))

  // Y = XY 高亮（高亮页签内）；X 在 高亮 页签里不再是 XY
  await p.tab('highlight'); await sleep(220)
  await p.key('y'); await sleep(300)
  d = await p.dom()
  check('Y = XY 高亮：XY 选项按下（高亮页签内）', d.pressed.includes('highlight:xy'), JSON.stringify({ pressed: d.pressed, xy: d.hl.xy.length }))
  await p.key('y'); await sleep(260)
  d = await p.dom()
  check('Y 再按：XY 关闭（XY 选项不再按下）', !d.pressed.includes('highlight:xy'), JSON.stringify({ pressed: d.pressed, xy: d.hl.xy.length }))
  await p.key('x'); await sleep(300)
  d = await p.dom()
  check('高亮页签里按 X = 双值（不再是 XY）：bilocal 开、XY 未按下', d.bilocal === true && !d.pressed.includes('highlight:xy'), JSON.stringify({ bilocal: d.bilocal, pressed: d.pressed }))
  await p.key('x'); await sleep(260)
  d = await p.dom()
  check('再按 X 关双值（bilocal false）', d.bilocal === false, JSON.stringify({ bilocal: d.bilocal }))

  // V 多选：开/关
  await p.key('v'); await sleep(260)
  d = await p.dom()
  check('V = 多选：开（multi true）', d.multi === true, JSON.stringify({ multi: d.multi }))
  await p.key('v'); await sleep(260)
  d = await p.dom()
  check('V 再按：多选关（multi false）', d.multi === false, JSON.stringify({ multi: d.multi }))

  // C 自动1：开/关；旧 N 不再触发自动1
  await p.key('c'); await sleep(720)
  d = await p.dom()
  check('C = 自动1：开（auto1 true）', d.auto1 === true, JSON.stringify({ auto1: d.auto1 }))
  await p.key('c'); await sleep(360)
  d = await p.dom()
  check('C 再按：自动1 关（auto1 false）', d.auto1 === false, JSON.stringify({ auto1: d.auto1 }))
  await p.key('n'); await sleep(360)
  d = await p.dom()
  check('旧 N 不再切换自动1（auto1 仍 false）', d.auto1 === false, JSON.stringify({ auto1: d.auto1 }))

  // B 重做：单次按下 = 时间轴末尾追加「重启」+ 回题目最初（清空编辑/选区/高亮/多选/自动1/双值）；题目最初再按 B 无操作、也不再是双值
  await p.escape(); await sleep(180)
  d = await p.dom()
  const stepsBefore = d.history.steps
  await p.key('b'); await sleep(720)
  d = await p.dom(); ex = (await p.exportState()).state
  check('B = 重做：回题目最初（候选清零、只剩给定）、时间轴末尾「重启」、重做按钮变灰', Object.keys(ex.values).length === d.givens.length && ex.candidates && Object.keys(ex.candidates).length === 0 && d.candidates.length === 0 && d.resetDisabled === true && d.history.blocks.some((b) => b.label === '重启' && b.current === true), JSON.stringify({ values: Object.keys(ex.values).length, givens: d.givens.length, resetDisabled: d.resetDisabled, blocks: d.history.blocks.map((b) => b.label) }))
  check('B 重做同时清 自动1/双值/多选/选区/高亮', d.auto1 === false && d.bilocal === false && d.multi === false && d.selection.length === 0 && d.hl.values.length === 0 && d.hl.candidates.length === 0 && d.hl.xy.length === 0, JSON.stringify({ auto1: d.auto1, bilocal: d.bilocal, multi: d.multi, sel: d.selection, hl: d.hl }))
  const stepsAfterReset = d.history.steps
  await p.key('b'); await sleep(360)
  d = await p.dom()
  check('题目最初再按 B：无操作（steps 不变、双值不被旧 B 语义触发）', d.history.steps === stepsAfterReset && d.bilocal === false && d.resetDisabled === true && stepsAfterReset > stepsBefore, JSON.stringify({ steps: d.history.steps, after: stepsAfterReset, before: stepsBefore, bilocal: d.bilocal }))
})

loop('timeline 撤销/回看/前进/新操作截断：记录节点、灰色未来、按钮禁用', async (p, { check }) => {
  await p.fresh()
  const base = (await p.exportState()).state
  const [c1, c2] = S.emptyCells(base).slice(0, 2)
  const d1 = S.legalDigits(base, c1)[0]
  const d2 = S.legalDigits(base, c2)[0]
  await p.tab('candidate')
  await p.cell(c1); await p.opt('candidate:' + d1); await sleep(140)
  const s1 = (await p.exportState()).state
  await p.cell(c2); await p.opt('candidate:' + d2); await sleep(140)
  const s2 = (await p.exportState()).state
  await p.tab('color'); await p.cell(c2); await p.opt('color:g'); await sleep(140)
  const s3 = (await p.exportState()).state
  let st = await p.dom()
  check('3 ops: latest 3 blocks shown (开始 folded under 更早), current at last', st.history.blocks.length === 3 && st.history.blocks[2].current === true && st.history.blocks[0].first === 1 && st.history.older === true && st.history.steps === 3 && st.history.count === 4, JSON.stringify({ blocks: st.history.blocks.map((b) => [b.first, b.label, b.current, b.future]), older: st.history.older, steps: st.history.steps, count: st.history.count }))
  await p.click(`[data-sb-history-block="1"]`); await sleep(260)
  const backDom = await p.dom(); const backEx = (await p.exportState()).state
  check('回看: board returns to op1 state', backEx.stateId === s1.stateId && backEx.stateId !== s3.stateId, JSON.stringify({ s1: s1.stateId, got: backEx.stateId }))
  check('回看: later blocks kept as gray future (2 future, current at op1)', backDom.history.futureCount === 2 && backDom.history.blocks.filter((b) => b.future).length === 2 && backDom.history.blocks[0].current === true && backDom.history.blocks[0].label === '候选 +' + d1 + ' ' + c1, JSON.stringify(backDom.history.blocks.map((b) => [b.first, b.label, b.current, b.future])))
  const backRec = await p.exportRecord()
  check('回看: export record timeline marks future=true entries & futureCount=2', backRec.rec.timeline.futureCount === 2 && backRec.rec.timeline.entries.filter((e) => e.future).length === 2 && backRec.rec.stateId === s1.stateId, JSON.stringify({ fc: backRec.rec.timeline.futureCount, fut: backRec.rec.timeline.entries.map((e) => e.future) }))
  await p.click(`[data-sb-history-block="3"]`); await sleep(260)
  const fwdDom = await p.dom(); const fwdEx = (await p.exportState()).state
  check('前进: gray future block restores op3 state; future count 0', fwdEx.stateId === s3.stateId && fwdDom.history.futureCount === 0, JSON.stringify({ s3: s3.stateId, got: fwdEx.stateId, fc: fwdDom.history.futureCount }))
  await p.click(`[data-sb-history-block="1"]`); await sleep(260)
  await p.tab('color'); await p.cell(c1); await p.opt('color:r'); await sleep(180)
  const truncDom = await p.dom(); const truncEx = (await p.exportState()).state
  check('新操作截断: future branch discarded (steps 2, future 0, new current)', truncDom.history.futureCount === 0 && truncDom.history.steps === 2 && truncEx.stateId !== s2.stateId && truncEx.stateId !== s3.stateId, JSON.stringify({ steps: truncDom.history.steps, fc: truncDom.history.futureCount, blocks: truncDom.history.blocks.map((b) => b.label) }))
  await p.quick('undo'); await sleep(200)
  let u = await p.dom(); let ue = (await p.exportState()).state
  check('撤销 Z: recorded 撤销 node; board back to op1 state', ue.stateId === s1.stateId && u.history.blocks.some((b) => /^撤销：/.test(b.label)), JSON.stringify({ stateId: ue.stateId, blocks: u.history.blocks.map((b) => b.label) }))
  await p.quick('undo'); await sleep(200)
  ue = (await p.exportState()).state
  check('撤销 Z 连续: second undo back to base (no candidate on c1)', ue.stateId === base.stateId, JSON.stringify({ base: base.stateId, got: ue.stateId }))
  u = await p.dom()
  check('撤销 Z: disabled when active path is back at 开始', u.undoDisabled === true, JSON.stringify({ undoDisabled: u.undoDisabled }))
  const rec = await p.exportRecord()
  const lastNode = rec.rec.history.nodes[rec.rec.history.nodes.length - 1]
  check('record: history.nodes end with 撤销：…; current points at last', /^撤销：/.test(lastNode) && rec.rec.history.current === rec.rec.history.nodes.length - 1, JSON.stringify(rec.rec.history))
})

loop('redo 重做：单次点击=时间轴末尾追加「重启」并回题目最初（无二次确认；时间轴/草稿保留、刷新保持；可回看/前进；撤销：重启 退回重启前）', async (p, { check }) => {
  await p.fresh()
  const base = (await p.exportState()).state
  const baseId = base.stateId
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const full = (await p.exportState()).state
  const [c1, c2] = S.emptyCells(full).slice(0, 2)
  const d = full.candidates[c1][0]
  await p.tab('digit'); await p.cell(c1); await p.opt('digit:' + d); await sleep(160)
  await p.tab('color'); await p.cell(c2); await p.opt('color:g'); await sleep(140)
  const biv = Object.keys(full.candidates).find((k) => (full.candidates[k] || []).length === 2)
  const [bd1, bd2] = full.candidates[biv].slice().sort((a, b) => a - b)
  await p.tab('link'); await p.cand(biv, bd1); await p.cand(biv, bd2); await sleep(180)
  await p.tab('candcolor'); await p.cand(biv, bd1); await sleep(160)
  await p.quick('bilocal'); await sleep(260)
  const dirtyDom = await p.dom()
  const dirtySteps = dirtyDom.history.steps
  const dirtyValues = Object.keys(dirtyDom.values).length
  check('test setup: board has fill + colour + link + candColor + 双值 + timeline', dirtyValues > 24 && Object.keys((await p.exportState()).state.colors || {}).length > 0 && dirtyDom.links.length === 1 && dirtyDom.bilocal === true && dirtySteps >= 4, JSON.stringify({ values: dirtyValues, links: dirtyDom.links.length, bilocal: dirtyDom.bilocal, steps: dirtySteps }))

  // ---- 重做 = ONE click: board immediately back to 题目最初; a 重启 node is appended at the
  // end of the timeline; earlier steps stay (no armed state, no 再点一次确认, label stays 重做).
  const beforeReset = await p.dom()
  check('重做前: 按钮文字是「重做」（没有确认态文案），盘面仍是已改状态', beforeReset.resetDisabled === false && !/再点一次/.test(beforeReset.note), JSON.stringify({ resetDisabled: beforeReset.resetDisabled }))
  await p.quick('reset'); await sleep(430)
  const resetDom = await p.dom(); const resetEx = (await p.exportState()).state
  const resetBlocks = resetDom.history.blocks
  const resetLast = resetBlocks[resetBlocks.length - 1] || {}
  check('重做 一次点击即生效: 盘面回题目最初（给定 only；填数/候选/着色/链/候选色/双值 全清；无「再点一次」）', Object.keys(resetEx.values).length === Object.keys(base.values).length && Object.keys(resetEx.candidates || {}).length === 0 && Object.keys(resetEx.colors || {}).length === 0 && (resetEx.links || []).length === 0 && Object.keys(resetEx.candColors || {}).length === 0 && Object.keys(resetEx.twoNets || {}).length === 0 && resetEx.stateId === baseId && resetDom.resetDisabled === true && !/再点一次/.test(resetDom.note), JSON.stringify({ v: Object.keys(resetEx.values).length, cands: Object.keys(resetEx.candidates || {}).length, links: (resetEx.links || []).length, cc: Object.keys(resetEx.candColors || {}).length, stateId: resetEx.stateId }))
  check('重做: 时间轴末尾追加「重启」节点（kind=restart, current），前面的步骤全部保留（steps = 之前 + 1）', resetDom.history.steps === dirtySteps + 1 && resetLast.label === '重启' && resetLast.kind === 'restart' && resetLast.current === true && resetBlocks.length >= 2 && resetBlocks.slice(0, -1).some((b) => b.kind === 'edit'), JSON.stringify({ steps: resetDom.history.steps, dirtySteps, blocks: resetBlocks.map((b) => b.label) }))
  check('重做: 双值 auto off；反馈说明已追加「重启」/可回看/撤销记录', resetDom.bilocal === false && resetDom.links.length === 0 && /已重做/.test(resetDom.note) && /重启/.test(resetDom.note) && /可回看|撤销/.test(resetDom.note), JSON.stringify({ bilocal: resetDom.bilocal, note: resetDom.note.slice(0, 70) }))
  check('重做: 草稿保留（时间轴 + 题目最初，不再清空）；progress 已清除；重置按钮禁用', resetDom.draftKeys.some((k) => k.startsWith('sudoku-board:edit:v1:')) && !resetDom.draftKeys.some((k) => k.startsWith('sudoku-board:edit-ui:v1:')) && Object.keys(resetDom.progress).length === 0, JSON.stringify({ draft: resetDom.draftKeys, progress: Object.keys(resetDom.progress) }))

  // ---- refresh: stays at 题目最初 AND keeps 开始 → … → 重启 as the timeline (重启 = current)
  await p.reload()
  const reloadDom = await p.dom(); const reloadEx = (await p.exportState()).state
  const reloadBlocks = reloadDom.history.blocks
  const reloadLast = reloadBlocks[reloadBlocks.length - 1] || {}
  check('重做 + refresh: 仍是题目最初；时间轴与「重启」节点保留（旧步骤仍在、当前=重启）', reloadEx.stateId === baseId && Object.keys(reloadEx.values).length === Object.keys(base.values).length && reloadDom.history.steps === dirtySteps + 1 && reloadLast.label === '重启' && reloadLast.kind === 'restart' && reloadLast.current === true && reloadDom.resetDisabled === true, JSON.stringify({ stateId: reloadEx.stateId, steps: reloadDom.history.steps, last: reloadLast }))

  // ---- 回看/前进: click the block just before 重启 → board returns to that step; 重启 stays as a
  // gray future block; clicking it goes forward again to 题目最初.
  const preRestart = reloadBlocks[reloadBlocks.length - 2]
  check('test setup: 重启前还有可回看的步骤块', Boolean(preRestart) && preRestart.label !== '重启', JSON.stringify(preRestart))
  await p.click(`[data-sb-history-block="${preRestart.first}"]`); await sleep(300)
  const backDom = await p.dom(); const backEx = (await p.exportState()).state
  const backRestart = backDom.history.blocks.find((b) => b.label === '重启') || {}
  check('回看：点「重启」之前的步骤 → 盘面回到那一步；「重启」保留为灰色未来块（future=1）', backDom.history.futureCount === 1 && backRestart.future === true && backRestart.label === '重启' && backEx.stateId !== baseId && backDom.resetDisabled === false, JSON.stringify({ futureCount: backDom.history.futureCount, restart: backRestart, stateId: backEx.stateId }))
  await p.click(`[data-sb-history-block="${backRestart.first}"]`); await sleep(300)
  const fwdDom = await p.dom(); const fwdEx = (await p.exportState()).state
  const fwdLast = fwdDom.history.blocks[fwdDom.history.blocks.length - 1] || {}
  check('前进：点灰色「重启」块 → 回到题目最初（future=0、当前=重启、重置禁用）', fwdEx.stateId === baseId && Object.keys(fwdEx.values).length === Object.keys(base.values).length && fwdDom.history.futureCount === 0 && fwdLast.label === '重启' && fwdLast.current === true && fwdDom.resetDisabled === true, JSON.stringify({ stateId: fwdEx.stateId, future: fwdDom.history.futureCount, last: fwdLast }))

  // ---- 撤销 Z after 重做: recorded `撤销：重启` node; board returns to the pre-restart dirty state.
  await p.quick('undo'); await sleep(260)
  const undoDom = await p.dom(); const undoEx = (await p.exportState()).state
  const undoBlocks = undoDom.history.blocks
  const undoLast = undoBlocks[undoBlocks.length - 1] || {}
  check('重做后撤销 Z: 记入「撤销：重启」，盘面退回重启前（填数/候选/着色/链/候选色 恢复、重置可用）', undoLast.kind === 'undo' && undoLast.label === '撤销：重启' && undoLast.current === true && Object.keys(undoEx.values).length === dirtyValues && (undoEx.links || []).length === 1 && Object.keys(undoEx.colors || {}).length > 0 && Object.keys(undoEx.candidates || {}).length > 0 && undoDom.resetDisabled === false, JSON.stringify({ last: undoLast.label, v: Object.keys(undoEx.values).length, links: (undoEx.links || []).length, colors: Object.keys(undoEx.colors || {}).length }))
  const undoRec = await p.exportRecord()
  const undoNodes = undoRec.rec.history.nodes
  check('重做记录：导出 history.nodes 保留「重启」并以「撤销：重启」结尾', undoNodes.includes('重启') && undoNodes[undoNodes.length - 1] === '撤销：重启' && undoRec.rec.history.current === undoNodes.length - 1, JSON.stringify({ nodes: undoNodes.slice(-4), current: undoRec.rec.history.current }))

  // ---- continuing after a restart: 重启 stays in the timeline, the new edits append after it.
  await p.fresh()
  const b2 = (await p.exportState()).state
  const [e1, e2] = S.emptyCells(b2).slice(0, 2)
  const d1 = S.legalDigits(b2, e1)[0]
  const d2 = S.legalDigits(b2, e2)[0]
  await p.tab('digit'); await p.cell(e1); await p.opt('digit:' + d1); await sleep(160)
  await p.quick('reset'); await sleep(430)
  await p.tab('digit'); await p.cell(e2); await p.opt('digit:' + d2); await sleep(180)
  const contDom = await p.dom(); const contEx = (await p.exportState()).state
  const contBlocks = contDom.history.blocks
  const contLabels = contBlocks.map((b) => b.label)
  check('重启后继续做题：新操作接在「重启」之后（时间轴 … → 重启 → 新填数；旧步骤保留、新盘面生效）', contDom.history.steps === 3 && contLabels.includes('重启') && contLabels[contLabels.length - 1] === '填 ' + e2 + '=' + d2 && contBlocks[contBlocks.length - 1].current === true && Number(contEx.values[e2]) === d2 && contEx.values[e1] === undefined, JSON.stringify({ steps: contDom.history.steps, labels: contLabels, vals: Object.keys(contEx.values).length, e1, e2, d1, d2, v2: contEx.values[e2], v1: contEx.values[e1], cur: contBlocks[contBlocks.length - 1] && contBlocks[contBlocks.length - 1].current, blocks: contBlocks }))
  const contRec = await p.exportRecord()
  check('重启后继续做题：导出 history.nodes = 开始 / 填 e1 / 重启 / 填 e2', JSON.stringify(contRec.rec.history.nodes) === JSON.stringify(['开始', '填 ' + e1 + '=' + d1, '重启', '填 ' + e2 + '=' + d2]), JSON.stringify(contRec.rec.history.nodes))
})

loop('export 导出记录/导出状态：内容与盘面/候选/标注/时间轴闭环一致', async (p, { check }) => {
  await p.fresh()
  const base = (await p.exportState()).state
  const [c1, c2] = S.emptyCells(base).slice(0, 2)
  const d = S.legalDigits(base, c1)[0]
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const full = (await p.exportState()).state
  const biv = Object.keys(full.candidates).find((k) => (full.candidates[k] || []).length === 2)
  const [bd1, bd2] = full.candidates[biv].slice().sort((a, b) => a - b)
  await p.tab('digit'); await p.cell(c1); await p.opt('digit:' + d); await sleep(160)
  await p.tab('color'); await p.cell(c2); await p.opt('color:g'); await sleep(140)
  await p.tab('link'); await p.cand(biv, bd1); await p.cand(biv, bd2); await sleep(180)
  await p.tab('candcolor'); await p.cand(biv, bd1); await sleep(160)
  await p.quick('bilocal'); await sleep(260)
  const dom = await p.dom()
  const stateExp = await p.exportState()
  const recExp = await p.exportRecord()
  const st = stateExp.state; const rec = recExp.rec
  check('导出状态: markdown has 题目/进度/当前盘面/候选/标注/状态 JSON sections', /## 题目状态/.test(stateExp.text) && /\| 进度 \|/.test(stateExp.text) && /\*\*当前盘面\*\*/.test(stateExp.text) && /\*\*候选\*\*/.test(stateExp.text) && /\*\*标注\*\*/.test(stateExp.text) && /\*\*状态 JSON\*\*/.test(stateExp.text), stateExp.text.slice(0, 120))
  check('导出状态: state JSON matches DOM (values/candidates/links/colors)', S.sameMap(st.values, dom.values) && JSON.stringify(S.candidateKeys(st)) === JSON.stringify(dom.candidates.slice().sort()) && S.linksOf(st).length === dom.links.length && Object.keys(st.colors || {}).length === 1, JSON.stringify({ v: Object.keys(st.values).length, c: S.candidateKeys(st).length, links: S.linksOf(st).length }))
  check('导出状态: annotations summary present; no history/timeline in state export', /标注/.test(stateExp.text) && !('history' in st) && !('timeline' in st), JSON.stringify(Object.keys(st)))
  check('导出记录: sudoku-board-export fence has snapshot + history + timeline + view', /sudoku-board-export/.test(recExp.text) && Array.isArray(rec.timeline?.entries) && !!rec.history && !!rec.view && rec.stateId === st.stateId, JSON.stringify({ format: rec.format, keys: Object.keys(rec).slice(0, 14) }))
  check('导出记录: snapshot matches 导出状态 (values/candidates/links/colors/stateId)', S.sameMap(rec.values, st.values) && JSON.stringify(S.candidateKeys(rec)) === JSON.stringify(S.candidateKeys(st)) && S.linksOf(rec).length === S.linksOf(st).length && rec.stateId === st.stateId, JSON.stringify({ stateId: rec.stateId, st: st.stateId }))
  check('导出记录: timeline entries match DOM history blocks/labels', rec.timeline.entries.length === dom.history.count && rec.timeline.current === dom.history.current && rec.timeline.entries.some((e) => /填 /.test(e.label)) && rec.timeline.entries.some((e) => /链/.test(e.label)), JSON.stringify({ total: rec.timeline.entries.length, domCount: dom.history.count, labels: rec.timeline.entries.map((e) => e.label) }))
  check('导出记录: copy-ready message wraps the sudoku-board-export JSON fence', /请分析校验以下网页版导出的数独盘面/.test(recExp.text) && /sudoku-board-export/.test(recExp.text) && rec.format === 'sudoku-board/web-export@1', JSON.stringify({ head: recExp.text.slice(0, 60), format: rec.format }))
})

loop('import 导入题目：粘贴 9 行网格 → 自定义题 → 编辑/刷新/重做', async (p, { check }) => {
  await p.fresh()
  const grid = '530070000\n600195000\n098000060\n800060003\n400803001\n700020006\n060000280\n000419005\n000080079'
  await p.importPuzzle(grid)
  const st = await p.dom()
  const ex = (await p.exportState()).state
  check('导入: 自定义题目 loaded with 30 givens', st.givens.length === 30 && Object.keys(ex.values).length === 30 && st.givens.every((k) => st.values[k] !== undefined), JSON.stringify({ givens: st.givens.length, values: Object.keys(ex.values).length }))
  check('导入: puzzle id is DIY', ex.puzzle === 'DIY' || ex.id === 'DIY' || /DIY/.test(JSON.stringify(ex.puzzleInfo || {})), JSON.stringify({ puzzle: ex.puzzle, info: ex.puzzleInfo }))
  const cell = S.emptyCells(ex).find((k) => S.legalDigits(ex, k).length === 1) || S.emptyCells(ex)[0]
  const d = S.legalDigits(ex, cell)[0]
  await p.tab('digit'); await p.cell(cell); await p.opt('digit:' + d); await sleep(160)
  const filledEx = (await p.exportState()).state
  check('导入题编辑: fill applied, stateId changes', Number(filledEx.values[cell]) === d && filledEx.stateId !== ex.stateId, JSON.stringify({ cell, d }))
  await p.reload()
  const reloadEx = (await p.exportState()).state; const reloadDom = await p.dom()
  check('导入题 refresh: custom puzzle + fill persist', Number(reloadEx.values[cell]) === d && reloadEx.stateId === filledEx.stateId && reloadDom.givens.length === 30, JSON.stringify({ v: reloadEx.values[cell], givens: reloadDom.givens.length }))
  await p.resetPuzzle()
  const resetEx = (await p.exportState()).state
  const importResetDom = await p.dom()
  const importResetBlocks = importResetDom.history.blocks
  const importResetLast = importResetBlocks[importResetBlocks.length - 1] || {}
  check('导入题 重做: back to the 30 imported givens + 「重启」node appended', Object.keys(resetEx.values).length === 30 && resetEx.stateId === ex.stateId && importResetLast.label === '重启' && importResetLast.kind === 'restart' && importResetLast.current === true, JSON.stringify({ values: Object.keys(resetEx.values).length, base: ex.stateId, got: resetEx.stateId, last: importResetLast }))
})


loop('logicsel 逻辑工具选区→命中→删数矩阵（续二十七）：Nx57 用户盘 0600be06（3 组双色网、选区 r4c8）不再靠注释凑 inert；选强链环 8 格必须 hit 强链环（不能 inert X环）；X链/XY链/W-Wing 选区命中并删候选；带鳍鱼漏鳍格仍命中删两数', async (p, { check }) => {
  const bug2 = JSON.parse(`{"format":"sudoku-board/web-state@1","exportedAt":"2026-12-29T02:56:40.407Z","source":{"app":"sudoku-board-web","url":"https://penglingwei.github.io/sudoku-board-dsh/"},"puzzleInfo":{"id":"Nx57","title":"经典 9×9 · 硬核练习 ⑫","level":"硬核","givensCount":24,"source":"builtin"},"schema":"sudoku-board/snapshot@1","puzzle":"Nx57","stateId":"0600be06","tag":"@Nx57#0600be06","ref":"@Nx57#0600be06:analyze","purpose":"analyze","summary":"进行中 · 37/81 格 · 候选 44 格 · 边界 0 条","originalTag":"@Nx57#baac7b77","edited":true,"newCells":[],"values":{"r1c1":9,"r1c2":1,"r1c4":8,"r1c5":3,"r1c7":2,"r1c8":6,"r2c2":4,"r2c3":2,"r2c5":7,"r2c6":6,"r2c9":3,"r3c3":6,"r4c1":2,"r4c3":8,"r4c4":6,"r4c5":1,"r4c7":3,"r4c8":5,"r5c1":4,"r5c7":8,"r5c8":1,"r5c9":6,"r6c2":6,"r6c3":1,"r6c8":2,"r6c9":9,"r7c2":2,"r7c4":5,"r7c8":3,"r8c2":8,"r8c4":3,"r8c8":7,"r8c9":2,"r9c1":1,"r9c4":2,"r9c7":6,"r9c8":4},"valuesText":"910830260042076003006000000208610350400000816061000029020500030080300072100200640","candidates":{"r1c3":[5,7],"r1c6":[4,5],"r1c9":[4,5,7],"r2c1":[5,8],"r2c4":[1,9],"r2c7":[1,5],"r2c8":[8,9],"r3c1":[3,5,7,8],"r3c2":[3,5],"r3c4":[1,4,9],"r3c5":[2,5,9],"r3c6":[2,5,9],"r3c7":[4,7],"r3c8":[8,9],"r3c9":[1,5,7],"r4c2":[7,9],"r4c6":[4,9],"r4c9":[4,7],"r5c2":[7,9],"r5c3":[3,5],"r5c4":[7,9],"r5c5":[2,5],"r5c6":[2,3,5],"r6c1":[3,5],"r6c4":[4,7],"r6c5":[5,8],"r6c6":[3,5,8],"r6c7":[4,7],"r7c1":[6,7],"r7c3":[4,7,9],"r7c5":[4,6],"r7c6":[1,7,8,9],"r7c7":[1,9],"r7c9":[1,8],"r8c1":[5,6],"r8c3":[4,5,9],"r8c5":[4,6],"r8c6":[1,9],"r8c7":[1,5,9],"r9c2":[3,5],"r9c3":[3,5,7,9],"r9c5":[8,9],"r9c6":[7,8,9],"r9c9":[5,8]},"colors":{},"colorGroups":{},"fills":"........./........./........./........./........./........./........./........./.........","borders":[],"frames":[],"clues":null,"borderColor":"#b23a30","title":"经典 9×9 · 硬核练习 ⑫","subtitle":"经典 9×9 · 3×3 宫 · 24 给定 · 唯一解","savedAt":"2026-12-29T02:56:40.405Z","variant":"classic","givens":{"r1c1":9,"r1c4":8,"r1c5":3,"r1c7":2,"r2c2":4,"r2c5":7,"r2c9":3,"r3c3":6,"r4c1":2,"r4c4":6,"r4c5":1,"r4c7":3,"r5c1":4,"r5c7":8,"r6c8":2,"r6c9":9,"r7c4":5,"r8c2":8,"r8c4":3,"r8c8":7,"r9c1":1,"r9c4":2,"r9c7":6,"r9c8":4},"candColors":{"r1c3":{"7":"white"},"r1c6":{"4":"white"},"r1c9":{"4":"white","7":"white"},"r2c1":{"5":"white","8":"white"},"r2c4":{"1":"white","9":"white"},"r2c7":{"1":"white","5":"white"},"r2c8":{"8":"white","9":"white"},"r3c1":{"3":"white","7":"white","8":"white"},"r3c2":{"3":"white","5":"white"},"r3c4":{"1":"white","4":"white"},"r3c5":{"2":"white","9":"white"},"r3c6":{"2":"white"},"r3c7":{"4":"white","7":"white"},"r3c8":{"8":"white","9":"white"},"r3c9":{"1":"white"},"r4c2":{"7":"white","9":"white"},"r4c6":{"4":"white","9":"white"},"r4c9":{"4":"white","7":"white"},"r5c2":{"7":"white","9":"white"},"r5c3":{"3":"white","5":"white"},"r5c4":{"7":"white","9":"white"},"r5c5":{"2":"white"},"r5c6":{"2":"white","3":"white"},"r6c1":{"3":"white","5":"white"},"r6c4":{"4":"white","7":"white"},"r6c5":{"8":"white"},"r6c6":{"3":"white","8":"white"},"r6c7":{"4":"white","7":"white"},"r7c1":{"6":"white","7":"white"},"r7c3":{"4":"white"},"r7c5":{"4":"white","6":"white"},"r7c6":{"1":"white","7":"white","8":"white"},"r7c7":{"9":"white"},"r7c9":{"1":"white","8":"white"},"r8c1":{"6":"white"},"r8c3":{"4":"white"},"r8c5":{"4":"white","6":"white"},"r8c6":{"1":"white"},"r8c7":{"1":"white","5":"white","9":"white"},"r9c2":{"3":"white","5":"white"},"r9c3":{"3":"white","7":"white"},"r9c5":{"8":"white","9":"white"},"r9c6":{"7":"white"},"r9c9":{"5":"white","8":"white"}},"twoNets":{"navy-yellow":"r2c7:5","pine-pink":"r6c1:5","plum-green":"r5c5:5"},"multi":true,"selection":["r4c8"],"view":{"mode":"tools","selectedCells":["r4c8"],"multiMode":true,"highlightDigit":5,"edited":true}}`)
  const BUG2_NETS = ['r2c1:5', 'r2c1:8', 'r2c4:1', 'r2c4:9', 'r2c7:1', 'r2c7:5', 'r2c8:8', 'r2c8:9', 'r3c1:3', 'r3c1:8', 'r3c2:3', 'r3c2:5', 'r3c4:1', 'r3c5:2', 'r3c6:2', 'r3c8:8', 'r3c8:9', 'r3c9:1', 'r5c3:3', 'r5c3:5', 'r5c5:2', 'r5c5:5', 'r5c6:2', 'r5c6:3', 'r6c1:3', 'r6c1:5', 'r6c6:3', 'r7c6:8', 'r7c9:1', 'r7c9:8', 'r8c7:5', 'r9c2:3', 'r9c2:5', 'r9c3:3', 'r9c9:5', 'r9c9:8']
  const bug1 = JSON.parse(readFileSync(new URL('../test/fixtures/r26-nx57-finned.json', import.meta.url), 'utf8'))
  const ring = JSON.parse(readFileSync(new URL('../test/fixtures/r22-nx55-ring.json', import.meta.url), 'utf8'))
  const rd = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const qa = (s) => [...document.querySelectorAll(s)]
    const res = q('figure [data-sb-tool-result]')
    return {
      result: res ? { status: res.getAttribute('data-sb-tool-status'), label: res.getAttribute('data-sb-tool-label'), matched: res.getAttribute('data-sb-tool-matched'), elim: res.getAttribute('data-sb-tool-elim') || '', place: res.getAttribute('data-sb-tool-place') || '', text: res.textContent } : null,
      sel: qa('figure [data-sb-selection-cell]').map((e) => e.getAttribute('data-sb-selection-cell')),
      toolCands: qa('figure [data-sb-tool-cand]').map((e) => e.getAttribute('data-sb-tool-cand')),
      cands: qa('figure [data-sb-candidate]').map((e) => e.getAttribute('data-sb-candidate')),
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      fb: (q('figure [data-sb-tag-feedback]') || {}).textContent || '',
      statusText: (q('.status') || {}).textContent || '',
      activePill: q('[data-web-puzzle-picker]') ? q('[data-web-puzzle-picker]').textContent : '',
      mini: (() => { const m = q('[data-sb-logic-hit-mini]'); return m ? { text: m.textContent.trim(), status: m.getAttribute('data-sb-logic-hit-status'), exec: m.getAttribute('data-sb-tool-execute'), tag: m.tagName, role: m.getAttribute('role'), title: m.getAttribute('title') || '', aria: m.getAttribute('aria-label') || '' } : null })(),
      pat: qa('figure [data-sb-logic-pattern-cell]').length,
      chainLines: qa('figure [data-sb-link-shape]').length,
      lelims: qa('figure [data-sb-logic-elim]').map((e) => e.getAttribute('data-sb-logic-elim') + ':' + e.getAttribute('data-sb-logic-elim-state')).sort(),
      hasCancel: !!q('[data-sb-tool-cancel]'),
      sy: Math.round(scrollY),
    }
  })()`)
  // 续三十七/续四十五：数链（以及续四十五起数环/翼）命中先预览（画链/环/模式格+标删数），点「执行」才真正删数；
  // 矩阵测试里按旧语义自动点执行（预览/取消另由 r37 loop 覆盖；数环/翼预览专项见 r45 loop）。
  const clickFam = async (id) => {
    await p.click(`figure [data-sb-option="family:${id}"]`); await sleep(720)
    if (['chains', 'rings', 'wings'].includes(id) && await p.eval(`!!document.querySelector('[data-sb-tool-execute]')`)) { await p.click('[data-sb-tool-execute]'); await sleep(760) }
  }
  const clearSel = async () => {
    const en = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-option="tool:clear"]'); return !!(e && !e.disabled) })()`)
    if (en) { await p.opt('tool:clear'); await sleep(220) }
  }
  const selectCells = async (cells) => {
    await clearSel()
    for (const c of cells) {
      const hasVal = await p.eval(`!!document.querySelector('figure [data-sb-value="${c}"]')`)
      if (hasVal) await p.cell(c); else await p.cellSafe(c)
    }
    await sleep(280)
  }
  const candHas = (d, k) => d.cands.includes(k)
  const keysOf = (elim) => String(elim || '').split(/[、,，\s]+/).filter(Boolean).sort()

  // ---------- 1) 导入用户盘 0600be06：Nx57 + 3 组双色网 + 44 候选 ----------
  await p.fresh()
  await p.importPuzzle(JSON.stringify(bug2))
  await p.tab('tools'); await sleep(320)
  let ex = (await p.exportState()).state; let d = await rd()
  const G0 = d.cands.length
  check('导入 Nx57 用户盘 0600be06：落回 Nx57、44 候选、时间轴「开始 → 导入记录（导出状态 · 当前盘面）」、双色网 3 组保留', ex.puzzle === 'Nx57' && ex.stateId === '0600be06' && Object.keys(ex.candidates || {}).length === 44 && JSON.stringify(ex.twoNets) === JSON.stringify(bug2.twoNets) && d.blocks.length === 2 && /导入记录/.test(d.blocks[1] || ''), JSON.stringify({ puzzle: ex.puzzle, stateId: ex.stateId, cands: d.cands.length, nets: Object.keys(ex.twoNets || {}), blocks: d.blocks }))
  const baseCands = d.cands.slice().sort()
  check('导入后默认落「逻辑」页签且多选开启（可点格多选）', d.sel.length === 0 && (await p.eval(`document.querySelector('[data-sb-multi-toggle]')?.getAttribute('aria-pressed')`)) === 'true', JSON.stringify({ sel: d.sel }))

  // ---------- 2) 只选已填格 r4c8（+ 3 组双色网）：数对/鱼/剩余/唯一解不再 inert，数链/翼仍命中 active ----------
  await p.cell('r4c8'); await sleep(300)
  d = await rd()
  check('点已填格 r4c8：选区 = r4c8（+ 双色网注释；旧版会把注释凑成 inert）', JSON.stringify(d.sel) === JSON.stringify(['r4c8']), JSON.stringify(d.sel))
  await clickFam('subsets'); d = await rd()
  check('选区 r4c8 + 3 组双色网 → 数对 miss（不再显示「识别了但无可排除」的 inert 数对）；候选不变', d.result && d.result.status === 'miss' && !/成立但无可排除/.test(d.result.text) && /未命中/.test(d.result.text) && d.cands.length === G0, JSON.stringify({ st: d.result && d.result.status, text: d.result && d.result.text.slice(0, 42) }))
  await clickFam('fish'); d = await rd()
  check('选区 r4c8 + 3 组双色网 → 鱼 miss（不再 inert 带鳍三剑鱼）；候选仍 44', d.result && d.result.status === 'miss' && d.cands.length === G0, JSON.stringify({ st: d.result && d.result.status, text: d.result && d.result.text.slice(0, 42) }))
  await clickFam('remainders'); d = await rd()
  check('选区 r4c8 + 3 组双色网 → 剩余 miss；候选仍 44', d.result && d.result.status === 'miss' && d.cands.length === G0, JSON.stringify({ st: d.result && d.result.status }))
  await clickFam('unique'); d = await rd()
  check('选区 r4c8 + 3 组双色网 → 唯一解 miss；候选仍 44', d.result && d.result.status === 'miss' && d.cands.length === G0, JSON.stringify({ st: d.result && d.result.status }))
  await clickFam('chains'); d = await rd()
  check('续四十：环盘选区 r4c8 + 3 组双色网 → 点「数链」不再报环（miss/非强链环；数链只认开口链）', d.result && d.result.status === 'miss' && !/强链环/.test(d.result.matched || '') && d.cands.length === G0, JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, text: d.result && d.result.text.slice(0, 80) }))
  // 续四十五（15:37 用户「『数环』和『翼』也实现成类似『数链』和『ALS』一样的模式，先显示笔记和执行按钮」）：
  // 数环不再命中即删：先画环/链笔记 + 待删红框，极简标签变「命中：强链环 执行 ▶」，点它（或结果卡「执行」）才删数。
  const blocksBeforeRing = d.blocks.slice()
  await p.click('figure [data-sb-option="family:rings"]'); await sleep(950)
  d = await rd()
  check('续四十五 数环预览：选区 r4c8 + 3 组双色网 → 数环预览「命中：强链环 执行 ▶」真按钮；盘面已画环/链（链线>0）+ 8 个模式格 + 2 个待删红框；候选未删（105）、时间轴无逻辑节点；结果卡待执行+取消', d.result && d.result.status === 'preview' && /强链环/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === ['r1c3:5', 'r8c1:5'].join(',') && d.cands.length === G0 && candHas(d, 'r1c3:5') && candHas(d, 'r8c1:5') && d.chainLines > 0 && d.pat === 8 && d.lelims.join(',') === 'r1c3:5:present,r8c1:5:present' && d.mini && d.mini.tag === 'BUTTON' && d.mini.status === 'preview' && d.mini.exec === 'mini' && d.mini.role === 'button' && d.mini.text === '命中：强链环 执行 ▶' && d.hasCancel && JSON.stringify(d.blocks) === JSON.stringify(blocksBeforeRing) && /已画在盘面|画出环\/链/.test(d.result.text), JSON.stringify({ st: d.result && d.result.status, m: d.result && d.result.matched, elim: d.result && d.result.elim, lines: d.chainLines, pat: d.pat, lelims: d.lelims, mini: d.mini, blocks: d.blocks }))
  await p.click('figure [data-sb-logic-hit-mini]'); await sleep(880)
  d = await rd()
  check('续四十五 点极简「命中：强链环 执行 ▶」执行：删 r1c3:5、r8c1:5；候选 -2；时间轴记「逻辑工具：数环（强链环） → 删 …」；极简标签变绿色「已执行：强链环 ✓」（role=status、非按钮）；环/模式/红框标注清除', d.result && d.result.status === 'hit' && /强链环/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === ['r1c3:5', 'r8c1:5'].join(',') && !candHas(d, 'r1c3:5') && !candHas(d, 'r8c1:5') && d.cands.length === G0 - 2 && d.blocks.some((b) => /^逻辑工具：数环（强链环） → 删 r1c3:5、r8c1:5/.test(b)) && d.mini && d.mini.text === '已执行：强链环 ✓' && d.mini.status === 'executed' && d.mini.role === 'status' && !d.mini.exec && d.chainLines === 0 && d.pat === 0 && d.lelims.length === 0 && /命中/.test(d.fb), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length, mini: d.mini, lines: d.chainLines, pat: d.pat, last: d.blocks[d.blocks.length - 1] }))
  await p.quick('undo'); await sleep(520); d = await rd()
  check('撤销 数环（强链环）：候选回到 44（r1c3:5、r8c1:5 回来）；时间轴记「撤销：逻辑工具：数环（强链环） → 删 …」', d.cands.length === G0 && candHas(d, 'r1c3:5') && candHas(d, 'r8c1:5') && d.blocks.some((b) => /^撤销：逻辑工具：数环（强链环） → 删 /.test(b)), JSON.stringify({ cands: d.cands.length, last: d.blocks[d.blocks.length - 1] }))

  // ---------- 3) 选强链环 8 格 + 双色网：必须 hit 强链环（旧版被注释里高覆盖的 inert X环 挤掉 → 0 删数） ----------
  await selectCells(['r3c1', 'r3c2', 'r5c3', 'r5c6', 'r6c1', 'r6c6', 'r9c2', 'r9c3'])
  d = await rd()
  check('多选强链环 8 格：选区 8 格', JSON.stringify(d.sel.slice().sort()) === JSON.stringify(['r3c1', 'r3c2', 'r5c3', 'r5c6', 'r6c1', 'r6c6', 'r9c2', 'r9c3']), JSON.stringify(d.sel))
  await clickFam('rings'); d = await rd()
  check('选强链环 8 格 + 3 组双色网 → 数环 hit「强链环」删 r1c3:5、r8c1:5（旧版：inert X环「成立但无可排除」0 删数）；候选 -2；时间轴记「逻辑工具：数环（强链环） → 删 …」', d.result && d.result.status === 'hit' && /强链环/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === ['r1c3:5', 'r8c1:5'].join(',') && !candHas(d, 'r1c3:5') && !candHas(d, 'r8c1:5') && d.cands.length === G0 - 2 && d.blocks.some((b) => /^逻辑工具：数环（强链环） → 删 r1c3:5、r8c1:5/.test(b)), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length }))
  await p.quick('undo'); await sleep(520); d = await rd()
  check('撤销强链环：候选回 44', d.cands.length === G0 && candHas(d, 'r1c3:5') && candHas(d, 'r8c1:5'), JSON.stringify({ cands: d.cands.length }))

  // ---------- 4) X链 8 格 → 数链 hit X链 删 3；XY链 9 格 → 数链 hit XY链 删 3；W-Wing 6 格 → 翼 hit 删 2 ----------
  await selectCells(['r2c1', 'r2c7', 'r3c2', 'r8c7', 'r9c2', 'r9c9', 'r5c3', 'r6c1'])
  await clickFam('chains'); d = await rd()
  check('选 X链 8 格 + 双色网 → 数链 hit「X链」删 r1c3:5、r3c1:5、r9c3:5；候选 -3；时间轴「逻辑工具：数链（X链） → 删 …」', d.result && d.result.status === 'hit' && /X链/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === ['r1c3:5', 'r3c1:5', 'r9c3:5'].join(',') && d.cands.length === G0 - 3 && !candHas(d, 'r1c3:5') && !candHas(d, 'r3c1:5') && !candHas(d, 'r9c3:5') && d.blocks.some((b) => /^逻辑工具：数链（X链） → 删 /.test(b)), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length }))
  await p.quick('undo'); await sleep(520)

  await selectCells(['r1c3', 'r3c2', 'r9c2', 'r8c1', 'r7c1', 'r8c5', 'r7c5', 'r5c3', 'r6c1'])
  await clickFam('chains'); d = await rd()
  check('选 XY链 9 格 + 双色网 → 数链 hit「XY链」删 r3c1:7、r7c3:7、r9c3:7；候选 -3；时间轴「逻辑工具：数链（XY链） → 删 …」', d.result && d.result.status === 'hit' && /XY链/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === ['r3c1:7', 'r7c3:7', 'r9c3:7'].join(',') && d.cands.length === G0 - 3 && d.blocks.some((b) => /^逻辑工具：数链（XY链） → 删 /.test(b)), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length }))
  await p.quick('undo'); await sleep(520)

  await selectCells(['r3c2', 'r5c3', 'r9c2', 'r9c3', 'r3c1', 'r6c1'])
  const blocksBeforeWing = (await rd()).blocks.slice()
  await p.click('figure [data-sb-option="family:wings"]'); await sleep(950)
  d = await rd()
  check('续四十五 翼预览：选 W-Wing 6 格 + 双色网 → 翼预览「命中：W翼 执行 ▶」真按钮；盘面框出 6 个模式格 + 2 个待删红框（无链线）；候选未删（105）、时间轴无逻辑节点；结果卡待执行+取消（模式格已框出）', d.result && d.result.status === 'preview' && /W-Wing/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === ['r1c3:5', 'r8c1:5'].join(',') && d.cands.length === G0 && candHas(d, 'r1c3:5') && candHas(d, 'r8c1:5') && d.pat === 6 && d.lelims.join(',') === 'r1c3:5:present,r8c1:5:present' && d.mini && d.mini.tag === 'BUTTON' && d.mini.status === 'preview' && d.mini.exec === 'mini' && d.mini.role === 'button' && d.mini.text === '命中：W翼 执行 ▶' && d.hasCancel && JSON.stringify(d.blocks) === JSON.stringify(blocksBeforeWing) && /模式格/.test(d.result.text), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, pat: d.pat, lelims: d.lelims, mini: d.mini, blocks: d.blocks }))
  await p.click('figure [data-sb-logic-hit-mini]'); await sleep(880)
  d = await rd()
  check('续四十五 点极简「命中：W翼 执行 ▶」执行：删 r1c3:5、r8c1:5；候选 -2；时间轴记「逻辑工具：翼（W翼） → 删 …」；极简标签变绿色「已执行：W翼 ✓」（role=status、非按钮）；翼模式/红框标注清除', d.result && d.result.status === 'hit' && /W-Wing/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === ['r1c3:5', 'r8c1:5'].join(',') && !candHas(d, 'r1c3:5') && !candHas(d, 'r8c1:5') && d.cands.length === G0 - 2 && d.blocks.some((b) => /^逻辑工具：翼（W翼） → 删 r1c3:5、r8c1:5/.test(b)) && d.mini && d.mini.text === '已执行：W翼 ✓' && d.mini.status === 'executed' && d.mini.role === 'status' && !d.mini.exec && d.pat === 0 && d.chainLines === 0 && d.lelims.length === 0, JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length, mini: d.mini, pat: d.pat }))
  await p.quick('undo'); await sleep(520); d = await rd()
  check('撤销 W-Wing：候选回 44', d.cands.length === G0 && candHas(d, 'r1c3:5') && candHas(d, 'r8c1:5'), JSON.stringify({ cands: d.cands.length }))

  // ---------- 4b) 续二十七 异数链（AIC）：点候选 r3c2:5 + r3c6:2 → 数链 hit 异数链 删 r3c6:5（旧版：inert X环 0 删数） ----------
  await clearSel()
  await p.cand('r3c2', 5); await sleep(120); await p.cand('r3c6', 2); await sleep(260)
  d = await rd()
  check('异数链选区：点候选 r3c2:5 + r3c6:2（两端不同数字）→ 2 个候选选中', JSON.stringify(d.toolCands.slice().sort()) === JSON.stringify(['r3c2:5', 'r3c6:2']), JSON.stringify({ toolCands: d.toolCands, sel: d.sel }))
  const blocksBeforeAic = d.blocks.slice()
  // 续四十五（12-30 15:07 用户「『执行』按钮没有放到『清空所选』旁边的『命中：异数链』这个地方吗？我看还没实现」）：
  // 显式覆盖「异数链」预览 + 极简命中标签就是真正的执行 <button>（带独立「执行 ▶」徽标），点它直接删数。
  await p.click('figure [data-sb-option="family:chains"]'); await sleep(920)
  d = await rd()
  check('续四十五 异数链预览：选 r3c2:5 + r3c6:2 + 3 组双色网 → 数链预览「命中：异数链」；极简标签是真正的执行 <button>（tag=BUTTON、role=button、data-sb-tool-execute=mini、文案「命中：异数链 执行 ▶」、title/aria 写明直接执行删数）；结果卡待执行、候选未删、时间轴无逻辑节点', d.result && d.result.status === 'preview' && /异数链/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === 'r3c6:5' && d.cands.length === G0 && candHas(d, 'r3c6:5') && JSON.stringify(d.blocks) === JSON.stringify(blocksBeforeAic) && d.mini && d.mini.status === 'preview' && d.mini.tag === 'BUTTON' && d.mini.role === 'button' && d.mini.exec === 'mini' && d.mini.text === '命中：异数链 执行 ▶' && /直接执行|点一下执行/.test(d.mini.title) && /执行：异数链/.test(d.mini.aria), JSON.stringify({ st: d.result && d.result.status, m: d.result && d.result.matched, elim: d.result && d.result.elim, mini: d.mini, blocksBefore: blocksBeforeAic, blocksAfter: d.blocks }))
  const syBeforeAicExec = d.sy
  await p.click('figure [data-sb-logic-hit-mini]'); await sleep(860)
  d = await rd()
  check('续四十五 点极简「命中：异数链 执行 ▶」直接删数：r3c6:5 被删（候选 -1）；结果卡已执行（hit）；时间轴记「逻辑工具：数链（异数链） → 删 r3c6:5」；工具标注清除；极简标签变成绿色「已执行：异数链 ✓」状态（SPAN、role=status、非按钮），且不滚动跳转', d.result && d.result.status === 'hit' && /异数链/.test(d.result.matched || '') && !candHas(d, 'r3c6:5') && d.cands.length === G0 - 1 && d.blocks.some((b) => /^逻辑工具：数链（异数链） → 删 r3c6:5/.test(b)) && d.mini && d.mini.text === '已执行：异数链 ✓' && d.mini.status === 'executed' && d.mini.tag === 'SPAN' && d.mini.role === 'status' && !d.mini.exec && d.sy === syBeforeAicExec, JSON.stringify({ st: d.result && d.result.status, m: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length, mini: d.mini, sy: [d.sy, syBeforeAicExec] }))
  await p.quick('undo'); await sleep(520); d = await rd()
  check('撤销异数链：候选回 44 格（r3c6:5 回来），时间轴记「撤销：逻辑工具：数链（异数链） → 删 r3c6:5」', d.cands.length === G0 && candHas(d, 'r3c6:5') && d.blocks.some((b) => /^撤销：逻辑工具：数链（异数链） → 删 r3c6:5/.test(b)), JSON.stringify({ cands: d.cands.length, last: d.blocks[d.blocks.length - 1] }))

  // ---------- 4b-2) 11:41 用户：不整盘扫 AIC——选两格 r3c2 + r3c6（不点候选，带 3 组双色网）→ 按双色/链条件推出端点 r3c2:5 / r3c6:2 → 异数链删 r3c6:5 ----------
  await selectCells(['r3c2', 'r3c6'])
  d = await rd()
  check('选两格 r3c2 + r3c6（不点候选，带 3 组双色网）：选区 2 格、无候选选中', JSON.stringify(d.sel.slice().sort()) === JSON.stringify(['r3c2', 'r3c6']) && d.toolCands.length === 0, JSON.stringify({ sel: d.sel, toolCands: d.toolCands }))
  await clickFam('chains'); d = await rd()
  check('选两格 r3c2 + r3c6 + 双色网 → 数链按所选节点/双色条件命中「异数链」删 r3c6:5（不整盘扫）；候选 -1；时间轴记异数链', d.result && d.result.status === 'hit' && /异数链/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === 'r3c6:5' && !candHas(d, 'r3c6:5') && d.cands.length === G0 - 1 && d.blocks.some((b) => /^逻辑工具：数链（异数链） → 删 r3c6:5/.test(b)), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length, blocks: d.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(520); d = await rd()
  check('撤销两格异数链：候选回 44 格（r3c6:5 回来）', d.cands.length === G0 && candHas(d, 'r3c6:5'), JSON.stringify({ cands: d.cands.length, base: G0 }))

  // ---------- 4c) 成立但无可排除的识别也进历史记录（续二十七）：环盘选 r4c4:3 + r4c4:9 → inert X环+强链环；时间轴记识别、候选不变、可撤销 ----------
  const ringState = { format: 'sudoku-board/web-state@1', variant: 'classic', puzzle: 'DIY', givens: {}, values: ring.values, candidates: ring.candidates, twoNets: ring.twoNets, candColors: {}, fills: '........./........./........./........./........./........./........./........./.........' }
  await p.fresh()
  await p.importPuzzle(JSON.stringify(ringState))
  await p.tab('tools'); await sleep(320)
  const ringCands0 = (await rd()).cands.length
  await p.cand('r4c4', 3); await sleep(120); await p.cand('r4c4', 9); await sleep(260)
  await clickFam('chains'); d = await rd()
  check('续四十：环盘选 r4c4:3 + r4c4:9 → 点「数链」miss（不再把环认成数链；不写时间轴）', d.result && d.result.status === 'miss' && d.cands.length === ringCands0 && !d.blocks.some((b) => /X环|强链环/.test(b)), JSON.stringify({ st: d.result && d.result.status, text: d.result && d.result.text.slice(0, 80), blocks: d.blocks }))
  await clickFam('rings'); d = await rd()
  check('识别信息进历史：环盘选 r4c4:3 + r4c4:9 → 数环 inert「成立但无可排除」（X环/强链环）；候选不变；时间轴记「逻辑工具：数环（X环+1） · 成立但无可排除」；反馈注明已记入时间轴', d.result && d.result.status === 'inert' && /X环/.test(d.result.matched || '') && d.cands.length === ringCands0 && d.blocks.some((b) => /^逻辑工具：数环（X环\+1） · 成立但无可排除$/.test(b)) && /已记入时间轴/.test(d.fb), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, cands: d.cands.length, base: ringCands0, blocks: d.blocks, fb: d.fb.slice(0, 80) }))
  await p.quick('undo'); await sleep(520); d = await rd()
  check('撤销 inert 识别：盘面不变（候选仍不变），时间轴记「撤销：逻辑工具：数环（X环+1） · 成立但无可排除」', d.cands.length === ringCands0 && d.blocks.some((b) => /^撤销：逻辑工具：数环（X环\+1） · 成立但无可排除/.test(b)), JSON.stringify({ cands: d.cands.length, base: ringCands0, blocks: d.blocks }))

  // ---------- 5) 带鳍鱼（续二十六）：只选鱼身 7 格（漏鳍格 r4c2）→ 仍 hit 带鳍三剑鱼 删 r9c2:9、r5c3:9 ----------
  await p.fresh()
  await p.importPuzzle(JSON.stringify(bug1))
  await p.tab('tools'); await sleep(320)
  const G1 = (await rd()).cands.length
  await selectCells(['r4c6', 'r7c3', 'r7c6', 'r7c7', 'r8c3', 'r8c6', 'r8c7'])
  const selB = await rd()
  await clickFam('fish'); d = await rd()
  check('续二十六带鳍鱼（真实页面）：选鱼身 7 格（漏鳍格 r4c2）→ 鱼 hit「带鳍三剑鱼」删 r9c2:9、r5c3:9；候选 -2；时间轴记「逻辑工具：鱼（带鳍三剑鱼） → 删 …」', JSON.stringify(selB.sel.slice().sort()) === JSON.stringify(['r4c6', 'r7c3', 'r7c6', 'r7c7', 'r8c3', 'r8c6', 'r8c7']) && d.result && d.result.status === 'hit' && /带鳍三剑鱼/.test(d.result.matched || '') && keysOf(d.result.elim).join(',') === ['r5c3:9', 'r9c2:9'].join(',') && !candHas(d, 'r9c2:9') && !candHas(d, 'r5c3:9') && d.cands.length === G1 - 2 && d.blocks.some((b) => /^逻辑工具：鱼（带鳍三剑鱼） → 删 /.test(b)), JSON.stringify({ sel: selB.sel, st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length, base: G1, last: d.blocks[d.blocks.length - 1] }))
  await p.quick('undo'); await sleep(520); d = await rd()
  check('撤销带鳍鱼：候选回到导入时（r9c2:9、r5c3:9 回来）', d.cands.length === G1 && candHas(d, 'r9c2:9') && candHas(d, 'r5c3:9'), JSON.stringify({ cands: d.cands.length, base: G1 }))

  // ---------- 6) 续二十八（12:17 用户 bug）：Nx57 ad310558 选 4 个 5（摩天楼）→ 数链只报摩天楼删 r1c3:5（旧版报 X链+摩天楼 多删 2）；翼不拿无关 W 翼顶替 → miss ----------
  const adFull = JSON.parse(readFileSync(new URL('../test/fixtures/r28-nx57-ad310558-state.json', import.meta.url), 'utf8'))
  await p.fresh()
  await p.importPuzzle(JSON.stringify(adFull))
  await p.tab('tools'); await sleep(360)
  ex = (await p.exportState()).state; d = await rd()
  const GA = d.cands.length
  check('导入 ad310558（Nx57 37/81·44 候选·3 组双色网）：stateId 保持 ad310558；候选 44 格', ex.puzzle === 'Nx57' && ex.stateId === 'ad310558' && Object.keys(ex.candidates || {}).length === 44 && JSON.stringify(ex.twoNets) === JSON.stringify(adFull.twoNets), JSON.stringify({ puzzle: ex.puzzle, stateId: ex.stateId, candCells: Object.keys(ex.candidates || {}).length, nets: ex.twoNets }))
  for (const [c, dg] of [['r3c2', 5], ['r9c2', 5], ['r9c9', 5], ['r1c9', 5]]) { await p.cand(c, dg); await sleep(130) }
  await sleep(220); d = await rd()
  check('选 r3c2:5 r9c2:5 r9c9:5 r1c9:5：已选 4 个候选', JSON.stringify(d.toolCands.slice().sort()) === JSON.stringify(['r1c9:5', 'r3c2:5', 'r9c2:5', 'r9c9:5']), JSON.stringify(d.toolCands))
  await clickFam('chains'); d = await rd()
  check('摩天楼选区 → 数链 hit「摩天楼」只删 r1c3:5（旧版报「X链、摩天楼」多删 r3c1:5、r9c3:5）；候选 -1；r3c1:5/r9c3:5 保留；时间轴记摩天楼', d.result && d.result.status === 'hit' && d.result.matched === '摩天楼' && keysOf(d.result.elim).join(',') === 'r1c3:5' && d.cands.length === GA - 1 && !candHas(d, 'r1c3:5') && candHas(d, 'r3c1:5') && candHas(d, 'r9c3:5') && d.blocks.some((b) => /^逻辑工具：数链（摩天楼） → 删 r1c3:5/.test(b)), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length, blocks: d.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(540); d = await rd()
  check('撤销摩天楼：r1c3:5 回来（候选回 44）；时间轴记「撤销：逻辑工具：数链（摩天楼） → 删 r1c3:5」', d.cands.length === GA && candHas(d, 'r1c3:5') && d.blocks.some((b) => /^撤销：逻辑工具：数链（摩天楼） → 删 r1c3:5/.test(b)), JSON.stringify({ cands: d.cands.length, base: GA, blocks: d.blocks.slice(-2) }))
  await clearSel(); await sleep(200)
  for (const [c, dg] of [['r3c2', 5], ['r9c2', 5], ['r9c9', 5], ['r1c9', 5]]) { await p.cand(c, dg); await sleep(130) }
  await sleep(220)
  await clickFam('wings'); d = await rd()
  check('同一摩天楼选区 → 翼 miss（旧版拿无关 W-Wing 删 r1c3:5、r8c1:5）：候选仍 44；时间轴无翼/W-Wing 节点；选中保留', d.result && d.result.status === 'miss' && d.cands.length === GA && !d.blocks.some((b) => /翼|W-Wing/.test(b)) && d.toolCands.length === 4, JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, cands: d.cands.length, blocks: d.blocks.slice(-2), toolCands: d.toolCands.length }))

  // ---------- 7) 续二十八 12:02/12:05：冗余选区（把待删候选也选进来）仍命中并只删该技巧的删数；不把无关链带进来 ----------
  await p.fresh()
  await p.tab('candidate'); await sleep(220)
  await p.click('figure [data-sb-option="candidate:fillAll"]'); await sleep(820)
  await p.tab('tools'); await sleep(320); d = await rd()
  const GN = d.cands.length
  await p.cand('r3c1', 6); await sleep(130); await p.cand('r3c2', 2); await sleep(240)
  await clickFam('subsets'); d = await rd()
  check('Nx25 选隐藏数对 4/9 的待删候选 r3c1:6 + r3c2:2 → 数对 hit「隐性数对」删 4（含所选两个待删候选；旧版 miss）；候选 -4', d.result && d.result.status === 'hit' && /隐性数对/.test(d.result.matched || '') && d.cands.length === GN - 4 && !candHas(d, 'r3c1:6') && !candHas(d, 'r3c2:2') && d.blocks.some((b) => /^逻辑工具：数对（隐性数对） → 删 /.test(b)), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length, base: GN, blocks: d.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(540); d = await rd()
  check('撤销隐性数对：候选回 231（r3c1:6、r3c2:2 回来）', d.cands.length === GN && candHas(d, 'r3c1:6') && candHas(d, 'r3c2:2'), JSON.stringify({ cands: d.cands.length, base: GN }))
  await p.fresh()
  await p.importPuzzle(JSON.stringify(bug2))
  await p.tab('tools'); await sleep(340); d = await rd(); const GB = d.cands.length
  for (const k of ['r2c1:5', 'r2c7:5', 'r3c2:5', 'r8c7:5', 'r9c2:5', 'r9c9:5', 'r5c3:5', 'r6c1:5', 'r1c3:5', 'r3c1:5', 'r9c3:5']) { const [cell, dg] = k.split(':'); await p.cand(cell, +dg); await sleep(85) }
  await sleep(240); await clickFam('chains'); d = await rd()
  check('X链 8 个链节点 + 把待删 3 候选 r1c3:5/r3c1:5/r9c3:5 也选进来 → 数链 hit「X链」只删这 3 个（不带强链环 r8c1:5）；候选 -3', d.result && d.result.status === 'hit' && d.result.matched === 'X链' && keysOf(d.result.elim).join(',') === ['r1c3:5', 'r3c1:5', 'r9c3:5'].join(',') && d.cands.length === GB - 3 && candHas(d, 'r8c1:5'), JSON.stringify({ st: d.result && d.result.status, matched: d.result && d.result.matched, elim: d.result && d.result.elim, cands: d.cands.length, base: GB }))
  await p.quick('undo'); await sleep(540)
})


loop('recordimport 导入记录/状态（续二十七）：自动识别格式——导出记录 .json（带每步状态）连时间轴恢复、复制给助手整段文字、.md 回放、导出状态 JSON、文件选择、坏 JSON 报错、DIY 自定义题记录导入', async (p, { check }) => {
  const bug2 = JSON.parse(`{"format":"sudoku-board/web-state@1","exportedAt":"2026-12-29T02:56:40.407Z","source":{"app":"sudoku-board-web","url":"https://penglingwei.github.io/sudoku-board-dsh/"},"puzzleInfo":{"id":"Nx57","title":"经典 9×9 · 硬核练习 ⑫","level":"硬核","givensCount":24,"source":"builtin"},"schema":"sudoku-board/snapshot@1","puzzle":"Nx57","stateId":"0600be06","tag":"@Nx57#0600be06","ref":"@Nx57#0600be06:analyze","purpose":"analyze","summary":"进行中 · 37/81 格 · 候选 44 格 · 边界 0 条","originalTag":"@Nx57#baac7b77","edited":true,"newCells":[],"values":{"r1c1":9,"r1c2":1,"r1c4":8,"r1c5":3,"r1c7":2,"r1c8":6,"r2c2":4,"r2c3":2,"r2c5":7,"r2c6":6,"r2c9":3,"r3c3":6,"r4c1":2,"r4c3":8,"r4c4":6,"r4c5":1,"r4c7":3,"r4c8":5,"r5c1":4,"r5c7":8,"r5c8":1,"r5c9":6,"r6c2":6,"r6c3":1,"r6c8":2,"r6c9":9,"r7c2":2,"r7c4":5,"r7c8":3,"r8c2":8,"r8c4":3,"r8c8":7,"r8c9":2,"r9c1":1,"r9c4":2,"r9c7":6,"r9c8":4},"valuesText":"910830260042076003006000000208610350400000816061000029020500030080300072100200640","candidates":{"r1c3":[5,7],"r1c6":[4,5],"r1c9":[4,5,7],"r2c1":[5,8],"r2c4":[1,9],"r2c7":[1,5],"r2c8":[8,9],"r3c1":[3,5,7,8],"r3c2":[3,5],"r3c4":[1,4,9],"r3c5":[2,5,9],"r3c6":[2,5,9],"r3c7":[4,7],"r3c8":[8,9],"r3c9":[1,5,7],"r4c2":[7,9],"r4c6":[4,9],"r4c9":[4,7],"r5c2":[7,9],"r5c3":[3,5],"r5c4":[7,9],"r5c5":[2,5],"r5c6":[2,3,5],"r6c1":[3,5],"r6c4":[4,7],"r6c5":[5,8],"r6c6":[3,5,8],"r6c7":[4,7],"r7c1":[6,7],"r7c3":[4,7,9],"r7c5":[4,6],"r7c6":[1,7,8,9],"r7c7":[1,9],"r7c9":[1,8],"r8c1":[5,6],"r8c3":[4,5,9],"r8c5":[4,6],"r8c6":[1,9],"r8c7":[1,5,9],"r9c2":[3,5],"r9c3":[3,5,7,9],"r9c5":[8,9],"r9c6":[7,8,9],"r9c9":[5,8]},"colors":{},"colorGroups":{},"fills":"........./........./........./........./........./........./........./........./.........","borders":[],"frames":[],"clues":null,"borderColor":"#b23a30","title":"经典 9×9 · 硬核练习 ⑫","subtitle":"经典 9×9 · 3×3 宫 · 24 给定 · 唯一解","savedAt":"2026-12-29T02:56:40.405Z","variant":"classic","givens":{"r1c1":9,"r1c4":8,"r1c5":3,"r1c7":2,"r2c2":4,"r2c5":7,"r2c9":3,"r3c3":6,"r4c1":2,"r4c4":6,"r4c5":1,"r4c7":3,"r5c1":4,"r5c7":8,"r6c8":2,"r6c9":9,"r7c4":5,"r8c2":8,"r8c4":3,"r8c8":7,"r9c1":1,"r9c4":2,"r9c7":6,"r9c8":4},"candColors":{"r1c3":{"7":"white"},"r1c6":{"4":"white"},"r1c9":{"4":"white","7":"white"},"r2c1":{"5":"white","8":"white"},"r2c4":{"1":"white","9":"white"},"r2c7":{"1":"white","5":"white"},"r2c8":{"8":"white","9":"white"},"r3c1":{"3":"white","7":"white","8":"white"},"r3c2":{"3":"white","5":"white"},"r3c4":{"1":"white","4":"white"},"r3c5":{"2":"white","9":"white"},"r3c6":{"2":"white"},"r3c7":{"4":"white","7":"white"},"r3c8":{"8":"white","9":"white"},"r3c9":{"1":"white"},"r4c2":{"7":"white","9":"white"},"r4c6":{"4":"white","9":"white"},"r4c9":{"4":"white","7":"white"},"r5c2":{"7":"white","9":"white"},"r5c3":{"3":"white","5":"white"},"r5c4":{"7":"white","9":"white"},"r5c5":{"2":"white"},"r5c6":{"2":"white","3":"white"},"r6c1":{"3":"white","5":"white"},"r6c4":{"4":"white","7":"white"},"r6c5":{"8":"white"},"r6c6":{"3":"white","8":"white"},"r6c7":{"4":"white","7":"white"},"r7c1":{"6":"white","7":"white"},"r7c3":{"4":"white"},"r7c5":{"4":"white","6":"white"},"r7c6":{"1":"white","7":"white","8":"white"},"r7c7":{"9":"white"},"r7c9":{"1":"white","8":"white"},"r8c1":{"6":"white"},"r8c3":{"4":"white"},"r8c5":{"4":"white","6":"white"},"r8c6":{"1":"white"},"r8c7":{"1":"white","5":"white","9":"white"},"r9c2":{"3":"white","5":"white"},"r9c3":{"3":"white","7":"white"},"r9c5":{"8":"white","9":"white"},"r9c6":{"7":"white"},"r9c9":{"5":"white","8":"white"}},"twoNets":{"navy-yellow":"r2c7:5","pine-pink":"r6c1:5","plum-green":"r5c5:5"},"multi":true,"selection":["r4c8"],"view":{"mode":"tools","selectedCells":["r4c8"],"multiMode":true,"highlightDigit":5,"edited":true}}`)
  const grid = '530070000\n600195000\n098000060\n800060003\n400803001\n700020006\n060000280\n000419005\n000080079'
  const rd = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const qa = (s) => [...document.querySelectorAll(s)]
    const res = q('figure [data-sb-tool-result]')
    return {
      result: res ? { status: res.getAttribute('data-sb-tool-status'), matched: res.getAttribute('data-sb-tool-matched'), elim: res.getAttribute('data-sb-tool-elim') || '' } : null,
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      steps: q('figure [data-sb-history]') ? Number(q('figure [data-sb-history]').getAttribute('data-sb-history-steps')) : -1,
      cands: qa('figure [data-sb-candidate]').map((e) => e.getAttribute('data-sb-candidate')),
      fb: (q('figure [data-sb-tag-feedback]') || {}).textContent || '',
      statusText: (q('.status') || {}).textContent || '',
    }
  })()`)
  const setFile = async (name, text, mime) => {
    await p.eval(`(() => { const inp = document.querySelector('[data-web-import-file]'); if (!inp) return false; const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(text)}], ${JSON.stringify(name)}, { type: ${JSON.stringify(mime || 'application/json')} })); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
  }
  const openImport = async () => { await p.click('[data-web-import-open]'); await p.waitFor(`!!document.querySelector('[data-web-import-modal]')`, 4000, 'import modal') }
  const closeImport = async () => { await p.eval(`(() => { const m = document.querySelector('[data-web-import-modal]'); if (!m) return false; const b = m.querySelector('.modal-close'); if (b) b.click(); return true })()`); await sleep(260) }

  // ---------- 1) 准备：导入用户盘 0600be06 → 数链命中（逻辑节点）→ 填 r2c1=8（编辑节点）→ 导出记录（默认带每步完整状态） ----------
  await p.fresh()
  await p.importPuzzle(JSON.stringify(bug2))
  let ex = (await p.exportState()).state
  check('准备：导入 Nx57 状态 0600be06（stateId 保持）', ex.puzzle === 'Nx57' && ex.stateId === '0600be06', JSON.stringify({ puzzle: ex.puzzle, stateId: ex.stateId }))
  await p.tab('tools'); await sleep(300)
  await p.cell('r4c8'); await sleep(280)
  await p.click('figure [data-sb-option="family:rings"]'); await sleep(760)
  if (await p.eval(`!!document.querySelector('[data-sb-tool-execute]')`)) { await p.click('[data-sb-tool-execute]'); await sleep(760) }
  let d = await rd()
  check('准备：选区 r4c8 + 双色网 → 数环 hit 强链环（逻辑节点入时间轴）', d.result && d.result.status === 'hit' && /强链环/.test(d.result.matched || '') && d.blocks.some((b) => /^逻辑工具：数环（强链环） → 删 /.test(b)), JSON.stringify({ st: d.result && d.result.status, blocks: d.blocks }))
  await p.tab('digit'); await sleep(200); await p.cell('r2c1'); await p.opt('digit:8'); await sleep(420)
  const before = (await p.exportState()).state
  d = await rd()
  check('准备：填 r2c1=8（38 已填；时间轴 4 节点：开始/导入/逻辑工具/填 → steps=3，近期 3 块可见）', before.values.r2c1 === 8 && d.steps === 3 && d.blocks.length === 3 && d.blocks[2] === '填 r2c1=8' && d.blocks[1] === '逻辑工具：数环（强链环） → 删 r1c3:5、r8c1:5', JSON.stringify({ r2c1: before.values.r2c1, steps: d.steps, blocks: d.blocks }))
  const recExp = await p.exportRecord()
  const rec = recExp.rec
  check('导出记录默认带每步完整状态：timelineStates 与 timeline.entries 等长（4）且每项有 state；timeline 含逻辑工具/填；stateId 与当前一致', rec.timelineStates && rec.timelineStates.entries.length === 4 && rec.timeline.entries.length === 4 && rec.timelineStates.entries.every((e) => e.state && typeof e.state === 'object') && rec.timeline.entries.some((e) => /^逻辑工具：数环（强链环）/.test(e.label)) && rec.timeline.entries.some((e) => /^填 r2c1=8/.test(e.label)) && rec.stateId === before.stateId, JSON.stringify({ ts: rec.timelineStates && rec.timelineStates.entries.length, te: rec.timeline.entries.length, stateId: rec.stateId }))

  // ---------- 2) 切到 Nx34 → 粘贴导出记录 JSON → 回到 Nx57、盘面/候选/双色网/时间轴全部恢复 ----------
  await p.choosePuzzle('Nx34')
  ex = (await p.exportState()).state
  check('切到 Nx34（确认不是原题）', ex.puzzle === 'Nx34', JSON.stringify({ puzzle: ex.puzzle }))
  await p.importPuzzle(JSON.stringify(rec))
  ex = (await p.exportState()).state; d = await rd()
  check('粘贴导出记录 .json → 自动识别并回到 Nx57：stateId/values/candidates/twoNets 全恢复', ex.puzzle === 'Nx57' && ex.stateId === before.stateId && JSON.stringify(ex.values) === JSON.stringify(before.values) && JSON.stringify(ex.candidates) === JSON.stringify(before.candidates) && JSON.stringify(ex.twoNets) === JSON.stringify(before.twoNets), JSON.stringify({ puzzle: ex.puzzle, stateId: ex.stateId, want: before.stateId, vals: Object.keys(ex.values || {}).length }))
  check('导入记录 .json 恢复完整时间轴：4 节点（steps=3；近期 3 块 = 导入记录/逻辑工具/填），状态提示时间轴 4 节点', d.steps === 3 && d.blocks.length === 3 && d.blocks[0] === '导入记录（导出状态 · 当前盘面）' && d.blocks[1] === '逻辑工具：数环（强链环） → 删 r1c3:5、r8c1:5' && d.blocks[2] === '填 r2c1=8' && rec.timeline.entries.map((e) => e.label).slice(-3).join('|') === d.blocks.join('|') && /已导入记录/.test(d.statusText) && /时间轴 4 节点/.test(d.statusText), JSON.stringify({ steps: d.steps, blocks: d.blocks, status: d.statusText }))
  await p.reload()
  ex = (await p.exportState()).state; d = await rd()
  check('刷新后：导入的记录盘面 + 4 节点时间轴仍在', ex.stateId === before.stateId && d.steps === 3 && d.blocks.length === 3 && JSON.stringify(ex.candidates) === JSON.stringify(before.candidates), JSON.stringify({ stateId: ex.stateId, steps: d.steps }))

  // ---------- 3) 「复制给助手」整段文字（sudoku-board-export 围栏）同样自动识别 ----------
  await p.choosePuzzle('Nx34')
  await p.importPuzzle(recExp.text)
  ex = (await p.exportState()).state; d = await rd()
  check('粘贴「复制给助手」整段文字（含 sudoku-board-export 围栏）→ 同样识别为导出记录：回到 Nx57 + 4 节点时间轴', ex.puzzle === 'Nx57' && ex.stateId === before.stateId && d.steps === 3 && d.blocks.length === 3 && JSON.stringify(ex.candidates) === JSON.stringify(before.candidates), JSON.stringify({ puzzle: ex.puzzle, stateId: ex.stateId, steps: d.steps }))

  // ---------- 4) 导出记录 .md（回放 JSON 嵌在 ```json）→ 只恢复当前盘面，时间轴为 开始 → 导入记录 ----------
  const replay = {
    format: 'sudoku-board/web-record@1', puzzleInfo: before.puzzleInfo, stateId: before.stateId, valuesText: before.valuesText,
    givens: before.givens, candidates: before.candidates, colors: before.colors, candColors: before.candColors,
    links: before.links || [], twoNets: before.twoNets || {}, als: before.als || [], history: { nodes: rec.timeline.entries.map((e) => e.label), current: rec.timeline.current }, timeline: rec.timeline, view: rec.view || {},
  }
  const md = '# 数独做题记录 · Nx57\n\n## 回放 JSON\n\n```json\n' + JSON.stringify(replay) + '\n```\n'
  await p.choosePuzzle('Nx34')
  await p.importPuzzle(md)
  ex = (await p.exportState()).state; d = await rd()
  check('导入记录 .md → 自动识别回放 JSON：恢复当前盘面/候选/双色网（stateId 不变）；时间轴仅「开始 → 导入记录（.md 回放只含当前盘面）」2 节点；提示用 .json 可连时间轴', ex.puzzle === 'Nx57' && ex.stateId === before.stateId && JSON.stringify(ex.candidates) === JSON.stringify(before.candidates) && JSON.stringify(ex.twoNets) === JSON.stringify(before.twoNets) && d.steps === 1 && /导入记录（\.md 回放只含当前盘面/.test(d.blocks[1] || '') && /\.md 回放不含每步状态/.test(d.statusText), JSON.stringify({ stateId: ex.stateId, steps: d.steps, blocks: d.blocks, status: d.statusText }))

  // ---------- 5) 导出状态 JSON（web-state@1）→ 恢复盘面/候选/标注；时间轴「开始 → 导入记录（导出状态 · 当前盘面）」 ----------
  await p.choosePuzzle('Nx34')
  await p.importPuzzle(JSON.stringify(before))
  ex = (await p.exportState()).state; d = await rd()
  check('粘贴导出状态 JSON → 自动识别：回到 Nx57、stateId/候选/双色网恢复，时间轴 2 节点（导出状态 · 当前盘面）', ex.puzzle === 'Nx57' && ex.stateId === before.stateId && JSON.stringify(ex.candidates) === JSON.stringify(before.candidates) && d.steps === 1 && /导入记录（导出状态 · 当前盘面）/.test(d.blocks[1] || ''), JSON.stringify({ stateId: ex.stateId, steps: d.steps, blocks: d.blocks }))

  // ---------- 6) 文件选择：选刚下载的 .json（DataTransfer 触发 file input change）→ 自动识别导入 ----------
  await p.choosePuzzle('Nx34')
  await openImport()
  await setFile('sudoku-record.json', JSON.stringify(rec), 'application/json')
  await p.waitFor(`!document.querySelector('[data-web-import-modal]')`, 8000, 'import modal closed after file')
  await p.waitBoard(); await sleep(350)
  ex = (await p.exportState()).state; d = await rd()
  check('选择文件（sudoku-record.json）→ 自动识别导入导出记录：回到 Nx57 + 4 节点时间轴（无需点提交）', ex.puzzle === 'Nx57' && ex.stateId === before.stateId && d.steps === 3 && d.blocks.length === 3 && JSON.stringify(ex.candidates) === JSON.stringify(before.candidates), JSON.stringify({ puzzle: ex.puzzle, stateId: ex.stateId, steps: d.steps }))

  // ---------- 7) 坏 JSON：留在弹层明确报错（不落到题面解析、不改盘） ----------
  await openImport()
  await p.eval(`(() => { const ta = document.querySelector('[data-web-import-textarea]'); const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; setter.call(ta, '{"foo":1,"bar":[1,2]}'); ta.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await sleep(220)
  await p.click('[data-web-import-submit]'); await sleep(500)
  const bad = await p.eval(`(() => { const m = document.querySelector('[data-web-import-modal]'); return { open: !!m, errs: [...document.querySelectorAll('[data-web-import-errors] > div')].map((e) => e.textContent).join(' | ') } })()`)
  check('粘贴坏 JSON {"foo":1} → 弹层不关、明确报错「不像数独导出记录/状态」；盘面不变', bad.open === true && /不像数独导出记录\/状态/.test(bad.errs), JSON.stringify(bad))
  await closeImport()

  // ---------- 8) DIY 自定义题：导入题面 → 编辑 → 导出记录 → 切到 Nx34 → 导入记录 → 回到 DIY 并恢复 ----------
  await p.fresh()
  await p.importPuzzle(grid)
  const diy0 = (await p.exportState()).state
  const cell = S.emptyCells(diy0).find((k) => S.legalDigits(diy0, k).length === 1) || S.emptyCells(diy0)[0]
  const dig = S.legalDigits(diy0, cell)[0]
  await p.tab('digit'); await p.cell(cell); await p.opt('digit:' + dig); await sleep(420)
  const diyBefore = (await p.exportState()).state
  const diyRec = (await p.exportRecord()).rec
  await p.choosePuzzle('Nx34')
  await p.importPuzzle(JSON.stringify(diyRec))
  ex = (await p.exportState()).state; d = await rd()
  check('DIY 自定义题记录导入：切到 Nx34 后导入 → 回到 DIY（30 给定 + 新填）、stateId/值恢复、时间轴 2 节点（开始 → 填 → steps=1）', ex.puzzle === 'DIY' && ex.stateId === diyBefore.stateId && Number(ex.values[cell]) === dig && Object.keys(ex.givens || {}).length === 30 && d.steps === 1 && d.blocks.length === 2 && d.blocks[0] === '开始' && d.blocks[1] === '填 ' + cell + '=' + dig && /已导入记录/.test(d.statusText) && /时间轴 2 节点/.test(d.statusText), JSON.stringify({ puzzle: ex.puzzle, stateId: ex.stateId, want: diyBefore.stateId, cell, dig, steps: d.steps, blocks: d.blocks, status: d.statusText }))
})

loop('linkgroup 链分组（超X链）：分组草稿→提交起点→组↔单强链→撤销→刷新', async (p, { check }) => {
  await p.fresh()
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const base = (await p.exportState()).state
  const baseId = base.stateId
  const tri = S.findGroupedTriple(base)
  check('test setup: unit with exactly 3 candidate cells for one digit', !!tri, JSON.stringify(tri))
  if (!tri) return
  const { a, b, c, d } = tri
  await p.tab('link')
  // 分组 ON → click two same-digit candidates → draft group → 分组 again commits it as pending grouped source
  const gOn = await p.opt('link:grouped'); await sleep(120)
  check('链 分组: toggle pressed (group-building mode)', gOn === true, '')
  await p.cand(a, d); await p.cand(b, d); await sleep(160)
  const draft = await p.dom()
  const draftInfo = await p.eval(`({ frames: document.querySelectorAll('[data-sb-link-group-draft]').length, members: document.querySelectorAll('[data-sb-link-group-member]').length, draftCount: document.querySelector('[data-sb-group-draft-count]') ? document.querySelector('[data-sb-group-draft-count]').getAttribute('data-sb-group-draft-count') : null })`)
  check('链 分组: draft shows a 2-member group, not yet a source', draft.linkSource === false && draftInfo.members === 2 && draftInfo.frames >= 1, JSON.stringify({ source: draft.linkSource, ...draftInfo }))
  await p.opt('link:grouped'); await sleep(180)
  const pending = await p.dom()
  const srcGroup = await p.eval(`!!document.querySelector('[data-sb-link-source][data-sb-link-source-group="true"]')`)
  check('链 分组: committing the draft makes it the pending grouped source', pending.linkSource === true && srcGroup === true, JSON.stringify({ source: pending.linkSource, group: srcGroup }))
  // click the third same-digit cell → grouped strong link (group↔single covers all 3 candidates of the unit)
  await p.cand(c, d); await sleep(220)
  const st = await p.dom(); const ex = (await p.exportState()).state
  const links = S.linksOf(ex)
  const groupedEnd = links.length === 1 ? [links[0].from, links[0].to].find((e) => e && Array.isArray(e.cells)) : null
  const singleEnd = links.length === 1 ? [links[0].from, links[0].to].find((e) => e && e.cell) : null
  check('链 分组: group↔single strong link added (DOM & export)', st.links.length === 1 && st.links[0].kind === 'strong' && links.length === 1 && links[0].kind === 'strong', JSON.stringify({ dom: st.links, exp: links }))
  check('链 分组: export endpoint is grouped {cells:[a,b],digit} ↔ single {cell:c,digit}', !!groupedEnd && groupedEnd.cells.slice().sort().join() === [a, b].sort().join() && groupedEnd.digit === d && !!singleEnd && singleEnd.cell === c && singleEnd.digit === d, JSON.stringify({ groupedEnd, singleEnd }))
  check('链 分组: stateId unchanged; history label mentions 组', ex.stateId === baseId && st.history.blocks.some((b) => /^链 强 /.test(b.label) && /组/.test(b.label)), JSON.stringify({ stateId: ex.stateId, blocks: st.history.blocks.map((b) => b.label) }))
  // chain-tool undo removes the grouped link
  const undoLink = await p.opt('link:undo'); await sleep(220)
  const undoDom = await p.dom(); const undoEx = (await p.exportState()).state
  check('链 分组 撤销: grouped link removed & recorded 撤销：链 强 …', undoLink === true && undoDom.links.length === 0 && S.linksOf(undoEx).length === 0 && (await p.exportRecord()).rec.timeline.entries.some((e) => /撤销：链 强 /.test(e.label) && /组/.test(e.label)), JSON.stringify({ links: undoDom.links.length }))
  // rebuild the grouped link (grouped mode may have been reset by undo), refresh → persisted
  await p.escape()
  if (!(await p.dom()).pressed.includes('link:grouped')) { await p.opt('link:grouped'); await sleep(120) }
  await p.cand(a, d); await p.cand(b, d); await sleep(120)
  await p.opt('link:grouped'); await sleep(180)
  await p.cand(c, d); await sleep(240)
  const rebuiltDom = await p.dom(); const rebuilt = (await p.exportState()).state
  check('链 分组 重建: strong grouped link restored before reload', rebuiltDom.links.length === 1 && rebuiltDom.links[0].kind === 'strong', JSON.stringify(rebuiltDom.links))
  await p.reload()
  const reloadEx = (await p.exportState()).state; const reloadDom = await p.dom()
  const rl = S.linksOf(reloadEx)
  check('refresh: grouped link persists (DOM & export, grouped endpoint intact)', reloadDom.links.length === 1 && rl.length === 1 && rl[0].kind === 'strong' && [rl[0].from, rl[0].to].some((e) => e && Array.isArray(e.cells) && e.cells.length === 2) && reloadEx.stateId === rebuilt.stateId && reloadEx.stateId === baseId, JSON.stringify({ dom: reloadDom.links.length, exp: rl }))
})

loop('update 版本检测/刷新通知：同版不弹/新版本弹卡片/稍后本标签隐藏/更新版本再现/立即刷新加载态+内联启动页+已更新确认条+?v= 重新加载/版本文件异常不崩', async (p, { check }) => {
  await p.eval(`(() => { try { sessionStorage.clear() } catch (e) {} return true })()`)
  await p.fresh()
  const local = await p.eval(`(document.querySelector('meta[name="sb-version"]') || {}).content || ''`)
  check('build: meta sb-version is a real build id (not dev)', !!local && local !== 'dev', JSON.stringify({ local }))

  // Mock ./version.json with CDP Fetch so the same test works locally and against the live URL.
  let mode = 'same'
  let hits = 0
  const newer = local + '-next'
  const newer2 = local + '-next2'
  // 续七: hold the reloaded app.js?v=<new> so the new document's inline 「正在加载新版本…」boot
  // splash can be observed deterministically (like the 5–7s GitHub Pages cold app.js wait).
  let holdApp = false
  let pausedApp = null
  const bodyFor = () => JSON.stringify({ app: 'sudoku-board-web', version: mode === 'same' ? local : mode === 'newer' ? newer : newer2, builtAt: new Date().toISOString() })
  const onPaused = (params) => {
    const url = params?.request?.url || ''
    if (!/version\.json/.test(url)) {
      if (holdApp && /app\.js/.test(url) && /[?&]v=/.test(url)) { pausedApp = params.requestId; return }
      p.cdp.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {}); return
    }
    hits += 1
    if (mode === 'error') {
      p.cdp.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 500, responseHeaders: [{ name: 'Content-Type', value: 'text/plain' }], body: Buffer.from('boom').toString('base64') }).catch(() => {})
      return
    }
    p.cdp.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(bodyFor()).toString('base64') }).catch(() => {})
  }
  const off = p.cdp.on('Fetch.requestPaused', onPaused)
  await p.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*version.json*', requestStage: 'Request' }, { urlPattern: '*app.js*', requestStage: 'Request' }] })
  const trigger = () => p.eval(`(window.dispatchEvent(new Event('online')), true)`)
  const toastState = () => p.eval(`(() => { const t = document.querySelector('[data-web-update-toast]'); if (!t) return null; const cs = getComputedStyle(t); const img = t.querySelector('.sb-update-icon img'); const primary = t.querySelector('[data-web-update-refresh]'); const ghost = t.querySelector('[data-web-update-dismiss]'); const pill = t.querySelector('[data-web-update-pill]'); const r = t.getBoundingClientRect(); return { version: t.getAttribute('data-web-update-version'), text: t.innerText.replace(/\\s+/g, ' ').trim(), role: t.getAttribute('role'), position: cs.position, zIndex: Number(cs.zIndex), radius: parseInt(cs.borderRadius, 10), shadow: cs.boxShadow !== 'none', img: img ? { src: img.getAttribute('src'), complete: img.complete, natural: img.naturalWidth } : null, primary: primary ? { text: primary.innerText.trim(), bg: getComputedStyle(primary).backgroundImage } : null, ghost: ghost ? ghost.innerText.trim() : null, pill: pill ? pill.innerText.trim() : null, rect: { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }, vw: window.innerWidth, vh: window.innerHeight } })()`)
  try {
    // 1) same version → version.json is fetched, but no toast
    await trigger()
    await sleep(1800)
    check('同版本: 已拉取 version.json 且不弹通知', hits > 0 && (await toastState()) === null, JSON.stringify({ hits }))

    // 2) remote newer → toast appears (DOM + design + copy + icon + buttons)
    mode = 'newer'; await trigger()
    await p.waitFor(`!!document.querySelector('[data-web-update-toast]')`, 7000, 'update toast shown')
    await p.waitFor(`(() => { const i = document.querySelector('.sb-update-icon img'); return !!(i && i.complete && i.naturalWidth > 0) })()`, 8000, 'toast icon loaded')
    await sleep(420) // let the entrance animation settle before geometry checks
    const t1 = await toastState()
    check('新版本: 弹出刷新通知卡片', !!t1 && t1.version === newer, JSON.stringify({ version: t1 && t1.version, expected: newer }))
    check('通知文案: NEW 胶囊 + 新版本已就绪 + 进度自动保留 + 立即刷新/稍后', !!t1 && t1.pill === 'NEW' && /新版本已就绪/.test(t1.text) && /做题进度会自动保留/.test(t1.text) && /立即刷新/.test(t1.text) && /稍后/.test(t1.text), JSON.stringify({ pill: t1 && t1.pill, text: t1 && t1.text }))
    check('通知无障碍: role=status + aria-live=polite', !!t1 && t1.role === 'status' && (await p.eval(`document.querySelector('[data-web-update-toast]').getAttribute('aria-live')`)) === 'polite', JSON.stringify({ role: t1 && t1.role }))
    check('通知设计: 固定右下浮层 + 高 z-index + 圆角/阴影 + 渐变主按钮', !!t1 && t1.position === 'fixed' && t1.zIndex >= 2147483000 && t1.radius >= 16 && t1.shadow && !!t1.primary && /gradient/.test(t1.primary.bg), JSON.stringify({ position: t1 && t1.position, z: t1 && t1.zIndex, radius: t1 && t1.radius, shadow: t1 && t1.shadow, bg: t1 && t1.primary && t1.primary.bg.slice(0, 40) }))
    check('通知图标: 同一蓝白九宫 favicon 已加载', !!t1 && !!t1.img && /favicon\.svg\?v=\d+/.test(t1.img.src) && t1.img.complete && t1.img.natural > 0, JSON.stringify(t1 && t1.img))
    check('通知位置: 桌面在视口右下角内（不溢出）', !!t1 && t1.rect.right <= t1.vw && t1.rect.bottom <= t1.vh && t1.rect.left >= t1.vw * 0.45 && t1.rect.bottom > t1.vh * 0.6, JSON.stringify(t1 && t1.rect))

    // 3) 稍后 → hidden + remembered for this tab; same remote version does not nag again
    await p.click('[data-web-update-dismiss]')
    await sleep(360)
    const dismissed = await p.eval(`(() => ({ toast: !!document.querySelector('[data-web-update-toast]'), stored: (() => { try { return sessionStorage.getItem('sudoku-board-web:update-dismissed:v1') } catch (e) { return 'ERR' } })() }))()`)
    check('稍后: 本次隐藏并记住已忽略版本 (sessionStorage)', dismissed.toast === false && dismissed.stored === newer, JSON.stringify(dismissed))
    const hitsBefore = hits
    await trigger(); await sleep(1700)
    check('同版本再检查: 已点稍后 → 不再重复弹', (await toastState()) === null && hits > hitsBefore, JSON.stringify({ hitsBefore, hits }))

    // 4) an even newer deploy → notice reappears for the new version
    mode = 'newer2'; await trigger()
    await p.waitFor(`!!document.querySelector('[data-web-update-toast]')`, 7000, 'update toast shown again')
    await sleep(520) // let the entrance transition settle so the real mouse click lands on the button
    const t2 = await toastState()
    check('更新版本: 比已忽略版本更新 → 再次弹出', !!t2 && t2.version === newer2, JSON.stringify({ version: t2 && t2.version, expected: newer2 }))

    // 5) 立即刷新 (续七) → 旧页面立刻进入加载态（按钮禁用 + 正在加载新版本… + 旋转/进度条；
    //    稍后隐藏；reloading 标记写入）→ 带 ?v=<新版本> 重载 → 新文档在 app.js?v=<新版本> 到达前
    //    显示内联「正在加载新版本…」启动页 → App 挂载后移除启动页、清除标记，并弹「已更新到最新
    //    版本」确认条（约 2.8s 自动消失；手动刷新同一 URL 不再弹）。
    const hitsBeforeReload = hits
    holdApp = true
    pausedApp = null
    // Delay the rAF navigation start (rAF stub → 1.5s) so the old-page loading state can be
    // sampled 60ms after the click; the 120ms setTimeout fallback still starts the reload.
    const loadingState = await p.eval(`(async () => {
      window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 1500)
      const b = document.querySelector('[data-web-update-refresh]')
      b.click()
      await new Promise((r) => setTimeout(r, 60))
      const t = document.querySelector('[data-web-update-toast]')
      const btn = t ? t.querySelector('[data-web-update-refresh]') : null
      return {
        toast: !!t, phase: t ? t.getAttribute('data-web-update-phase') : null,
        heading: t && t.querySelector('[data-web-update-heading]') ? t.querySelector('[data-web-update-heading]').textContent : '',
        sub: t && t.querySelector('[data-web-update-sub]') ? t.querySelector('[data-web-update-sub]').textContent : '',
        pill: t && t.querySelector('[data-web-update-pill]') ? t.querySelector('[data-web-update-pill]').textContent : '',
        btn: btn ? btn.textContent.trim() : null, disabled: btn ? btn.disabled : null, btnBusy: btn ? btn.getAttribute('aria-busy') : null,
        toastBusy: t ? t.getAttribute('aria-busy') : null, ghost: t ? !!t.querySelector('[data-web-update-dismiss]') : null,
        progress: !!(t && t.querySelector('[data-web-update-progress]')), spinner: !!(t && t.querySelector('[data-web-update-spinner]')), btnSpinner: !!(t && t.querySelector('[data-web-update-btn-spinner]')),
        flag: (() => { try { return sessionStorage.getItem('sudoku-board-web:update-reloading:v1') } catch (e) { return 'ERR' } })(),
        board: !!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]'),
        search: location.search,
      }
    })()`)
    mode = 'same' // after the reload the page is "new" (mock latest == local again) → no notice loop
    check('点击立即刷新 → 立刻进入加载态：按钮禁用 + 「正在加载新版本…」+ 旋转/进度条 + aria-busy；NEW→更新中；副文案「马上就好…」；稍后隐藏；旧页仍在（尚未导航）', !!loadingState.toast && loadingState.phase === 'loading' && loadingState.heading === '正在加载新版本…' && /马上就好/.test(loadingState.sub) && loadingState.pill === '更新中' && loadingState.btn === '正在加载新版本…' && loadingState.disabled === true && loadingState.btnBusy === 'true' && loadingState.toastBusy === 'true' && loadingState.ghost === false && loadingState.progress === true && loadingState.spinner === true && loadingState.btnSpinner === true && loadingState.board === true && !/v=/.test(loadingState.search), JSON.stringify(loadingState))
    check('加载态写入 reloading 标记（新文档据此显示内联启动页）', loadingState.flag === newer2, JSON.stringify({ flag: loadingState.flag, expected: newer2 }))
    await p.waitFor(`location.search.includes('v=${newer2}')`, 12000, 'reload with ?v=')
    // The new document is parsed but app.js?v=<newer2> is held → inline splash must be visible.
    await p.waitFor(`(() => { const s = document.getElementById('boot-splash'); return !!(s && !s.hidden) })()`, 12000, 'boot splash shown while app.js loads')
    await p.waitFor(`(() => { const i = document.querySelector('#boot-splash .boot-logo'); return !!(i && i.complete && i.naturalWidth > 0) })()`, 8000, 'boot splash logo loaded')
    const splashState = await p.eval(`(() => { const s = document.getElementById('boot-splash'); const q = (x) => s.querySelector(x); const cs = s ? getComputedStyle(s) : null; return { splash: !!s && !s.hidden, title: q('.boot-title') ? q('.boot-title').textContent : '', sub: q('.boot-sub') ? q('.boot-sub').textContent : '', logo: !!(q('.boot-logo') && q('.boot-logo').complete && q('.boot-logo').naturalWidth > 0), bar: !!q('.boot-bar'), fixed: cs ? cs.position : null, z: cs ? Number(cs.zIndex) : 0, board: !!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]'), toast: !!document.querySelector('[data-web-update-toast]'), flag: (() => { try { return sessionStorage.getItem('sudoku-board-web:update-reloading:v1') } catch (e) { return 'ERR' } })() } })()`)
    check('新文档等待 app.js 期间显示内联启动页：正在加载新版本… + 马上就好，做题进度会自动保留 + logo/进度条 + 全屏浮层；旧通知不在；reloading 标记仍在', splashState.splash === true && splashState.title === '正在加载新版本…' && /做题进度会自动保留/.test(splashState.sub) && splashState.logo === true && splashState.bar === true && splashState.fixed === 'fixed' && splashState.z >= 2147483000 && splashState.board === false && splashState.toast === false && splashState.flag === newer2, JSON.stringify(splashState))
    // release app.js → app mounts; splash removed; done confirmation toast appears
    holdApp = false
    if (pausedApp) { const id = pausedApp; pausedApp = null; await p.cdp.send('Fetch.continueRequest', { requestId: id }).catch(() => {}) }
    await p.waitFor(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`, 30000, 'board mounted after reload')
    await p.waitFor(`!!document.querySelector('[data-web-update-done]')`, 6000, 'update done toast shown')
    const afterReload = await p.eval(`(() => { const q = (s) => document.querySelector(s); const d = q('[data-web-update-done]'); const t = d ? d.textContent.replace(/\\s+/g, ' ').trim() : ''; const nm = q('[data-web-update-notes-modal]'); const mr = nm ? nm.getBoundingClientRect() : null; return { search: location.search, updateToast: !!q('[data-web-update-toast]'), done: !!d, doneText: t, doneVersion: d ? d.getAttribute('data-web-update-done-version') : null, splash: !!q('#boot-splash'), flag: (() => { try { return sessionStorage.getItem('sudoku-board-web:update-reloading:v1') } catch (e) { return 'ERR' } })(), board: !!q('figure svg[data-sb-svg] [data-cell="r1c1"]'), hits: 0, notes: !!nm, notesTitle: q('[data-web-update-notes-title]') ? q('[data-web-update-notes-title]').textContent : '', notesDone: [...document.querySelectorAll('[data-web-update-notes-list="done"] li')].map((e) => e.textContent), notesPending: [...document.querySelectorAll('[data-web-update-notes-list="pending"] li')].map((e) => e.textContent), notesOpenBtn: !!q('[data-web-update-notes-open]'), notesClose: !!q('[data-web-update-notes-close]'), notesRect: mr ? { l: Math.round(mr.left), r: Math.round(mr.right), t: Math.round(mr.top), b: Math.round(mr.bottom) } : null, vw: innerWidth, vh: innerHeight, lock: q('.app-header') ? q('.app-header').hasAttribute('inert') : false } })()`)
    check('立即刷新: URL 带 ?v=<新版本> 重新加载、棋盘恢复、旧通知消失、启动页移除、reloading 标记清除', afterReload.search.includes('v=' + newer2) && afterReload.board === true && afterReload.updateToast === false && afterReload.splash === false && afterReload.flag === null && hits >= hitsBeforeReload, JSON.stringify({ search: afterReload.search, board: afterReload.board, updateToast: afterReload.updateToast, splash: afterReload.splash, flag: afterReload.flag }))
    check('重载完成 → 弹「已更新到最新版本」确认条（已更新 + 已更新到最新版本 + 新版本已生效/进度已保留；带当前版本号）', afterReload.done === true && /已更新/.test(afterReload.doneText) && /已更新到最新版本/.test(afterReload.doneText) && /新版本已生效/.test(afterReload.doneText) && /做题进度已自动保留/.test(afterReload.doneText) && afterReload.doneVersion === local, JSON.stringify({ done: afterReload.done, text: afterReload.doneText, v: afterReload.doneVersion, local }))
    check('更新刷新后自动弹「更新说明」面板（题目随发布维护：本批 续三十二 起 ≥6 条实现 / ≥4 条待办；当前续三十六：右边栏选题目/切题/进度/SE 等）：标题/这次实现了（≥6 条）/还没实现（≥4 条）/关闭按钮；面板在视口内不溢出；背后页面 inert；确认条上带「更新说明」重开按钮', afterReload.notes === true && /更新说明/.test(afterReload.notesTitle) && afterReload.notesDone.length >= 6 && afterReload.notesPending.length >= 4 && afterReload.notesDone.some((t) => /选择题目|切题|选关|右边栏|Nx01|SE|计时|停表|完成题目|求解器|下一步|grouped|AIC|异数链|ALS|W-Wing/.test(t)) && afterReload.notesDone.some((t) => /测试|证据|E2E|next-hint|W-Wing/.test(t)) && afterReload.notesPending.some((t) => /M\/S-Wing|VWXYZ|真机|SE|强制链|右边栏|续三十五|续三十六/.test(t)) && afterReload.notesOpenBtn === true && afterReload.notesClose === true && afterReload.notesRect && afterReload.notesRect.l >= 0 && afterReload.notesRect.r <= afterReload.vw && afterReload.notesRect.t >= 0 && afterReload.notesRect.b <= afterReload.vh && afterReload.lock === true, JSON.stringify({ notes: afterReload.notes, title: afterReload.notesTitle, done: afterReload.notesDone.length, pending: afterReload.notesPending.length, openBtn: afterReload.notesOpenBtn, close: afterReload.notesClose, rect: afterReload.notesRect, lock: afterReload.lock }))
    await p.click('[data-web-update-notes-close]'); await sleep(380)
    const notesClosed = await p.eval(`(() => ({ notes: !!document.querySelector('[data-web-update-notes-modal]'), done: !!document.querySelector('[data-web-update-done]'), openBtn: !!document.querySelector('[data-web-update-notes-open]'), lock: document.querySelector('.app-header') ? document.querySelector('.app-header').hasAttribute('inert') : false }))()`)
    check('关闭更新说明面板：弹层消失、页面解除 inert；确认条上的「更新说明」按钮还在（可重开）', notesClosed.notes === false && notesClosed.lock === false && notesClosed.openBtn === true, JSON.stringify(notesClosed))
    await p.click('[data-web-update-notes-open]'); await sleep(380)
    const notesAgain = await p.eval(`(() => ({ notes: !!document.querySelector('[data-web-update-notes-modal]'), title: (document.querySelector('[data-web-update-notes-title]') || {}).textContent || '' }))()`)
    check('确认条「更新说明：这次更新了什么？」→ 再次打开更新说明面板', notesAgain.notes === true && /更新说明/.test(notesAgain.title), JSON.stringify(notesAgain))
    await p.click('[data-web-update-notes-close]'); await sleep(300)
    await sleep(3300)
    const doneGone = await p.eval(`(() => ({ done: !!document.querySelector('[data-web-update-done]'), updateToast: !!document.querySelector('[data-web-update-toast]'), notes: !!document.querySelector('[data-web-update-notes-modal]') }))()`)
    // manual refresh of the same ?v= URL → no done toast, no splash (reloading flag was cleared)
    await p.cdp.send('Page.reload')
    await sleep(500)
    await p.waitFor(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`, 30000, 'board mounted after manual reload')
    await sleep(900)
    const manualReload = await p.eval(`(() => ({ done: !!document.querySelector('[data-web-update-done]'), updateToast: !!document.querySelector('[data-web-update-toast]'), notes: !!document.querySelector('[data-web-update-notes-modal]'), splash: !!document.querySelector('#boot-splash'), board: !!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]'), search: location.search }))()`)
    check('确认条约 2.8s 自动消失；手动刷新同一 ?v= URL 不再弹确认/不显示启动页/不再弹更新说明（reloading 标记已清）', doneGone.done === false && doneGone.updateToast === false && doneGone.notes === false && manualReload.done === false && manualReload.updateToast === false && manualReload.notes === false && manualReload.splash === false && manualReload.board === true && manualReload.search.includes('v=' + newer2), JSON.stringify({ doneGone, manualReload }))

    // 6) version.json 500 / 网络异常 → 不弹、不崩、不报错
    mode = 'error'; await trigger(); await sleep(1600)
    check('版本文件异常 (500): 静默忽略、不弹通知', (await toastState()) === null, 'toast should stay hidden')
  } finally {
    try { off() } catch { /* ignore */ }
    try { await p.cdp.send('Fetch.disable') } catch { /* ignore */ }
    try { await p.eval(`(() => { try { sessionStorage.removeItem('sudoku-board-web:update-dismissed:v1') } catch (e) {} return true })()`) } catch { /* ignore */ }
  }
})

loop('qa 产品实测回归：横屏/短屏棋盘不塌缩、更新条不压快捷行+44px、弹层锁焦点/Esc 保选区、导出状态可编辑、给定格键盘高亮、回看截断提示、导入错误上限', async (p, { check }) => {
  const metrics = (width, height, mobile = true) => p.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile })
  const desktop = () => p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  const boardRect = () => p.eval(`(() => { const b = document.querySelector('figure svg[data-sb-svg]'); const l = document.querySelector('[data-sb-web-left]'); const r = document.querySelector('[data-sb-web-right]'); if (!b || !l) return null; const br = b.getBoundingClientRect(); const lr = l.getBoundingClientRect(); const rr = r ? r.getBoundingClientRect() : null; return { bw: Math.round(br.width), bh: Math.round(br.height), left: { l: Math.round(lr.left), r: Math.round(lr.right), t: Math.round(lr.top), b: Math.round(lr.bottom) }, right: rr ? { l: Math.round(rr.left), r: Math.round(rr.right), t: Math.round(rr.top), b: Math.round(rr.bottom) } : null, sw: document.documentElement.scrollWidth, iw: window.innerWidth } })()`)
  try {
    // ---- P0: landscape phones no longer collapse the board ----
    await metrics(844, 390); await p.fresh(); await sleep(500)
    const land844 = await boardRect()
    check('P0 横屏 844×390: 棋盘不再塌缩（≥250px）', !!land844 && land844.bw >= 250 && land844.bh >= 250, JSON.stringify(land844))
    check('P0 横屏 844×390: 左棋盘 + 右工具两栏、无横向溢出', !!land844 && !!land844.right && land844.right.l >= land844.left.r - 2 && Math.abs(land844.right.t - land844.left.t) <= 24 && land844.sw <= land844.iw + 1, JSON.stringify(land844))
    await metrics(667, 375); await p.fresh(); await sleep(500)
    const land667 = await boardRect()
    check('P0 横屏 667×375: 棋盘 ≥240px 且两栏', !!land667 && land667.bw >= 240 && !!land667.right && land667.right.l >= land667.left.r - 2 && land667.sw <= land667.iw + 1, JSON.stringify(land667))
    // ---- short portrait: full-width board (no shrunken board that still scrolls) ----
    await metrics(375, 667); await p.fresh(); await sleep(500)
    const port375 = await boardRect()
    check('短竖屏 375×667: 棋盘用满宽度（≥330px）并自然滚动', !!port375 && port375.bw >= 330 && !!port375.right && port375.right.t >= port375.left.b - 2, JSON.stringify(port375))
    // ---- 320 header (续二十一 21:30 user: 手机端棋盘上方 icon/计时/选关卡/按钮 太杂乱): one quiet row ----
    await metrics(320, 568); await p.fresh(); await sleep(500)
    const hdr320 = await p.eval(`(() => { const q = (s, r = document) => r.querySelector(s); const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none' }; const rc = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } }; const hdr = q('.app-header'), brand = q('.brand'), timer = q('[data-web-timer]'), level = q('[data-web-puzzle-picker]'), rnd = q('[data-web-random-mobile]'), more = q('[data-web-more-open]'); const hidden = ['changelog-link', 'help-open', 'export-open', 'state-export-open', 'import-open', 'deploy-prompt-open'].map((c) => ({ c, vis: vis(q('.controls .' + c)) })); hidden.push({ c: 'gh-link', vis: vis(q('.controls .gh-link')) }); return { vw: innerWidth, sw: document.documentElement.scrollWidth, hdr: rc(hdr), brand: rc(brand), timer: rc(timer), level: rc(level), rnd: rc(rnd), more: rc(more), hidden, levelText: (level ? level.innerText : '').replace(/\\s+/g, ''), timerRow: timer ? (timer.closest('[data-web-timer-row]') || {}).getAttribute && timer.closest('[data-web-timer-row]').getAttribute('data-web-timer-row') : null, boardTop: (() => { const b = q('figure [data-sb-web-left]'); return b ? Math.round(b.getBoundingClientRect().top) : null })(), hdrInert: !!(hdr && hdr.hasAttribute('inert')) } })()`)
    check('320×568 手机顶栏（续二十二）：单行 44px 内只留 品牌+计时+关卡胶囊(宗师⑤)+更多(⋯)（随机图标已去掉）；桌面 7 个按钮（更新日志/说明/导出记录/导出状态/导入题目/复制部署 Prompt/GitHub）全部隐藏收进更多；每项都在 header 内且不溢出、互不重叠；棋盘紧贴顶栏（无第二行选关/按钮行）', !!hdr320.hdr && hdr320.hdr.h <= 48 && hdr320.sw <= hdr320.vw && hdr320.brand && hdr320.timer && hdr320.timerRow === 'brand' && hdr320.level && /宗师/.test(hdr320.levelText) && !hdr320.rnd && hdr320.more && hdr320.more.w >= 34 && hdr320.more.h >= 34 && hdr320.level.h >= 34 && hdr320.level.r <= hdr320.more.l - 1 && hdr320.more.r <= hdr320.vw - 8 && hdr320.timer.r <= hdr320.level.l - 1 && hdr320.timer.l >= hdr320.brand.r - 1 && Math.abs((hdr320.timer.t + hdr320.timer.b) / 2 - (hdr320.brand.t + hdr320.brand.b) / 2) <= 8 && hdr320.hidden.every((x) => x.vis === false) && hdr320.boardTop !== null && hdr320.boardTop <= hdr320.hdr.b + 14, JSON.stringify(hdr320))
    // 更多底部面板：8 项都可达（≥48px 行高、文字不截断）、sheet 贴底且在视口内、打开时页面 inert；点「使用说明」→ 打开说明弹层；Esc 关层并解除 inert
    await p.click('[data-web-more-open]'); await sleep(420)
    const moreM = await p.eval(`(() => { const q = (s) => document.querySelector(s); const m = q('[data-web-more-menu]'); if (!m) return null; const rc = (r) => ({ l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }); const items = [...m.querySelectorAll('[data-web-more-item]')].map((e) => ({ k: e.getAttribute('data-web-more-item'), t: e.innerText.replace(/\\s+/g, ' ').trim(), ...rc(e.getBoundingClientRect()), sw: e.scrollWidth, cw: e.clientWidth })); return { m: rc(m.getBoundingClientRect()), items, vw: innerWidth, vh: innerHeight, hdrInert: q('.app-header').hasAttribute('inert'), focused: document.activeElement === m } })()`)
    check('320 更多面板（底部 sheet）：8 项（说明/数独求解器/导出记录/导出状态/导入题目/复制部署 Prompt/更新日志/GitHub 仓库）全在视口内、行高 ≥48、文字不截断；sheet 贴底且不溢出；打开时 header inert 且焦点在面板', !!moreM && moreM.m.l >= 0 && moreM.m.r <= moreM.vw && moreM.m.b === moreM.vh && moreM.m.r - moreM.m.l <= moreM.vw && moreM.items.length === 8 && ['help', 'solver', 'export', 'state', 'import', 'deploy', 'changelog', 'github'].every((k) => moreM.items.some((x) => x.k === k)) && moreM.items.every((x) => x.h >= 48 && x.sw <= x.cw + 1 && x.l >= moreM.m.l && x.r <= moreM.m.r) && moreM.hdrInert === true && moreM.focused === true, JSON.stringify(moreM))
    await p.click('[data-web-more-item="help"]'); await sleep(520)
    const helpFromMore = await p.eval(`(() => ({ more: !!document.querySelector('[data-web-more-menu]'), help: !!document.querySelector('[data-web-help-modal]'), inert: document.querySelector('.app-header').hasAttribute('inert') }))()`)
    check('更多 → 点「使用说明与快捷键」：更多面板关闭、说明弹层打开；页面保持 inert', helpFromMore.more === false && helpFromMore.help === true && helpFromMore.inert === true, JSON.stringify(helpFromMore))
    await p.escape(); await sleep(320)
    const afterEsc1 = await p.eval(`(() => ({ more: !!document.querySelector('[data-web-more-menu]'), help: !!document.querySelector('[data-web-help-modal]'), inert: document.querySelector('.app-header').hasAttribute('inert') }))()`)
    check('Esc 关说明弹层：无残留弹层、header 解除 inert', afterEsc1.more === false && afterEsc1.help === false && afterEsc1.inert === false, JSON.stringify(afterEsc1))
    await p.click('[data-web-more-open]'); await sleep(360)
    await p.escape(); await sleep(300)
    const afterEsc2 = await p.eval(`(() => ({ more: !!document.querySelector('[data-web-more-menu]'), inert: document.querySelector('.app-header').hasAttribute('inert') }))()`)
    check('Esc 关「更多」面板：面板消失、header 解除 inert', afterEsc2.more === false && afterEsc2.inert === false, JSON.stringify(afterEsc2))
    // ---- P1: update toast on 390×844: compact bar, does not cover the quick-action row, buttons ≥44px ----
    await metrics(390, 844); await p.fresh(); await sleep(400)
    let toastMode = 'same'
    const localVer = await p.eval(`(document.querySelector('meta[name="sb-version"]') || {}).content || ''`)
    const onPaused = (params) => {
      const url = params?.request?.url || ''
      if (!/version\.json/.test(url)) { p.cdp.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {}); return }
      const body = JSON.stringify({ app: 'sudoku-board-web', version: toastMode === 'newer' ? localVer + '-qa-next' : localVer })
      p.cdp.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(body).toString('base64') }).catch(() => {})
    }
    const off = p.cdp.on('Fetch.requestPaused', onPaused)
    await p.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*version.json*', requestStage: 'Request' }] })
    try {
      toastMode = 'newer'
      await p.eval(`(window.dispatchEvent(new Event('online')), true)`)
      await p.waitFor(`!!document.querySelector('[data-web-update-toast]')`, 7000, 'toast on mobile')
      await sleep(500)
      const tg = await p.eval(`(() => { const t = document.querySelector('[data-web-update-toast]'); const q = document.querySelector('[data-sb-toolbar-info]'); const tr = t.getBoundingClientRect(); const qr = q ? q.getBoundingClientRect() : null; const bs = [...t.querySelectorAll('.sb-update-btn')].map((b) => { const r = b.getBoundingClientRect(); return { text: b.innerText.trim(), w: Math.round(r.width), h: Math.round(r.height) } }); return { top: Math.round(tr.top), bottom: Math.round(tr.bottom), left: Math.round(tr.left), right: Math.round(tr.right), h: Math.round(tr.height), qTop: qr ? Math.round(qr.top) : null, qBottom: qr ? Math.round(qr.bottom) : null, bs, iw: innerWidth, ih: innerHeight } })()`)
      check('P1 390×844 更新条: 单行紧凑（高 ≤72px）且不压快捷操作行', !!tg && tg.h <= 72 && tg.qBottom !== null && tg.top >= tg.qBottom - 2 && tg.left >= 0 && tg.right <= tg.iw && tg.bottom <= tg.ih, JSON.stringify(tg))
      check('P1 390×844 更新条: 稍后/立即刷新触控高度均 ≥44px', !!tg && tg.bs.length === 2 && tg.bs.every((b) => b.h >= 44) && tg.bs.some((b) => /立即刷新/.test(b.text)), JSON.stringify(tg && tg.bs))
      await p.click('[data-web-update-dismiss]'); await sleep(300)
      check('P1 390×844 更新条: 点「稍后」可关闭', (await p.eval(`!!document.querySelector('[data-web-update-toast]')`)) === false, 'toast should be gone')
    } finally {
      try { off() } catch { /* ignore */ }
      try { await p.cdp.send('Fetch.disable') } catch { /* ignore */ }
      try { await p.eval(`(() => { try { sessionStorage.removeItem('sudoku-board-web:update-dismissed:v1') } catch (e) {} return true })()`) } catch { /* ignore */ }
    }
    // ---- back to desktop for interaction regressions ----
    await desktop(); await p.fresh(); await sleep(350)

    // ---- P1 Q4: keyboard 1–9 on a given-only selection falls back to highlight (same as clicking the digit) ----
    const base = (await p.exportState()).state
    await p.tab('digit') // default tool is 高亮; the keyboard fallback is about 填数/候选 with a given-only selection
    await p.cell('r1c4') // given 4 → clicking a filled cell switches highlight to 4
    await sleep(220)
    const beforeKey = await p.exportState()
    await p.key('3'); await sleep(260)
    const afterKey = await p.eval(`(() => ({ p3: document.querySelector('[data-sb-option="digit:3"]')?.getAttribute('aria-pressed'), hcells: document.querySelectorAll('[data-sb-highlight-cell]').length }))()`)
    const afterKeyState = await p.exportState()
    check('Q4 给定格 + 键盘 3: 切高亮到 3（按钮按下态 + 盘面高亮格），不改盘面/时间轴', afterKey.p3 === 'true' && afterKey.hcells > 0 && afterKeyState.state.stateId === beforeKey.state.stateId && afterKeyState.state.stateId === base.stateId, JSON.stringify({ p3: afterKey.p3, hcells: afterKey.hcells, same: afterKeyState.state.stateId === base.stateId }))
    // P2-4: selecting an empty cell keeps the highlight → note row names the active highlight number
    await p.cell('r2c1'); await sleep(240)
    const noteCue = await p.feedbackText()
    check('P2-4 填数选空格: 备注说明「盘面仍高亮数字 3」', /仍高亮数字 3/.test(noteCue), JSON.stringify(noteCue.slice(0, 120)))

    // ---- P1 Q1: 导出状态 textarea is editable & copy uses the edited text ----
    await p.eval(`(() => { window.__qaCopied = ''; try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__qaCopied = t } } }) } catch (e) {} return true })()`)
    await p.click('[data-web-state-open]')
    await p.waitFor(`!!document.querySelector('[data-web-state-text]')`, 4000, 'state modal')
    await sleep(120)
    const editable = await p.eval(`(() => { const t = document.querySelector('[data-web-state-text]'); return { ro: t.readOnly, len: t.value.length, head: t.value.slice(0, 12) } })()`)
    check('Q1 导出状态: 文本框可编辑（不再 readOnly）', editable.ro === false && editable.len > 200, JSON.stringify(editable))
    await p.click('[data-web-state-text]')
    await p.eval(`(() => { const t = document.querySelector('[data-web-state-text]'); t.focus(); t.setSelectionRange(0, 0); return true })()`)
    await p.cdp.send('Input.insertText', { text: '想请教：卡在哪一步？\n\n' })
    await sleep(200)
    const typed = await p.eval(`document.querySelector('[data-web-state-text]').value.slice(0, 30)`)
    await p.click('[data-web-state-copy]'); await sleep(320)
    const copied = await p.eval(`(() => ({ text: window.__qaCopied || '', btn: (document.querySelector('[data-web-state-copy]') || {}).innerText || '' }))()`)
    check('Q1 导出状态: 改首句后「复制给助手」复制的是改后的文本（含原状态正文）', /^想请教：卡在哪一步？/.test(typed) && /^想请教：卡在哪一步？/.test(copied.text) && copied.text.includes('## 题目状态') && copied.text.includes('sudoku-board/web-state@1'), JSON.stringify({ typed, copiedHead: copied.text.slice(0, 24), btn: copied.btn }))
    await p.escape(); await sleep(220)

    // ---- P1 Q2/Q8/Q9: modal inert + focus + Esc keeps selection; Tab/Enter can't open a hidden modal; help 知道了 visible ----
    await p.fresh(); await sleep(300)
    await p.quick('multi'); await sleep(160) // multi-selection persists across outside clicks (plain single selection clears by design)
    await p.cell('r2c1'); await p.cell('r2c2'); await sleep(220)
    const selBeforeModal = (await p.dom()).selection
    await p.click('[data-web-help-open]')
    await p.waitFor(`!!document.querySelector('[data-web-help-modal]')`, 4000, 'help modal')
    await sleep(220)
    const helpState = await p.eval(`(() => { const m = document.querySelector('[data-web-help-modal]'); const kb = [...m.querySelectorAll('button')].find((b) => /知道了/.test(b.textContent)); const kr = kb ? kb.getBoundingClientRect() : null; return { headerInert: document.querySelector('.app-header').hasAttribute('inert'), mainInert: document.querySelector('main').hasAttribute('inert'), focusIn: !!document.activeElement && !!document.activeElement.closest('[data-web-help-modal]'), knowTop: kr ? Math.round(kr.top) : null, knowBottom: kr ? Math.round(kr.bottom) : null, vh: innerHeight } })()`)
    check('Q2 说明弹窗: 背景 header/main inert，焦点进入弹窗', helpState.headerInert && helpState.mainInert && helpState.focusIn, JSON.stringify(helpState))
    check('Q9 说明弹窗: 「知道了」在 1280×900 视口内可见', helpState.knowTop !== null && helpState.knowBottom <= helpState.vh && helpState.knowTop >= 0, JSON.stringify({ top: helpState.knowTop, bottom: helpState.knowBottom, vh: helpState.vh }))
    // real Tab key: focus must stay inside the dialog (inert background cannot receive it)
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 })
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 })
    await sleep(220)
    const tabFocus = await p.eval(`(() => ({ inModal: !!(document.activeElement && document.activeElement.closest('[data-web-help-modal]')), tag: document.activeElement ? document.activeElement.tagName : null, label: document.activeElement ? (document.activeElement.getAttribute('aria-label') || document.activeElement.innerText || '').slice(0, 12) : '' }))()`)
    check('Q2 说明弹窗: 真实 Tab 后焦点仍在弹窗内（不会跑到背后顶栏）', tabFocus.inModal === true, JSON.stringify(tabFocus))
    // real click where the header's 导入题目 button sits: the modal backdrop / inert page swallows it → no hidden import dialog
    await p.click('[data-web-import-open]', { allowDisabled: true })
    await sleep(320)
    const afterBehindClick = await p.eval(`(() => ({ importOpen: !!document.querySelector('[data-web-import-modal]'), helpOpen: !!document.querySelector('[data-web-help-modal]') }))()`)
    check('Q2 说明弹窗: 点背后「导入题目」位置不会在背后打开导入弹窗', afterBehindClick.importOpen === false, JSON.stringify(afterBehindClick))
    if (afterBehindClick.helpOpen === false) { await p.click('[data-web-help-open]'); await p.waitFor(`!!document.querySelector('[data-web-help-modal]')`, 4000, 'help modal 2'); await sleep(180) }
    await p.escape(); await sleep(280)
    const afterEsc = await p.dom()
    const helpClosed = await p.eval(`!document.querySelector('[data-web-help-modal]')`)
    check('Q8 弹窗内 Esc: 只关弹窗、保留多选选区（不清选区/不改多选）', helpClosed === true && selBeforeModal.length === 2 && JSON.stringify(afterEsc.selection) === JSON.stringify(selBeforeModal) && afterEsc.multi === true, JSON.stringify({ closed: helpClosed, before: selBeforeModal, after: afterEsc.selection, multi: afterEsc.multi }))

    // ---- P2 Q5: long import error lists are capped (first 8 + summary), buttons stay on screen ----
    await p.fresh(); await sleep(280)
    await p.click('[data-web-import-open]'); await p.waitFor(`!!document.querySelector('[data-web-import-textarea]')`, 4000, 'import modal'); await sleep(140)
    await p.setInputValue('[data-web-import-textarea]', '1'.repeat(500))
    await sleep(160)
    await p.click('[data-web-import-submit]'); await sleep(420)
    const impErr = await p.eval(`(() => { const box = document.querySelector('[data-web-import-errors]'); if (!box) return null; const rows = [...box.children].map((c) => c.textContent); const btn = document.querySelector('[data-web-import-submit]'); const br = btn ? btn.getBoundingClientRect() : null; return { rows: rows.length, more: rows.some((t) => /还有 \\d+ 条错误/.test(t)), textLen: box.textContent.length, btnBottom: br ? Math.round(br.bottom) : null, vh: innerHeight } })()`)
    check('Q5 导入错误: 只列前 8 条 + 「还有 N 条」摘要（不再 216 条错误墙），载入按钮仍在视口内', !!impErr && impErr.rows <= 9 && impErr.more && impErr.textLen < 1600 && impErr.btnBottom !== null && impErr.btnBottom <= impErr.vh, JSON.stringify(impErr))
    await p.escape(); await sleep(220)

    // ---- P2 Q7: new op after look-back replaces the stale "future retained" feedback ----
    await p.fresh(); await sleep(280)
    const b2 = (await p.exportState()).state
    const [c1, c2] = S.emptyCells(b2).slice(0, 2)
    const d1 = S.legalDigits(b2, c1)[0]
    await p.tab('digit'); await p.cell(c1); await p.opt('digit:' + d1); await sleep(200)
    const mid = (await p.exportState()).state
    const d2 = S.legalDigits(mid, c2)[0]
    await p.cell(c2); await p.opt('digit:' + d2); await sleep(220)
    await p.click(`[data-sb-history-block="1"]`); await sleep(300)
    const backFb = await p.feedbackText()
    await p.cell(c2); await p.opt('digit:' + d2); await sleep(320)
    const trFb = await p.feedbackText()
    const trDom = await p.dom()
    check('Q7 回看后新操作: 旧「保留为灰色」提示被「已丢弃后面的 N 个后续节点」替换', /保留为灰色/.test(backFb) && /已丢弃后面的 1 个后续节点/.test(trFb) && !/保留为灰色/.test(trFb) && trDom.history.futureCount === 0, JSON.stringify({ back: backFb.slice(0, 40), after: trFb.slice(0, 60), future: trDom.history.futureCount }))
  } finally {
    try { await desktop() } catch { /* ignore */ }
    try { await p.eval(`(() => { try { sessionStorage.removeItem('sudoku-board-web:update-dismissed:v1') } catch (e) {} return true })()`) } catch { /* ignore */ }
    try { await p.fresh(); await sleep(200) } catch { /* ignore */ }
  }
})

loop('picker 选关/随机/做过：切题→编辑→做过标记/筛选→随机→刷新保持', async (p, { check }) => {
  await p.fresh()
  await p.click('[data-web-puzzle-picker]')
  await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal')
  const cards = await p.eval(`document.querySelectorAll('[data-web-picker-card]').length`)
  check('选关: picker opens with 70 builtin cards', cards === 70, JSON.stringify({ cards }))
  const extraIds = await p.eval(`[...document.querySelectorAll('[data-web-picker-card]')].map((c) => c.getAttribute('data-puzzle-id')).filter((id) => /^Nx(5[6-9]|6[0-9]|7[0-9]|8[0-9]|9[0-5])$/.test(id))`)
  const expectedExtraIds = ['Nx56', 'Nx57', 'Nx58', 'Nx59', 'Nx60', 'Nx61', 'Nx62', 'Nx63', 'Nx64', 'Nx65', 'Nx66', 'Nx67', 'Nx68', 'Nx69', 'Nx70', 'Nx71', 'Nx72', 'Nx73', 'Nx74', 'Nx75', 'Nx76', 'Nx77', 'Nx78', 'Nx79', 'Nx80', 'Nx81', 'Nx82', 'Nx83', 'Nx84', 'Nx85', 'Nx86', 'Nx87', 'Nx88', 'Nx89', 'Nx90', 'Nx91', 'Nx92', 'Nx93', 'Nx94', 'Nx95']
  check('选关: 硬核第二/三/四/五弹 40 cards Nx56–Nx95 present', JSON.stringify(extraIds) === JSON.stringify(expectedExtraIds), JSON.stringify(extraIds))
  // 先载入第二弹首题 Nx56：应只含 24 给定（题面/机制与原 30 题走同一条加载路径）
  await p.click('[data-puzzle-id="Nx56"]')
  await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed')
  await p.waitBoard(); await sleep(300)
  const nx56 = (await p.exportState()).state
  check('选关: Nx56 loads 24 givens (second batch)', nx56.puzzle === 'Nx56' && Object.keys(nx56.values).length === 24 && Object.keys(nx56.candidates || {}).length === 0, JSON.stringify({ puzzle: nx56.puzzle, values: Object.keys(nx56.values).length }))
  // 续三十三：硬核第三弹 Nx66–Nx75（7 道有趣逻辑 + 3 道 7+ 示例）——选 Nx75（9.9 回溯、25 给定、硬核练习 ㉚）走同一加载路径
  await p.click('[data-web-puzzle-picker]')
  await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal for Nx75')
  await p.click('[data-puzzle-id="Nx75"]')
  await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed Nx75')
  await p.waitBoard(); await sleep(300)
  const nx75 = (await p.exportState()).state
  const nx75Title = await p.eval(`(() => { const t = document.querySelector('[data-web-puzzle-picker]'); const ti = document.querySelector('[data-puzzle-title]'); return (ti || {}).textContent || '' })()`)
  check('续三十三 硬核第三弹 Nx75 载入：25 给定、标题硬核练习 ㉚（9.9 回溯示例）', nx75.puzzle === 'Nx75' && Object.keys(nx75.values).length === 25 && Object.keys(nx75.candidates || {}).length === 0, JSON.stringify({ puzzle: nx75.puzzle, values: Object.keys(nx75.values).length }))
  // 续四十八：硬核第四弹 Nx76–Nx85（10 道纯逻辑有趣硬核）——选最硬的 Nx85（体验 9.2、24 给定、硬核练习 ㊵）走同一加载路径
  await p.click('[data-web-puzzle-picker]')
  await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal for Nx85')
  await p.click('[data-puzzle-id="Nx85"]')
  await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed Nx85')
  await p.waitBoard(); await sleep(300)
  const nx85 = (await p.exportState()).state
  const nx85Title = await p.eval(`(() => { const b = document.querySelector('[data-web-puzzle-picker]'); return b ? ((b.getAttribute('aria-label') || '') + ' | ' + b.textContent) : '' })()`)
  check('续四十八 硬核第四弹 Nx85 载入：24 给定、顶部标签「硬核 ㊵ · Nx85 · 24 给定」（体验 9.2 纯逻辑）', nx85.puzzle === 'Nx85' && Object.keys(nx85.values).length === 24 && Object.keys(nx85.candidates || {}).length === 0 && /硬核 ㊵/.test(nx85Title) && /Nx85 · 24 给定/.test(nx85Title), JSON.stringify({ puzzle: nx85.puzzle, values: Object.keys(nx85.values).length, title: nx85Title.slice(0, 90) }))
  // 续五十一：硬核第五弹 Nx86–Nx95（10 道纯逻辑高难有趣硬核）——选最易入口 Nx86（SE 6.8 / 体验 8.4、25 给定、硬核练习 ㊶）与最硬 Nx95（SE 7.0 / 体验 9.5、25 给定、硬核练习 ㊿）走同一加载路径
  await p.click('[data-web-puzzle-picker]')
  await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal for Nx86')
  await p.click('[data-puzzle-id="Nx86"]')
  await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed Nx86')
  await p.waitBoard(); await sleep(300)
  const nx86 = (await p.exportState()).state
  const nx86Title = await p.eval(`(() => { const b = document.querySelector('[data-web-puzzle-picker]'); return b ? ((b.getAttribute('aria-label') || '') + ' | ' + b.textContent) : '' })()`)
  check('续五十一 硬核第五弹 Nx86 载入：25 给定、顶部标签「硬核 ㊶ · Nx86 · 25 给定」（SE 6.8 / 体验 8.4 入口）', nx86.puzzle === 'Nx86' && Object.keys(nx86.values).length === 25 && Object.keys(nx86.candidates || {}).length === 0 && /硬核 ㊶/.test(nx86Title) && /Nx86 · 25 给定/.test(nx86Title), JSON.stringify({ puzzle: nx86.puzzle, values: Object.keys(nx86.values).length, title: nx86Title.slice(0, 90) }))
  await p.click('[data-web-puzzle-picker]')
  await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal for Nx95')
  await p.click('[data-puzzle-id="Nx95"]')
  await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed Nx95')
  await p.waitBoard(); await sleep(300)
  const nx95 = (await p.exportState()).state
  const nx95Title = await p.eval(`(() => { const b = document.querySelector('[data-web-puzzle-picker]'); return b ? ((b.getAttribute('aria-label') || '') + ' | ' + b.textContent) : '' })()`)
  check('续五十一 硬核第五弹 Nx95 载入：25 给定、顶部标签「硬核 ㊿ · Nx95 · 25 给定」（SE 7.0 / 体验 9.5 最硬 Boss）', nx95.puzzle === 'Nx95' && Object.keys(nx95.values).length === 25 && Object.keys(nx95.candidates || {}).length === 0 && /硬核 ㊿/.test(nx95Title) && /Nx95 · 25 给定/.test(nx95Title), JSON.stringify({ puzzle: nx95.puzzle, values: Object.keys(nx95.values).length, title: nx95Title.slice(0, 90) }))
  await p.click('[data-web-puzzle-picker]')
  await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal after Nx56')
  await p.click('[data-puzzle-id="Nx26"]')
  await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed')
  await p.waitBoard(); await sleep(300)
  const cur = (await p.exportState()).state
  check('选关: active puzzle switches to Nx26 (tag/puzzleInfo)', /Nx26/.test(JSON.stringify(cur.puzzleInfo || {})) && cur.puzzle === 'Nx26', JSON.stringify({ puzzle: cur.puzzle, info: cur.puzzleInfo && cur.puzzleInfo.id }))
  // edit Nx26 → progress marked; picker shows 做过 + filter
  const cell = S.emptyCells(cur)[0]
  const d = S.legalDigits(cur, cell)[0]
  await p.tab('digit'); await p.cell(cell); await p.opt('digit:' + d); await sleep(180)
  await p.click('[data-web-puzzle-picker]')
  await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal 2')
  const attempted = await p.eval(`(() => { const c = document.querySelector('[data-web-picker-card][data-puzzle-id="Nx26"]'); return c ? { attempted: c.getAttribute('data-attempted'), filled: c.getAttribute('data-progress-filled'), flag: /做过/.test(c.textContent) } : null })()`)
  check('做过: Nx26 card marked 做过 with filled count', !!attempted && attempted.attempted === 'true' && attempted.flag === true && Number(attempted.filled) >= 1, JSON.stringify(attempted))
  await p.click('[data-web-picker-filter="做过"]'); await sleep(200)
  const filtered = await p.eval(`[...document.querySelectorAll('[data-web-picker-card]')].map((c) => c.getAttribute('data-puzzle-id'))`)
  check('做过 筛选: only attempted puzzles listed (Nx26)', JSON.stringify(filtered) === JSON.stringify(['Nx26']), JSON.stringify(filtered))
  // 续二十二 (22:47 user「把随机一道题去掉吧，我不小心点到了很烦，没办法恢复」): no random anywhere
  const noRandom = await p.eval(`({ pickerRandom: !!document.querySelector('[data-web-picker-random]'), headerRandom: !!document.querySelector('[data-web-random]'), mobileRandom: !!document.querySelector('[data-web-random-mobile]') })`)
  check('续二十二 去掉随机一题：选关面板 / 桌面顶栏 / 手机顶栏都没有随机按钮（不再误点换题丢进度）', !noRandom.pickerRandom && !noRandom.headerRandom && !noRandom.mobileRandom, JSON.stringify(noRandom))
  await p.escape(); await sleep(320)
  // refresh: active puzzle + Nx26 progress persist
  await p.reload()
  const afterReload = (await p.exportState()).state
  const dom = await p.dom()
  check('refresh: active puzzle (Nx26) persists; Nx26 做过 progress kept', afterReload.puzzle === 'Nx26' && dom.progress['Nx26'] && dom.progress['Nx26'].edited === true, JSON.stringify({ puzzle: afterReload.puzzle, progress: dom.progress }))

  // ---- 续二十九（2026-12-29 13:03 用户「选题卡片请展开的时候停在那个当前正在做的卡片这一块，现在我要往下滑很多」） ----
  const pickerGeo = () => p.eval(`(() => { const sc = document.querySelector('[data-web-picker-scroll]'); if (!sc) return null; const sel = document.querySelector('[data-web-picker-card][aria-current="true"]'); const next = document.querySelector('[data-web-picker-card][data-puzzle-id="Nx58"]'); const rr = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), h: Math.round(b.height) } }; const s = rr(sc), sr = rr(sel), nr = rr(next); return { id: sel && sel.getAttribute('data-puzzle-id'), scrollTop: Math.round(sc.scrollTop), max: Math.round(sc.scrollHeight - sc.clientHeight), sc: s, sel: sr, next: nr, centerDiff: sr ? Math.round((sr.t + sr.b) / 2 - (s.t + s.b) / 2) : null, nextVisible: !!(nr && s && nr.t < s.b && nr.b > s.t), selVisible: !!(sr && s && sr.t >= s.t - 2 && sr.b <= s.b + 2), vw: innerWidth, scrollW: document.documentElement.scrollWidth } })()`)
  const centered = (g) => !!g && g.scrollTop > 0 && Math.abs(g.centerDiff) <= 30 && g.selVisible === true && g.nextVisible === true
  // ---- 续三十一（2026-12-29 14:21 用户选 SE 评分）：选关卡片显示 SE 参考分（1.0–11.9，自算非官方） ----
  await p.click('[data-web-puzzle-picker]'); await sleep(420)
  const seCards = await p.eval(`(() => { const cards = [...document.querySelectorAll('[data-web-picker-card]')].map((e) => ({ id: e.getAttribute('data-puzzle-id'), se: ((e.querySelector('[data-web-picker-rating]') || {}).textContent || '').trim(), ux: ((e.querySelector('[data-web-picker-rating-ux]') || {}).textContent || '').trim(), aria: e.getAttribute('aria-label') || '', title: ((e.querySelector('[data-web-picker-rating]') || {}).title || ''), uxTitle: ((e.querySelector('[data-web-picker-rating-ux]') || {}).title || '') })); const hint = (document.querySelector('.picker-foot-hint') || {}).textContent || ''; return { cards, hint }; })()`)
  const seMap = Object.fromEntries(seCards.cards.map((c) => [c.id, c.se]))
  const uxMap = Object.fromEntries(seCards.cards.map((c) => [c.id, c.ux]))
  // 续三十九：WXYZ 权重 4.6→6.4（SudokuWiki Diabolical / 数道场 关卡9 紫带；高于简单着色 5.0、低于 AIC 7.0）后，
  // Nx57=6.4（用 WXYZ）、Nx36=5.4（改由带鳍三剑鱼解出）、Nx66=6.5（用 WXYZ）；Nx25/Nx72/Nx73–75 不变。
  check('续三十一+三十三+三十九+四十八+五十一 选关卡片显示 SE 技巧共识分：70 张卡都有「SE x.x」（Nx57=SE 6.4、Nx36=SE 5.4、Nx25=SE 6.5；第三弹 Nx66=6.5、Nx72=6.8、Nx73/74=8.5、Nx75=9.9；第四弹 Nx76=5.4、Nx77=5.4、Nx78=6.1、Nx79=6.4、Nx80=6.5、Nx81=6.5、Nx82=6.6、Nx83/84/85=6.8；第五弹 Nx86–Nx91=6.8、Nx92=6.9、Nx93/Nx95=7.0、Nx94=7.1）；aria 带「SE 参考 6.4」；底部说明写明自算/非官方', seCards.cards.length === 70 && seCards.cards.every((c) => /^SE \d+\.\d$/.test(c.se)) && seMap.Nx57 === 'SE 6.4' && seMap.Nx36 === 'SE 5.4' && seMap.Nx25 === 'SE 6.5' && seMap.Nx66 === 'SE 6.5' && seMap.Nx72 === 'SE 6.8' && seMap.Nx73 === 'SE 8.5' && seMap.Nx74 === 'SE 8.5' && seMap.Nx75 === 'SE 9.9' && seMap.Nx76 === 'SE 5.4' && seMap.Nx77 === 'SE 5.4' && seMap.Nx78 === 'SE 6.1' && seMap.Nx79 === 'SE 6.4' && seMap.Nx80 === 'SE 6.5' && seMap.Nx81 === 'SE 6.5' && seMap.Nx82 === 'SE 6.6' && seMap.Nx83 === 'SE 6.8' && seMap.Nx84 === 'SE 6.8' && seMap.Nx85 === 'SE 6.8' && seMap.Nx86 === 'SE 6.8' && seMap.Nx87 === 'SE 6.8' && seMap.Nx88 === 'SE 6.8' && seMap.Nx89 === 'SE 6.8' && seMap.Nx90 === 'SE 6.8' && seMap.Nx91 === 'SE 6.8' && seMap.Nx92 === 'SE 6.9' && seMap.Nx93 === 'SE 7.0' && seMap.Nx94 === 'SE 7.1' && seMap.Nx95 === 'SE 7.0' && seCards.cards.find((c) => c.id === 'Nx57').aria.includes('SE 参考 6.4') && seCards.cards.find((c) => c.id === 'Nx94').aria.includes('SE 参考 7.1') && /技巧共识分/.test(seCards.hint) && /非官方/.test(seCards.hint), JSON.stringify({ n: seCards.cards.length, nx57: seMap.Nx57, nx36: seMap.Nx36, nx25: seMap.Nx25, nx66: seMap.Nx66, nx72: seMap.Nx72, nx73: seMap.Nx73, nx75: seMap.Nx75, nx76: seMap.Nx76, nx85: seMap.Nx85, nx86: seMap.Nx86, nx94: seMap.Nx94, nx95: seMap.Nx95, hint: seCards.hint.slice(0, 60) }))
  // 续四十三（14:02 用户「多找点共识…现有评分完全不考虑用户体验」）：选关卡片同时显示「体验 x.x」= 技巧共识 + 体验负担（卡点/工作量/扫描/找牌成本）
  check('续四十三+四十八+五十一 选关卡片同时显示「体验 x.x」体验参考分（70 张都有；Nx57=8.2、Nx66=8.7、Nx72=9.2、Nx25=7.7、Nx36=6.3、Nx73=10.7、Nx74=10.6、Nx75=11.9；第四弹 Nx76=6.5、Nx77=6.7、Nx78=7.2、Nx79=7.8、Nx80=8.1、Nx81=8.7、Nx82=8.7、Nx83=9.1、Nx84=9.1、Nx85=9.2 由易到难；第五弹 Nx86=8.4、Nx87=8.6、Nx88=8.9、Nx89/90/91=9.2、Nx92/93/94=9.4、Nx95=9.5 由易到难；WXYZ 题体验分高于其技巧共识分）；aria 带「体验参考 8.2」；标题写明技巧共识+体验负担；底部说明写明体验参考分/自算非官方', seCards.cards.length === 70 && seCards.cards.every((c) => /^体验 \d+\.\d$/.test(c.ux)) && uxMap.Nx57 === '体验 8.2' && uxMap.Nx66 === '体验 8.7' && uxMap.Nx72 === '体验 9.2' && uxMap.Nx25 === '体验 7.7' && uxMap.Nx36 === '体验 6.3' && uxMap.Nx73 === '体验 10.7' && uxMap.Nx74 === '体验 10.6' && uxMap.Nx75 === '体验 11.9' && uxMap.Nx76 === '体验 6.5' && uxMap.Nx77 === '体验 6.7' && uxMap.Nx78 === '体验 7.2' && uxMap.Nx79 === '体验 7.8' && uxMap.Nx80 === '体验 8.1' && uxMap.Nx81 === '体验 8.7' && uxMap.Nx82 === '体验 8.7' && uxMap.Nx83 === '体验 9.1' && uxMap.Nx84 === '体验 9.1' && uxMap.Nx85 === '体验 9.2' && uxMap.Nx86 === '体验 8.4' && uxMap.Nx87 === '体验 8.6' && uxMap.Nx88 === '体验 8.9' && uxMap.Nx89 === '体验 9.2' && uxMap.Nx90 === '体验 9.2' && uxMap.Nx91 === '体验 9.2' && uxMap.Nx92 === '体验 9.4' && uxMap.Nx93 === '体验 9.4' && uxMap.Nx94 === '体验 9.4' && uxMap.Nx95 === '体验 9.5' && seCards.cards.find((c) => c.id === 'Nx57').aria.includes('体验参考 8.2') && seCards.cards.find((c) => c.id === 'Nx95').aria.includes('体验参考 9.5') && /技巧共识 6\.4 \+ 体验负担 1\.8/.test(seCards.cards.find((c) => c.id === 'Nx57').uxTitle) && /体验参考分/.test(seCards.hint) && /体验负担|卡点/.test(seCards.hint) && /非官方/.test(seCards.hint), JSON.stringify({ nx57: uxMap.Nx57, nx66: uxMap.Nx66, nx72: uxMap.Nx72, nx25: uxMap.Nx25, nx36: uxMap.Nx36, nx73: uxMap.Nx73, nx75: uxMap.Nx75, nx76: uxMap.Nx76, nx85: uxMap.Nx85, nx86: uxMap.Nx86, nx94: uxMap.Nx94, nx95: uxMap.Nx95, title: seCards.cards.find((c) => c.id === 'Nx57').uxTitle }))
  const seTip = seCards.cards.find((c) => c.id === 'Nx36').title
  await p.escape(); await sleep(300)
  // choose a low-in-list puzzle (Nx57 硬核 ⑫) — picker starts at top, click scrolls into view
  await p.click('[data-web-puzzle-picker]'); await sleep(420)
  await p.click('[data-puzzle-id="Nx57"]'); await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed Nx57'); await p.waitBoard(); await sleep(320)
  await p.click('[data-web-puzzle-picker]'); await sleep(560)
  let g = await pickerGeo()
  check('续二十九 选关打开即停在当前卡片：当前题 Nx57（硬核⑫，列表靠下）→ 打开选关自动滚到当前卡（scrollTop>0）、当前卡居中（|中心差|≤30px）、下一题 Nx58 可见（不用往下滑很多）', g && g.id === 'Nx57' && centered(g), JSON.stringify(g))
  // manual scroll to top, close, reopen → re-centers on current card
  await p.eval(`(() => { const sc = document.querySelector('[data-web-picker-scroll]'); sc.scrollTop = 0; return true })()`); await sleep(140)
  await p.escape(); await sleep(340)
  await p.click('[data-web-puzzle-picker]'); await sleep(560)
  g = await pickerGeo()
  check('续二十九 手动滚到顶后关闭再开：仍自动回到当前卡（居中、Nx58 可见）', g && g.id === 'Nx57' && centered(g), JSON.stringify(g))
  // filter 硬核 → current still centered; filter 宗师 (current absent) → back to top; filter 全部 → re-center current
  await p.click('[data-web-picker-filter="硬核"]'); await sleep(420)
  const hardIds = await p.eval(`[...document.querySelectorAll('[data-web-picker-card]')].map((c) => c.getAttribute('data-puzzle-id'))`)
  check('续五十一 筛「硬核」= 50 张（Nx46–Nx95，含第三弹 Nx66–Nx75、第四弹 Nx76–Nx85 与第五弹 Nx86–Nx95），Nx57 仍在其中', hardIds.length === 50 && hardIds.includes('Nx46') && hardIds.includes('Nx57') && hardIds.includes('Nx66') && hardIds.includes('Nx75') && hardIds.includes('Nx76') && hardIds.includes('Nx80') && hardIds.includes('Nx85') && hardIds.includes('Nx86') && hardIds.includes('Nx94') && hardIds.includes('Nx95'), JSON.stringify({ n: hardIds.length, first: hardIds[0], last: hardIds[hardIds.length - 1] }))
  g = await pickerGeo()
  check('续二十九 筛到「硬核」（含当前 Nx57）：仍停在当前卡（居中、Nx58 可见）', g && g.id === 'Nx57' && centered(g), JSON.stringify(g))
  await p.click('[data-web-picker-filter="宗师"]'); await sleep(420); g = await pickerGeo()
  check('续二十九 筛到「宗师」（当前 Nx57 不在结果里）：回到列表顶部（scrollTop=0、无选中卡）', g && g.id === null && g.scrollTop === 0, JSON.stringify(g))
  await p.click('[data-web-picker-filter="all"]'); await sleep(460); g = await pickerGeo()
  check('续二十九 切回「全部」：重新停在当前卡（居中、Nx58 可见）', g && g.id === 'Nx57' && centered(g), JSON.stringify(g))
  await p.escape(); await sleep(300)
  // mobile 390×844: same centering, no horizontal overflow
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(380)
  await p.click('[data-web-puzzle-picker]'); await sleep(660); g = await pickerGeo()
  check('续二十九 手机 390×844 选关同样停在当前卡（居中、下一题可见、无横向溢出）', g && g.id === 'Nx57' && centered(g) && g.scrollW <= g.vw, JSON.stringify(g))
  await p.escape(); await sleep(300)
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(180)
})


loop('hlsw 高亮切换交互矩阵（真实鼠标）：各工具点已填格开/关/切换、点空无候选格（链/候选色/双色都=选中该格+高亮保持，续十七统一）、棋盘空白边距保持（三字符工具）、候选点击不误切、多选（选中/未选中两态统一蓝；点已填格也直接选中）/修饰键纯选择、不改盘面/时间轴', async (p, { check }) => {
  const HL_TOOLS = ['highlight', 'digit', 'candidate', 'color', 'link', 'two', 'candcolor']
  const GLYPH = new Set(['link', 'two', 'candcolor'])
  const hlIs = (dom, d) => dom.hl.values.length > 0 && dom.hl.values.every((x) => x.endsWith(':' + d)) && dom.hl.values.some((x) => x.startsWith('r1c4:'))
  const noHl = (dom) => dom.hl.values.length === 0 && dom.hl.rings === 0
  const fb = async () => p.feedbackText()
  await p.fresh()
  const baseId = (await p.exportState()).state.stateId
  for (const tool of HL_TOOLS) {
    const glyph = GLYPH.has(tool)
    await p.fresh()
    await p.tab(tool)
    await p.cell('r1c4'); await sleep(140)
    let d = await p.dom()
    check(`[${tool}] 点已填格 r1c4(4) → 高亮 4`, hlIs(d, 4), JSON.stringify(d.hl.values.slice(0, 4)))
    check(`[${tool}] 点已填格不改盘面/时间轴（steps=0）`, d.history.steps === 0 && Object.keys(d.values).length === 24, JSON.stringify({ steps: d.history.steps }))
    await p.cell('r1c4'); await sleep(150)
    d = await p.dom(); let t = await fb()
    check(`[${tool}] 再点同一已填格 → 取消高亮（亮/灭切换，不再卡住）`, noHl(d), JSON.stringify({ hl: d.hl.values }))
    if (tool !== 'highlight') check(`[${tool}] 取消高亮有文字反馈（已取消高亮）`, /已取消高亮/.test(t), JSON.stringify(t.slice(0, 52)))
    await p.cell('r1c4'); await sleep(140)
    d = await p.dom(); t = await fb()
    check(`[${tool}] 第三次点同一格 → 重新高亮 4`, hlIs(d, 4), JSON.stringify(d.hl.values.slice(0, 3)))
    await p.cell('r3c3'); await sleep(150)
    d = await p.dom()
    check(`[${tool}] 点另一已填格 r3c3(5) → 高亮切到 5`, d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':5')) && d.hl.values.some((x) => x.startsWith('r3c3:')), JSON.stringify(d.hl.values.slice(0, 3)))
    await p.cell('r1c4'); await sleep(140)
    d = await p.dom()
    check(`[${tool}] 再点 r1c4(4) → 高亮切回 4`, hlIs(d, 4), JSON.stringify(d.hl.values.slice(0, 3)))
    await p.cell('r2c1'); await sleep(160)
    d = await p.dom(); t = await fb()
    if (glyph) {
      // 2026-12-27 晚（续六，双色）→ 2026-12-28 下午（续十四，双色点空=选中该格）→ 续十七
      // (17:35–17:37 user: 链点候选框空白「高亮数字直接没了」+「我点空白处，应该是选中该格子才对」):
      // 链 / 双色 / 候选色统一：点空无候选格 = 正常选中该格（蓝），高亮保持 4（sticky，不取消）；
      // 选区由 r1c4 变为 r2c1；棋盘空白边距也保持高亮与选区。
      check(`[${tool}] 点空无候选格 r2c1 → 选中该格、高亮仍 4（sticky，不取消）`, hlIs(d, 4) && JSON.stringify(d.selection) === JSON.stringify(['r2c1']), JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
      check(`[${tool}] 点空不取消高亮（无“已取消高亮”提示）`, !/已取消高亮/.test(t), JSON.stringify(t.slice(0, 64)))
      await p.click('[data-sb-board]', { at: 'corner', inset: 5 }); await sleep(160)
      d = await p.dom()
      check(`[${tool}] 点棋盘空白边距 → 保持高亮 4 与该选区（不取消高亮、不清选区）`, hlIs(d, 4) && JSON.stringify(d.selection) === JSON.stringify(['r2c1']), JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
    } else {
      check(`[${tool}] 选空格 r2c1 → 保持高亮 4（sticky）且选中该格`, hlIs(d, 4) && d.selection.includes('r2c1'), JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
    }
    const ex = (await p.exportState()).state
    check(`[${tool}] 整轮点击后盘面/状态未变（stateId 不变、无历史节点、given 未动）`, ex.stateId === baseId && d.history.steps === 0 && Object.keys(ex.values).length === 24, JSON.stringify({ same: ex.stateId === baseId, steps: d.history.steps }))
  }

  for (const tool of ['link', 'two', 'candcolor']) {
    await p.fresh()
    await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(260)
    const base = (await p.exportState()).state
    const cands = S.candidatesOf(base)
    const bivCell = S.emptyCells(base).find((c) => (cands[c] || []).length === 2)
    const startDigit = (cands[bivCell] || []).slice().sort((a, b) => a - b)[0]
    const gapCell = S.emptyCells(base).find((c) => c !== bivCell && (cands[c] || []).length >= 2)
    await p.tab(tool)
    await p.cell('r1c4'); await sleep(140)
    let d = await p.dom()
    check(`[${tool}+候选] 点已填格 → 高亮 4`, hlIs(d, 4), '')
    await p.cell(gapCell); await sleep(170)
    d = await p.dom()
    // 续十七：链/双色/候选色统一——点有候选格的非数字空白处（非候选命中）→ 选中该格、高亮仍 4（不取消高亮）
    check(`[${tool}+候选] 点有候选格的非数字空白处（非候选命中）→ 选中该格、高亮仍 4（不取消高亮）`, hlIs(d, 4) && JSON.stringify(d.selection) === JSON.stringify([gapCell]), JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection, gap: gapCell }))
    if (tool === 'two') {
      // 双色：重新点亮高亮 4（清除再点，清锚点），再从候选框点双色起点
      await p.tab('highlight'); await p.opt('highlight:clear'); await sleep(140); await p.opt('highlight:4'); await sleep(150); await p.tab('two'); await sleep(140)
      await p.opt('two:pair:navy-yellow'); await sleep(120)
    }
    await p.cand(bivCell, startDigit); await sleep(240)
    d = await p.dom(); const ex = (await p.exportState()).state
    const acted = tool === 'link' ? d.linkSource === true : tool === 'two' ? Boolean((ex.twoNets || {})['navy-yellow']) : Object.keys(ex.candColors || {}).length >= 1
    check(`[${tool}+候选] 点候选数字：工具动作生效且高亮仍为 4（候选点击不误切高亮）`, acted && hlIs(d, 4) && ex.stateId === base.stateId, JSON.stringify({ acted, hl: d.hl.values.slice(0, 2), same: ex.stateId === base.stateId }))
  }

  await p.fresh()
  await p.tab('link')
  await p.cell('r1c4'); await sleep(140)
  await p.escape(); await sleep(100)
  await p.quick('multi'); await sleep(150)
  let d = await p.dom()
  check('多选 ON 基线：多选按下、选区空、高亮仍 4', d.multi === true && d.selection.length === 0 && hlIs(d, 4), JSON.stringify({ multi: d.multi, sel: d.selection, hl: d.hl.values.slice(0, 2) }))
  // 续二十 (2026-12-28 20:22 user): 「Selected 的UI…只是边框变蓝，背景不需要淡蓝色。淡蓝色是用在其他地方的」
  // — selected cells are a BLUE BORDER ONLY (rect fill=none, merged outline stroke=accent 3.2);
  //   no rgba(11,79,189,.24) wash anywhere. 续二十一 (21:34–21:36 user: 「盖住 selected 会把本来
  //   淡蓝色的变成白色背景」): the pale highlight tint (.14) is the highlight's OWN background and
  //   stays on EVERY highlighted cell, selected or not — selection only adds the blue border.
  const selPaint = () => p.eval(`(() => {
    const rects = [...document.querySelectorAll('[data-sb-selection]')].map((e) => ({ cell: e.getAttribute('data-sb-selection-cell'), fill: e.getAttribute('fill'), stroke: e.getAttribute('stroke') }));
    const o = document.querySelector('[data-sb-selection-outline]');
    const fills = [...document.querySelectorAll('figure svg [fill]')].map((e) => (e.getAttribute('fill') || '').replace(/\\s/g, ''));
    const hl = [...document.querySelectorAll('[data-sb-highlight]')].map((e) => ({ cell: e.getAttribute('data-sb-highlight-cell'), fill: e.getAttribute('fill'), kind: e.getAttribute('data-sb-highlight') }));
    return { rects, outline: o ? { stroke: o.getAttribute('stroke'), w: o.getAttribute('stroke-width'), fill: o.getAttribute('fill') } : null, wash24: fills.filter((f) => f === 'rgba(11,79,189,.24)').length, pale14: fills.filter((f) => f === 'rgba(11,79,189,.14)').length, hl };
  })()`)
  const borderOk = (sp, cells) => sp.rects.length === cells.length && cells.every((c, i) => sp.rects[i].cell === c[0] && sp.rects[i].fill === 'none' && sp.rects[i].stroke === 'none') && !!sp.outline && sp.outline.stroke === '#0b4fbd' && sp.outline.w === '3.2' && sp.outline.fill === 'none' && sp.wash24 === 0
  await p.cell('r1c1'); await sleep(160)
  await p.cell('r1c2', { at: 'corner' }); await sleep(170)
  d = await p.dom()
  let sp = await selPaint()
  check('多选 ON 选两空格 r1c1+r1c2：Selected 只蓝边框（rect fill=none，不再有 .24 淡蓝底；outline stroke=#0b4fbd 3.2）；全盘无 .24 选中底；高亮 4 的淡蓝 tint（.14）仍在别处；高亮保持 4', borderOk(sp, [['r1c1'], ['r1c2']]) && sp.pale14 > 0 && d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':4')) && d.multi === true, JSON.stringify({ sp, hl: d.hl.values.slice(0, 2) }))
  await p.cell('r1c4'); await sleep(170)
  d = await p.dom()
  check('多选 ON + 点同高亮数字的已填格：仍算勾选（选区含 r1c4），高亮保持 4', hlIs(d, 4) && d.selection.includes('r1c4') && d.multi === true, JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
  await p.cell('r3c3'); await sleep(170)
  d = await p.dom()
  sp = await selPaint()
  const r3Hl = sp.hl.find((x) => x.cell === 'r3c3')
  check('多选 ON + 点另一已填格 r3c3(5)：高亮切到 5，旧多选框按「切高亮取消多选」清空；点中的 r3c3 只蓝框（rect fill=none + outline），但高亮 5 的淡蓝 .14 保留在 r3c3 上（选中不盖住高亮）；5 在盘面只有 r3c3 一个 → pale14==1 且等于高亮格数；多选按钮仍 ON', borderOk(sp, [['r3c3']]) && d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':5')) && r3Hl && r3Hl.fill === 'rgba(11,79,189,.14)' && sp.pale14 === d.hl.values.length && sp.wash24 === 0 && d.multi === true, JSON.stringify({ sp, hl: d.hl.values.slice(0, 2), sel: d.selection }))
  await p.cell('r1c1', { at: 'corner' }); await sleep(170)
  d = await p.dom()
  sp = await selPaint()
  check('多选 ON 再点空格 r1c1：加到选区，两格都只蓝框（r3c3 高亮值格 + r1c1 空格 rect fill=none 一致）、一个合并 outline、无 .24 选中底；多选 ON', borderOk(sp, [['r3c3'], ['r1c1']]) && d.selection.includes('r3c3') && d.selection.includes('r1c1') && d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':5')) && sp.wash24 === 0 && d.multi === true, JSON.stringify({ sp, sel: d.selection }))
  // 高亮淡蓝底（.14）在选中格上也保留：点已填 r3c6(8)（盘面有多个 8）→ 高亮切 8、多选框取消、只选中 r3c6；
  // r3c6 自身仍是 .14 淡蓝 + 蓝框，其余 8 的格同样保留 .14（pale14 == 高亮格数）。
  await p.cell('r3c6'); await sleep(200)
  d = await p.dom()
  sp = await selPaint()
  const r3c6Hl = sp.hl.find((x) => x.cell === 'r3c6')
  const otherHl8 = sp.hl.filter((x) => x.cell !== 'r3c6')
  check('多选 ON + 点已填 r3c6(8)：高亮切 8、多选框取消，r3c6 只蓝框 + 高亮淡蓝 .14 仍在（选中不盖住高亮）；其余同数字 8 的格同样淡蓝 .14（pale14 == 高亮格数）；无 .24 选中底；多选按钮仍 ON', borderOk(sp, [['r3c6']]) && d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':8')) && r3c6Hl && r3c6Hl.fill === 'rgba(11,79,189,.14)' && otherHl8.length > 0 && otherHl8.every((x) => x.fill === 'rgba(11,79,189,.14)') && sp.pale14 === d.hl.values.length && sp.wash24 === 0 && d.multi === true, JSON.stringify({ sp, hl: d.hl.values.slice(0, 3), sel: d.selection }))

  await p.fresh()
  await p.tab('link')
  await p.cell('r1c4'); await sleep(140)
  await p.cell('r3c3', { modifiers: 2 }); await sleep(170)
  d = await p.dom()
  check('Ctrl+点另一已填格：纯选择（选区含 r3c3、多选 OFF），高亮仍 4', hlIs(d, 4) && d.selection.includes('r3c3') && d.multi === false, JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
  await p.cell('r1c4', { modifiers: 8 }); await sleep(170)
  d = await p.dom()
  check('Shift+点已填格（矩形纯选择）：不改高亮、不多选 ON', hlIs(d, 4) && d.multi === false && d.selection.length >= 2, JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))

  await p.fresh()
  const baseK = (await p.exportState()).state
  await p.tab('digit')
  await p.cell('r1c4'); await sleep(140)
  await p.key('3'); await sleep(170)
  d = await p.dom()
  check('填数 + 给定格选中：键盘 3 → 高亮切到 3', d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':3')), JSON.stringify(d.hl.values.slice(0, 3)))
  await p.key('3'); await sleep(170)
  d = await p.dom()
  check('填数 + 给定格选中：再按 3 → 高亮取消（不填给定）', noHl(d) && d.selection.includes('r1c4'), JSON.stringify({ hl: d.hl.values }))
  const exK = (await p.exportState()).state
  check('键盘高亮切换不改盘面/时间轴', exK.stateId === baseK.stateId && Object.keys(exK.values).length === 24 && d.history.steps === 0, JSON.stringify({ same: exK.stateId === baseK.stateId }))

  // 2026-12-27 late (user: 「手啊、鼠标啊总会抖一下」「按的时候稍微有一点偏移就会认为是多选，
  // 但其实又没有多选，又没有切换高亮」「选格子去候选数也很难选中」): a press that drifts 9×5px
  // while down must behave exactly like a clean click — select + filled-cell 高亮 switch,
  // and selecting an empty cell for candidate editing must work with hand jitter.
  await p.fresh()
  await p.jitterClick('[data-cell="r1c4"]', 9, 5); await sleep(160)
  d = await p.dom()
  check('鼠标抖动点已填格 r1c4（按下后漂移 9×5px）→ 仍算点击：选中 r1c4 + 高亮 4', hlIs(d, 4) && d.selection.includes('r1c4'), JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
  await p.jitterClick('[data-cell="r3c3"]', -8, 6); await sleep(170)
  d = await p.dom()
  check('鼠标抖动点另一已填格 r3c3（漂移 -8×6px）→ 高亮切到 5、选中 r3c3', d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':5')) && d.selection.includes('r3c3'), JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
  await p.jitterClick('[data-cell="r1c4"]', 10, 4); await sleep(170)
  d = await p.dom()
  check('鼠标抖动点回 r1c4 → 高亮切回 4（不产生多选/不丢点击）', hlIs(d, 4) && d.multi === false && d.selection.length === 1, JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection, multi: d.multi }))
  await p.fresh()
  await p.tab('candidate')
  await p.jitterClick('[data-cell="r1c1"]', 8, 6); await sleep(160)
  d = await p.dom()
  check('候选模式：鼠标抖动点空格 r1c1 → 选中 r1c1（要按好久/选不中的问题）', d.selection.includes('r1c1') && d.activeTab === 'candidate', JSON.stringify({ sel: d.selection }))
  await p.opt('candidate:3'); await sleep(160)
  d = await p.dom()
  check('候选模式：抖动选中后点候选 3 → r1c1 候选含 3', d.candidates.includes('r1c1:3'), JSON.stringify(d.candidates.filter((c) => c.startsWith('r1c1:'))))
  // A slow press-and-release (holding still >700ms) is still a click/tap — no long-press multi.
  await p.fresh()
  await p.tab('link')
  {
    const info = await p.eval(`(() => { const r = document.querySelector('[data-cell="r1c4"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y, button: 'none' })
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', buttons: 1, clickCount: 1 })
    await sleep(750)
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', buttons: 0, clickCount: 1 })
    await sleep(200)
  }
  d = await p.dom()
  check('按住 750ms 再松手（不拖动）→ 仍是点击：高亮 4、不多选、不产生一次性多选选区', hlIs(d, 4) && d.multi === false && d.selection.length === 1 && d.selection[0] === 'r1c4', JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection, multi: d.multi }))
  await p.fresh()
  await p.quick('multi'); await sleep(150)
  await p.jitterClick('[data-cell="r1c2"]', 8, 5); await sleep(160)
  await p.jitterClick('[data-cell="r1c3"]', 7, 5); await sleep(160)
  d = await p.dom()
  check('多选 ON：鼠标抖动点两空格 → 两次都算点击（各加入选区，多选仍 ON、高亮不变）', d.multi === true && d.selection.includes('r1c2') && d.selection.includes('r1c3') && d.hl.values.length === 0, JSON.stringify({ sel: d.selection, multi: d.multi }))
  await p.quick('multi'); await sleep(120)

  // ---- 2026-12-27 late: fat-finger touch taps on filled / given digits (user: 「点已经填的，
  // 或者填之前预设的那些数字，还是高亮切换不了呢。就是有时候能切换，有时候不能切换。就我
  // 手机手指头粗啊」) — real CDP touch events at 390×844 mobile: a fat contact (radius 30–34
  // → contact width 60–68, above the old 56px palm cutoff) and a 30–40px finger roll must
  // still switch/toggle 高亮 on the cell where the finger went DOWN; clear vertical drags
  // scroll the page 1:1 (no dead zone); a real palm contact (170×170) stays ignored.
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await p.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await p.fresh()
  await sleep(240)
  const touchCell = async (cell) => p.eval(`(() => { const el = document.querySelector('[data-cell="${cell}"]'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width } })()`)
  const touchTap = async (cell, { radius = 26, dx = 0, dy = 0, move = [0, 0], steps = 2, hold = 55 } = {}) => {
    const r = await touchCell(cell); if (!r) throw new Error('touchTap: missing cell ' + cell)
    const x = r.x + dx, y = r.y + dy
    const pt = (xx, yy) => ({ x: xx, y: yy, radiusX: radius, radiusY: radius, force: 1, id: 1 })
    await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(x, y)] })
    await sleep(hold)
    if (Math.abs(move[0]) + Math.abs(move[1]) > 0) {
      for (let s = 1; s <= steps; s += 1) { await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(x + (move[0] * s) / steps, y + (move[1] * s) / steps)] }); await sleep(24) }
    }
    await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await sleep(300)
  }
  const scrollY = () => p.eval('Math.round(window.scrollY)')
  const hlDigit = (dom, d) => dom.hl.values.length > 0 && dom.hl.values.every((x) => x.endsWith(':' + d))
  const cellW = (await touchCell('r4c4')).w
  // 1) fat-thumb contact: radius 32 → contact width 64 (old 56px "palm" cutoff ignored it)
  await touchTap('r4c4', { radius: 32 })
  d = await p.dom()
  check('触摸 胖手指: 接触宽 64px（旧 56px「手掌」阈值会整下忽略）点给定 r4c4=2 → 仍选中并高亮 2', hlDigit(d, 2) && d.selection.length === 1 && d.selection[0] === 'r4c4', JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection, cellW }))
  await touchTap('r4c4', { radius: 33, move: [0, 8] })
  d = await p.dom()
  check('触摸 胖手指: 再点同一给定格（半径 33 + 8px 滚动）→ 取消高亮（toggle，不卡住）', noHl(d) && d.selection[0] === 'r4c4', JSON.stringify({ hl: d.hl.values, sel: d.selection }))
  // 2) 30–40px finger roll: old 28px any-direction rule produced a dead gesture (no tap, no scroll)
  await touchTap('r4c4', { radius: 32, move: [0, 38], steps: 3 })
  d = await p.dom()
  const sy38 = await scrollY()
  check('触摸 粗手指下滚 38px（> 旧 28px 死区）点给定 r4c4=2 → 仍算轻点：高亮 2、选区 r4c4、页面未滚动', hlDigit(d, 2) && d.selection.length === 1 && d.selection[0] === 'r4c4' && sy38 === 0, JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection, scrollY: sy38 }))
  await touchTap('r4c4', { radius: 34, move: [34, 0], steps: 2 })
  d = await p.dom()
  check('触摸 粗手指横滚 34px 越过格界（滚入 r4c5）→ 仍按按下格 r4c4 切换：高亮熄灭、选区仍是 r4c4（不是 r4c5）', noHl(d) && d.selection.length === 1 && d.selection[0] === 'r4c4', JSON.stringify({ hl: d.hl.values, sel: d.selection }))
  // 3) switching between given cells and a user-filled cell with fat contact
  await touchTap('r3c3', { radius: 30, move: [0, 34], steps: 2 })
  d = await p.dom()
  check('触摸 粗手指: 给定 r3c3=5（半径 30 + 下滚 34px）→ 高亮切到 5', hlDigit(d, 5) && d.selection[0] === 'r3c3', JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
  await touchTap('r1c4', { radius: 32, move: [-12, 30], steps: 2 })
  d = await p.dom()
  check('触摸 粗手指: 给定 r1c4=4（半径 32 + 斜滚 30px）→ 高亮切到 4', hlDigit(d, 4) && d.selection[0] === 'r1c4', JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
  // user-filled cell r1c1=1: tap-select it, fill via keyboard, back to highlight, clear
  await touchTap('r1c1', { radius: 26 })
  await p.key('q'); await sleep(110); await p.key('1'); await sleep(260)
  await p.key('r'); await sleep(140); await p.key('0'); await sleep(200)
  await touchTap('r1c1', { radius: 32, move: [0, 10] })
  d = await p.dom()
  check('触摸 粗手指: 点自己填的 r1c1=1（半径 32）→ 高亮切到 1', hlDigit(d, 1) && d.selection[0] === 'r1c1' && Number(d.values.r1c1) === 1, JSON.stringify({ hl: d.hl.values.slice(0, 3), sel: d.selection, v: d.values.r1c1 }))
  await touchTap('r4c4', { radius: 30, move: [0, 12] })
  d = await p.dom()
  check('触摸 粗手指: 自己填的格 → 给定格 r4c4=2 切换正常', hlDigit(d, 2) && d.selection[0] === 'r4c4', JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
  // 4) real palm contact (170×170) still ignored; clear vertical drag scrolls 1:1 (catch-up)
  await p.eval('window.scrollTo(0, 0)'); await sleep(120)
  const beforePalm = await p.dom()
  await touchTap('r3c3', { radius: 85 })
  d = await p.dom()
  check('触摸 手掌: 170×170 接触仍被忽略（不改选区/高亮/盘面）', d.selection.join() === beforePalm.selection.join() && d.hl.values.join() === beforePalm.hl.values.join() && JSON.stringify(d.values) === JSON.stringify(beforePalm.values), JSON.stringify({ sel: d.selection, hl: d.hl.values.slice(0, 2) }))
  await p.eval('window.scrollTo(0, 0)'); await sleep(120)
  const beforeScroll = await p.dom()
  await touchTap('r4c4', { radius: 24, move: [0, -100], steps: 4 })
  d = await p.dom()
  const syScroll = await scrollY()
  check('触摸 竖向拖动 100px → 页面跟手 1:1 滚动（scrollY>40），不改高亮/选区、不触发放松点击', syScroll > 40 && d.hl.values.join() === beforeScroll.hl.values.join() && d.selection.join() === beforeScroll.selection.join(), JSON.stringify({ scrollY: syScroll, hl: d.hl.values.slice(0, 2), sel: d.selection }))
  await p.eval('window.scrollTo(0, 0)'); await sleep(100)
  // 续十四 (2026-12-28 下午 user: 「鼠标在格子上，hover内容没啥意义，还挡住了盘面，请去掉hover内容」):
  // 盘面 SVG 不再有 <title>（原生 hover tooltip 不挡盘面），aria-label 仍保留（无障碍/读屏）。
  const svgTitle = await p.eval(`(() => { const s = document.querySelector('figure svg[data-sb-svg]'); return s ? { titles: s.querySelectorAll('title').length, aria: s.getAttribute('aria-label') || '' } : null })()`)
  check('盘面 SVG 无 <title> hover tooltip（不挡盘面），aria-label 保留', !!svgTitle && svgTitle.titles === 0 && svgTitle.aria.length > 0, JSON.stringify(svgTitle))
  // restore desktop + mouse emulation for any later loop
  await p.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await p.fresh()
})



loop('quick2 快捷行两态：开启=浅蓝底+蓝字（#edf2ff/#1b46b5），关闭=中性底+深字；hover 不改底色（无第三态）；宽/窄/深色三布局', async (p, { check }) => {
  await p.fresh()
  const park = async () => { await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 20, button: 'none' }); await sleep(340) }
  const hover = async (sel) => {
    const r = await p.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
    if (!r) throw new Error('hover missing ' + sel)
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await sleep(340)
  }
  const qs = () => p.eval(`(() => {
    const names = [['[data-sb-undo]', 'undo'], ['[data-sb-bilocal-toggle]', 'bilocal'], ['[data-sb-autosingle-toggle]', 'auto1'], ['[data-sb-multi-toggle]', 'multi'], ['[data-sb-reset]', 'reset']];
    const out = {};
    for (const [sel, name] of names) { const e = document.querySelector(sel); if (!e) { out[name] = null; continue; } const c = getComputedStyle(e); out[name] = { pressed: e.getAttribute('aria-pressed'), disabled: !!e.disabled, hover: e.matches(':hover'), bg: c.backgroundColor, color: c.color, border: c.borderColor, fw: c.fontWeight } }
    return out;
  })()`)
  const INK = 'rgb(27, 35, 48)', ACCENT = 'rgb(27, 70, 181)', LIGHT = 'rgb(237, 242, 255)'
  const DARK_LIGHT = 'rgb(22, 35, 59)', DARK_ACCENT = 'rgb(127, 169, 255)', DARK_INK = 'rgb(233, 237, 244)', DARK_BG = 'rgb(26, 33, 42)'
  const names = ['undo', 'bilocal', 'auto1', 'multi', 'reset']
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(760)
  await park()
  let s = await qs()
  const bg0 = s.undo.bg
  check('初始（全关）：5 个快捷按钮同一中性底色；未选文字都是深色（撤销/双值/自动1/多选/重做）', names.every((k) => s[k].bg === bg0) && names.every((k) => s[k].color === INK), JSON.stringify({ bg0, colors: Object.fromEntries(names.map((k) => [k, s[k].color])) }))
  check('初始（全关）：没有任何开启态浅蓝底（#edf2ff 不出现；5 个底色一致）', names.every((k) => s[k].bg === bg0) && !Object.values(s).some((v) => v.bg === LIGHT), JSON.stringify(names.map((k) => s[k].bg)))
  await p.quick('bilocal'); await p.quick('multi'); await sleep(240); await park()
  s = await qs()
  check('开启双值+多选（静止）：开启态 = 浅蓝底 #edf2ff + 蓝字 #1b46b5；未选的自动1/撤销/重做 = 中性底 + 深字', s.bilocal.pressed === 'true' && s.multi.pressed === 'true' && s.bilocal.bg === LIGHT && s.multi.bg === LIGHT && s.bilocal.color === ACCENT && s.multi.color === ACCENT && names.filter((k) => k !== 'bilocal' && k !== 'multi').every((k) => s[k].bg === bg0 && s[k].color === INK), JSON.stringify({ b: s.bilocal, m: s.multi, a: s.auto1, u: s.undo }))
  check('恰好两种状态：5 个按钮中只有开启项有浅蓝底+蓝字（2 个），其余为中性底+深字（3 个）', names.filter((k) => s[k].bg === LIGHT && s[k].color === ACCENT).sort().join() === 'bilocal,multi' && names.filter((k) => s[k].bg === bg0 && s[k].color === INK).sort().join() === 'auto1,reset,undo', JSON.stringify(Object.fromEntries(names.map((k) => [k, [s[k].bg, s[k].color]]))))
  await hover('[data-sb-multi-toggle]')
  const hm = await qs()
  check('hover 开启的多选：浅蓝底/蓝字与静止完全一致（border 也不变——hover 不改开启态，无第三态）', hm.multi.hover === true && hm.multi.bg === LIGHT && hm.multi.color === ACCENT && hm.multi.border === s.multi.border, JSON.stringify({ h: hm.multi, r: s.multi }))
  await hover('[data-sb-bilocal-toggle]')
  const hb = await qs()
  check('hover 开启的双值：浅蓝底、蓝字不变', hb.bilocal.hover === true && hb.bilocal.bg === LIGHT && hb.bilocal.color === ACCENT && hb.bilocal.border === s.bilocal.border, JSON.stringify(hb.bilocal))
  await hover('[data-sb-undo]')
  const hu = await qs()
  check('hover 未选的撤销：中性底/深字不变（只加深描边）', hu.undo.hover === true && hu.undo.bg === bg0 && hu.undo.color === INK && hu.undo.border !== s.undo.border, JSON.stringify({ h: hu.undo, r: s.undo }))
  await hover('[data-sb-reset]')
  const hr = await qs()
  check('hover 未选的重做：中性底/深字不变', hr.reset.hover === true && hr.reset.bg === bg0 && hr.reset.color === INK, JSON.stringify(hr.reset))
  await park(); await p.quick('bilocal'); await park()
  s = await qs()
  check('关掉双值后：回到中性底+深字；仍开启的多选保持浅蓝底+蓝字（两态互不干扰）', s.bilocal.pressed === 'false' && s.bilocal.bg === bg0 && s.bilocal.color === INK && s.multi.pressed === 'true' && s.multi.bg === LIGHT && s.multi.color === ACCENT, JSON.stringify({ b: s.bilocal, m: s.multi }))
  // 窄屏（Pad/手机 ≤959）：关闭态底跟随面板（白），开启态仍浅蓝底+蓝字
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false }); await sleep(700); await park()
  const ns = await qs()
  check('窄屏 390：开启的多选 = 浅蓝底 #edf2ff + 蓝字；关闭的双值/自动1/撤销/重做 = 白底 + 深字', ns.multi.pressed === 'true' && ns.multi.bg === LIGHT && ns.multi.color === ACCENT && ['bilocal', 'auto1', 'undo', 'reset'].every((k) => ns[k].bg === 'rgb(255, 255, 255)' && ns[k].color === INK), JSON.stringify(ns))
  await hover('[data-sb-multi-toggle]')
  const nhm = await qs()
  check('窄屏 hover 开启的多选：仍浅蓝底+蓝字（无第三态）', nhm.multi.hover === true && nhm.multi.bg === LIGHT && nhm.multi.color === ACCENT, JSON.stringify(nhm.multi))
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(500); await park()
  // 深色主题：开启态仍浅蓝系底（--accent-soft #16233b）+ 亮蓝字；关闭态中性深底 + 浅字
  await p.eval(`(() => { document.documentElement.setAttribute('data-ds-dark-theme',''); document.body.setAttribute('data-ds-dark-theme',''); return true })()`); await sleep(450); await park()
  const ds = await qs()
  check('深色主题：开启的多选 = 深蓝底 #16233b + 亮蓝字 #7fa9ff；关闭的撤销 = 中性深底 #1a212a + 浅字 #e9edf4', ds.multi.pressed === 'true' && ds.multi.bg === DARK_LIGHT && ds.multi.color === DARK_ACCENT && ds.undo.bg === DARK_BG && ds.undo.color === DARK_INK, JSON.stringify({ m: ds.multi, u: ds.undo }))
  await hover('[data-sb-multi-toggle]')
  const dhm = await qs()
  check('深色主题 hover 开启的多选：底色/字色不变', dhm.multi.hover === true && dhm.multi.bg === DARK_LIGHT && dhm.multi.color === DARK_ACCENT, JSON.stringify(dhm.multi))
  await park(); await p.quick('multi'); await sleep(180); await park()
  const dOff = await qs()
  check('深色主题关掉多选后：回到中性深底+浅字', dOff.multi.pressed === 'false' && dOff.multi.bg === DARK_BG && dOff.multi.color === DARK_INK, JSON.stringify(dOff.multi))
  await p.eval(`(() => { document.documentElement.removeAttribute('data-ds-dark-theme'); document.body.removeAttribute('data-ds-dark-theme'); return true })()`); await sleep(350)
})

loop('hlclick 高亮重复点同数字已填/预置格（真实鼠标 × 7 工具 + Pad/手机真触摸）：点另一同数字格保持高亮（不再忽亮忽灭）、再点同一格才取消；填数后的高亮锚点', async (p, { check }) => {
  const HL_TOOLS = ['highlight', 'digit', 'candidate', 'color', 'link', 'two', 'candcolor']
  const hlDigit = (dom, d) => dom.hl.values.length >= 2 && dom.hl.values.every((x) => x.endsWith(':' + d))
  const noHl = (dom) => dom.hl.values.length === 0 && dom.hl.rings === 0
  const fb = async () => p.feedbackText()
  await p.fresh()
  for (const tool of HL_TOOLS) {
    await p.fresh(); await p.tab(tool)
    await p.cell('r2c3'); await sleep(150)
    let d = await p.dom()
    check(`[${tool}] 点给定 r2c3(8) → 高亮 8（5 个 8 全亮）`, hlDigit(d, 8), JSON.stringify(d.hl.values))
    // Same digit, DIFFERENT filled cell: must keep the highlight (used to toggle OFF on
    // every second preset click → “有时能切有时不能切” on desktop/Pad/phone alike).
    await p.cell('r3c6'); await sleep(160)
    d = await p.dom(); let t = await fb()
    // ALS builder's filled-cell branch switches the shared highlight without changing the
    // selection (it only groups EMPTY cells), so selection assertions are ALS-aware.
    const selOn = (tol) => tool === 'als' ? d.selection.length === 0 : (d.selection.length === 1 && d.selection[0] === tol)
    check(`[${tool}] 点另一同数字格 r3c6(8) → 高亮仍保持 8（不再取消）${tool === 'als' ? '' : '且选区移到 r3c6'}`, hlDigit(d, 8) && selOn('r3c6'), JSON.stringify({ hl: d.hl.values, sel: d.selection, fb: t.slice(0, 40) }))
    if (tool !== 'highlight' && tool !== 'digit' && tool !== 'candidate') {
      if (tool === 'two') check('[two] 同数字另格保持高亮给文字反馈（已高亮数字 8；可点候选数字，点空不取消高亮）', /已高亮数字 8/.test(t) && /点空不取消高亮/.test(t), JSON.stringify(t.slice(0, 56)))
      else check(`[${tool}] 同数字另格保持高亮给文字反馈（已高亮数字 8 / 再点该格取消）`, /已高亮数字 8/.test(t) && /再点该格取消/.test(t), JSON.stringify(t.slice(0, 56)))
    }
    await p.cell('r3c6'); await sleep(170)
    d = await p.dom(); t = await fb()
    check(`[${tool}] 再点同一格 r3c6 → 取消高亮（同格 toggle 仍生效）`, noHl(d) && selOn('r3c6'), JSON.stringify({ hl: d.hl.values, sel: d.selection }))
    if (tool !== 'highlight') check(`[${tool}] 同格取消有反馈（已取消高亮）`, /已取消高亮/.test(t), JSON.stringify(t.slice(0, 52)))
    // Anchor moves: 4 → 8 (another 8 cell) → back to the OLD 8 cell (still 8) → same cell again → off.
    await p.cell('r1c4'); await sleep(140)
    await p.cell('r4c9'); await sleep(160)
    d = await p.dom()
    const keep8 = hlDigit(d, 8) && selOn('r4c9')
    await p.cell('r2c3'); await sleep(160)
    d = await p.dom()
    check(`[${tool}] 锚点移动：r1c4(4)→r4c9(8) 切到 8；再点旧格 r2c3(8) 仍保持 8`, keep8 && hlDigit(d, 8) && selOn('r2c3'), JSON.stringify({ keep8, hl: d.hl.values, sel: d.selection }))
    await p.cell('r2c3'); await sleep(160)
    d = await p.dom()
    check(`[${tool}] 再点 r2c3 同一格 → 取消高亮`, noHl(d) && selOn('r2c3'), JSON.stringify({ hl: d.hl.values, sel: d.selection }))
    check(`[${tool}] 全程不改盘面/时间轴（24 给定、steps=0）`, Object.keys(d.values).length === 24 && d.history.steps === 0, JSON.stringify({ values: Object.keys(d.values).length, steps: d.history.steps }))
  }
  // Fill anchor: 填 r1c1=6 auto-highlights 6; clicking the filled cell again cancels; an empty cell keeps it sticky.
  await p.fresh()
  await p.cell('r1c1'); await sleep(140); await p.key('q'); await sleep(100); await p.key('6'); await sleep(240)
  let d = await p.dom()
  const hl6 = (dom) => dom.hl.values.length > 0 && dom.hl.values.every((x) => x.endsWith(':6'))
  check('填数锚点: 填 r1c1=6 后高亮自动切到 6（锚点=r1c1）', hl6(d) && d.selection[0] === 'r1c1' && Number(d.values.r1c1) === 6, JSON.stringify({ hl: d.hl.values.slice(0, 3), sel: d.selection, v: d.values.r1c1 }))
  await p.cell('r1c2'); await sleep(150)
  d = await p.dom()
  check('填数锚点: 点空 r1c2 → 高亮保持 6（sticky），锚点仍是 r1c1', hl6(d) && d.selection[0] === 'r1c2', JSON.stringify({ hl: d.hl.values.slice(0, 3), sel: d.selection }))
  await p.cell('r1c1'); await sleep(160)
  d = await p.dom()
  check('填数锚点: 再点已填 r1c1 同一格 → 取消高亮（锚点仍是该格）', noHl(d) && d.selection[0] === 'r1c1', JSON.stringify({ hl: d.hl.values, sel: d.selection }))
  // Pad 768×1024 + phone 390×844 real touch (radius 32 = 64px contact; the old 56px palm cutoff
  // would ignore it; same-digit different-cell clicks used to cancel the highlight).
  const touchCell = async (cell) => p.eval(`(() => { const el = document.querySelector('figure [data-cell="${cell}"]'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
  const tap = async (cell, radius = 32) => { const r = await touchCell(cell); if (!r) throw new Error('tap: missing ' + cell); await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y, radiusX: radius, radiusY: radius, force: 1, id: 1 }] }); await sleep(60); await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(320) }
  for (const [label, w, h] of [['Pad 768×1024', 768, 1024], ['手机 390×844', 390, 844]]) {
    await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true })
    await p.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await p.fresh(); await sleep(320)
    await tap('r2c3'); await tap('r3c6')
    d = await p.dom()
    const on8 = hlDigit(d, 8) && d.selection.length === 1 && d.selection[0] === 'r3c6'
    await tap('r3c6')
    d = await p.dom()
    check(`触摸 ${label}: 胖手指点 r2c3(8) → 点另一同数字格 r3c6(8) 仍高亮 8（旧版会灭）；再点 r3c6 同一格 → 取消`, on8 && noHl(d) && d.selection[0] === 'r3c6', JSON.stringify({ on8, hl: d.hl.values, sel: d.selection }))
    await p.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
  }
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await p.fresh()
})


loop('peer 选区不再画同宫/同行/同列灰底（真实鼠标 + 手机真触摸）：选空格/已填格/多选都无 [data-sb-peer]，选中框+合并外轮廓+同数字高亮保留', async (p, { check }) => {
  const hlDigit = (dom, d) => dom.hl.values.length >= 2 && dom.hl.values.every((x) => x.endsWith(':' + d))
  await p.fresh()
  // 1) empty cell: outline only — no grey peer tint, no highlight
  await p.cell('r1c1'); await sleep(160)
  let d = await p.dom()
  check('选空格 r1c1：无 peer 灰底（[data-sb-peer]=0）、无高亮；选中格 rect + 合并外轮廓保留', d.peerTints === 0 && d.selectionOutlines === 1 && d.selection.length === 1 && d.selection[0] === 'r1c1' && d.hl.values.length === 0, JSON.stringify({ peer: d.peerTints, outline: d.selectionOutlines, sel: d.selection, hl: d.hl.values.length }))
  // 2) filled given r4c4(2): old build painted 20 row/col/box peers grey; now none, same-digit highlight 2 stays
  await p.cell('r4c4'); await sleep(170)
  d = await p.dom()
  check('选已填 r4c4(2)：无 peer 灰底（旧版同宫/同行/同列 20 格灰）；同数字高亮 2（5 个 2）+ 选中框/外轮廓保留', d.peerTints === 0 && hlDigit(d, 2) && d.selectionOutlines === 1 && d.selection.length === 1 && d.selection[0] === 'r4c4', JSON.stringify({ peer: d.peerTints, outline: d.selectionOutlines, sel: d.selection, hl: d.hl.values.slice(0, 3) }))
  // 3) another filled digit r3c6(8): still no peer grey; highlight switches to 8
  await p.cell('r3c6'); await sleep(170)
  d = await p.dom()
  check('选已填 r3c6(8)：无 peer 灰底；同数字高亮切到 8（5 个 8）', d.peerTints === 0 && hlDigit(d, 8) && d.selectionOutlines === 1 && d.selection[0] === 'r3c6', JSON.stringify({ peer: d.peerTints, outline: d.selectionOutlines, sel: d.selection, hl: d.hl.values.slice(0, 3) }))
  // 4) multi-select (Ctrl+click): 3 cells, still no peer grey; rects + merged outline + highlight stay
  await p.cell('r1c4', { modifiers: 2 }); await sleep(130)
  await p.cell('r5c5', { modifiers: 2 }); await sleep(150)
  d = await p.dom()
  check('Ctrl 多选 3 格：无 peer 灰底；3 个选区 rect + 合并外轮廓保留；高亮保持 8', d.peerTints === 0 && d.selection.length === 3 && d.selectionOutlines === 1 && hlDigit(d, 8), JSON.stringify({ peer: d.peerTints, outline: d.selectionOutlines, sel: d.selection, hl: d.hl.values.slice(0, 3) }))
  // 5) phone 390×844 real touch: tap empty → outline only; tap filled → no peer grey + same-digit highlight
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await p.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await p.fresh(); await sleep(340)
  const touchCell = async (cell) => p.eval(`(() => { const el = document.querySelector('figure [data-cell="${cell}"]'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
  const tap = async (cell, radius = 30) => { const r = await touchCell(cell); if (!r) throw new Error('tap: missing ' + cell); await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y, radiusX: radius, radiusY: radius, force: 1, id: 1 }] }); await sleep(60); await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(330) }
  await tap('r1c1', 28)
  d = await p.dom()
  check('触摸 390×844 点空格 r1c1：无 peer 灰底；选中框+外轮廓保留；无高亮', d.peerTints === 0 && d.selectionOutlines === 1 && d.selection.length === 1 && d.selection[0] === 'r1c1' && d.hl.values.length === 0, JSON.stringify({ peer: d.peerTints, outline: d.selectionOutlines, sel: d.selection, hl: d.hl.values.length }))
  await tap('r4c4', 32)
  d = await p.dom()
  check('触摸 390×844 点已填 r4c4(2)：无 peer 灰底；同数字高亮 2（5 个 2）+ 选中框/外轮廓保留', d.peerTints === 0 && hlDigit(d, 2) && d.selectionOutlines === 1 && d.selection.length === 1 && d.selection[0] === 'r4c4', JSON.stringify({ peer: d.peerTints, outline: d.selectionOutlines, sel: d.selection, hl: d.hl.values.slice(0, 3) }))
  await p.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await p.fresh()
})


loop('timerpause 续二十三：暂停时盘面灰掉+中间「▶ 继续」按钮、点它/胶囊恢复；退到后台（visibilitychange/freeze）自动暂停+回前台仍暂停、刷新不误停；暂停中键盘不改盘', async (p, { check }) => {
  const v2Url = (q = '') => new URL('v2/' + (q ? '?' + q : ''), p.base).href
  const gotoV2 = async (q = '') => {
    await p.cdp.send('Page.navigate', { url: v2Url(q) + (q ? '&' : '?') + 'loop=' + Date.now() })
    await p.waitFor(`!!document.querySelector('[data-web-board-host]') && !!document.querySelector('[data-sb-web-left]') && !!document.querySelector('[data-web-timer]')`, 20000, 'timerpause /v2/ mounted')
    await sleep(560)
  }
  const readTP = () => p.eval(`(() => {
    const q = (s, r = document) => r.querySelector(s)
    const rc = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height), cx: Math.round(b.left + b.width / 2), cy: Math.round(b.top + b.height / 2) } }
    const rgb = (s) => { const m = String(s || '').match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const a = m[1].split(',').map((x) => Number(x.trim())); return { r: a[0], g: a[1], b: a[2], a: a.length > 3 ? a[3] : 1 } }
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b) }
    const contrast = (a, b) => { const x = rgb(a), y = rgb(b); if (!x || !y) return 0; const l1 = lum(x), l2 = lum(y); return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100 }
    const timer = q('[data-web-timer]'), ov = q('[data-web-timer-paused-overlay]'), left = q('[data-sb-web-left]'), board = q('[data-sb-web-left] [data-sb-board]'), btn = q('.timer-paused-resume'), host = q('[data-web-board-host]')
    const cs = btn ? getComputedStyle(btn) : null, ocs = ov ? getComputedStyle(ov) : null, bcs = board ? getComputedStyle(board) : null
    const st = q('.status')
    return {
      paused: timer ? timer.getAttribute('data-web-timer-paused') === 'true' : null,
      sec: timer ? Number(timer.getAttribute('data-web-timer-seconds')) : null,
      timerText: timer ? timer.textContent.replace(/\\s+/g, ' ').trim() : '',
      timerAria: q('[data-web-timer-toggle]') ? q('[data-web-timer-toggle]').getAttribute('aria-label') : '',
      ov: rc(ov), left: rc(left), board: rc(board), btn: rc(btn),
      btnText: btn ? btn.textContent.replace(/\\s+/g, '').trim() : '',
      btnFs: cs ? cs.fontSize : null, btnH: btn ? Math.round(btn.getBoundingClientRect().height) : null,
      btnBg: cs ? cs.backgroundColor : null, btnColor: cs ? cs.color : null, btnContrast: cs ? contrast(cs.backgroundColor, cs.color) : 0,
      btnRadius: cs ? cs.borderRadius : null,
      ovBg: ocs ? ocs.backgroundColor : null, ovCursor: ocs ? ocs.cursor : null, ovZ: ocs ? ocs.zIndex : null,
      filter: bcs ? bcs.filter : 'none', hostClass: host ? host.className : '', hostPaused: host ? host.getAttribute('data-web-timer-paused') : null,
      overlayFocused: !!ov && document.activeElement === ov,
      status: st ? st.textContent : '',
      sel: q('[data-sb-selected]') ? q('[data-sb-selected]').textContent : '',
      valuesText: [...document.querySelectorAll('figure [data-sb-value]')].map((e) => e.getAttribute('data-sb-value') + '=' + e.textContent.trim()).join(','),
      candCount: document.querySelectorAll('figure [data-sb-candidate-hit]').length,
      vw: innerWidth, sw: document.documentElement.scrollWidth,
    }
  })()`)
  // Simulate going to the background: real visibilitychange/freeze events with document.hidden/visibilityState
  // overridden (headless Chrome has no real tab-occlusion; PWA standalone uses the same visibilitychange API).
  const setHidden = (hidden) => p.eval(`(() => { try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => ${hidden ? "'hidden'" : "'visible'"} }); document.dispatchEvent(new Event('visibilitychange')); return true } catch (e) { return String(e) } })()`)
  const restoreVisibility = () => p.eval(`(() => { try { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); return true } catch (e) { return String(e) } })()`)
  const overlayGeometryOk = (d) => d.ov && d.left && Math.abs(d.ov.l - d.left.l) <= 2 && Math.abs(d.ov.t - d.left.t) <= 2 && Math.abs(d.ov.r - d.left.r) <= 2 && Math.abs(d.ov.b - d.left.b) <= 2 && d.ov.w >= d.left.w - 2 && d.ov.h >= d.left.h - 2
  const centeredOk = (d) => d.btn && d.left && Math.abs(d.btn.cx - d.left.cx) <= 2 && Math.abs(d.btn.cy - d.left.cy) <= 2

  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await gotoV2()
  let d = await readTP()
  check('续二十三 初始（计时中）：无暂停覆盖层、盘面不灰（filter=none、无 is-timer-paused）、无 paused；计时胶囊显示计时中/暂停', d.paused === false && d.ov === null && d.hostPaused === 'false' && !/is-timer-paused/.test(d.hostClass) && d.filter === 'none' && /计时中/.test(d.timerText) && d.timerAria === '暂停计时', JSON.stringify({ paused: d.paused, ov: d.ov, filter: d.filter, host: d.hostClass, timer: d.timerText }))

  // ---------- 手动暂停：盘面灰 + 中间「▶ 继续」按钮 ----------
  await p.click('[data-web-timer-toggle]'); await sleep(560)
  d = await readTP()
  check('续二十三 手动暂停：盘面灰掉（[data-sb-board] filter=grayscale(1) … opacity(.5)）+ 覆盖层精确盖住盘面卡（与 [data-sb-web-left] 四边差 ≤2px）+ 中间「▶ 继续」大按钮（居中、≥44px 高、胶囊圆角、accent 底高对比 ≥4.5:1）+ 覆盖层自动获焦 + 状态提示已暂停',
    d.paused === true && /grayscale\(1\)/.test(d.filter) && /opacity\(0\.5\)/.test(d.filter) && d.hostPaused === 'true' && /is-timer-paused/.test(d.hostClass) &&
    overlayGeometryOk(d) && centeredOk(d) && d.btnText === '▶继续' && d.btnH >= 44 && /999px|9999px/.test(d.btnRadius || '') && d.btnContrast >= 4.5 && d.btnFs && parseFloat(d.btnFs) >= 15 &&
    d.overlayFocused === true && d.ovCursor === 'pointer' && /计时已暂停/.test(d.status) && d.timerAria === '继续计时' && d.vw === d.sw,
    JSON.stringify({ filter: d.filter, ov: d.ov, left: d.left, btn: d.btn, btnText: d.btnText, btnH: d.btnH, btnFs: d.btnFs, btnBg: d.btnBg, btnColor: d.btnColor, contrast: d.btnContrast, focused: d.overlayFocused, cursor: d.ovCursor, status: d.status, host: d.hostClass }))
  const pausedAt = d
  await sleep(2300)
  const paused2 = await readTP()
  check('续二十三 暂停期间秒数冻结（2.3s 后仍等于暂停时秒数）+ 覆盖层/灰盘保持', paused2.paused === true && paused2.sec === pausedAt.sec && paused2.ov !== null && /grayscale\(1\)/.test(paused2.filter), JSON.stringify({ pausedAt: pausedAt.sec, after: paused2.sec }))

  // ---------- 点盘面中间「继续」恢复：只恢复计时，不选中/不改盘 ----------
  await p.click('[data-web-timer-paused-overlay]'); await sleep(760)
  d = await readTP()
  check('续二十三 点盘面中间「继续」→ 恢复计时：覆盖层消失、盘面恢复原色（filter=none、去 is-timer-paused）、paused=false、胶囊回暂停；不选中/不改盘（选中行、values、候选数不变）',
    d.paused === false && d.ov === null && d.filter === 'none' && !/is-timer-paused/.test(d.hostClass) && d.hostPaused === 'false' && d.timerAria === '暂停计时' && /计时继续/.test(d.status) &&
    d.sel === paused2.sel && d.valuesText === paused2.valuesText && d.candCount === paused2.candCount, JSON.stringify({ paused: d.paused, ov: d.ov, filter: d.filter, sel: d.sel, status: d.status }))
  await sleep(1650)
  const resumed = await readTP()
  check('续二十三 恢复后秒数继续累计（不重置：≥ 暂停值 + 1）', resumed.paused === false && resumed.sec >= pausedAt.sec + 1 && resumed.ov === null, JSON.stringify({ pausedAt: pausedAt.sec, resumed: resumed.sec }))

  // ---------- 退到后台自动暂停（visibilitychange hidden）→ 回前台仍暂停 → 点继续 ----------
  await setHidden(true); await sleep(700)
  d = await readTP()
  check('续二十三 退到后台（visibilitychange + hidden）：计时自动暂停（paused=true、胶囊变继续）、覆盖层出现+盘面灰、状态「已退到后台，计时自动暂停…」、焦点到覆盖层', d.paused === true && d.ov !== null && overlayGeometryOk(d) && /grayscale\(1\)/.test(d.filter) && /已退到后台/.test(d.status) && /自动暂停/.test(d.status) && d.timerAria === '继续计时' && d.overlayFocused === true && d.valuesText === resumed.valuesText, JSON.stringify({ paused: d.paused, sec: d.sec, ov: d.ov, filter: d.filter, status: d.status, focused: d.overlayFocused }))
  const bgAt = d
  await sleep(2300)
  const bg2 = await readTP()
  check('续二十三 后台期间不再计时（2.3s 后秒数仍冻结）+ 覆盖层保持', bg2.paused === true && bg2.sec === bgAt.sec && bg2.ov !== null && bg2.sec <= bgAt.sec + 1, JSON.stringify({ bgAt: bgAt.sec, after: bg2.sec }))
  await setHidden(false); await sleep(850)
  d = await readTP()
  check('续二十三 回到前台：不自动继续（仍 paused=true + 覆盖层/灰盘保持，秒数不变），等用户点「继续」确认', d.paused === true && d.ov !== null && /grayscale\(1\)/.test(d.filter) && d.sec === bg2.sec && /已退到后台/.test(d.status), JSON.stringify({ paused: d.paused, sec: d.sec, bg2: bg2.sec, ov: !!d.ov, status: d.status }))
  await p.click('[data-web-timer-paused-overlay]'); await sleep(700)
  d = await readTP()
  check('续二十三 回前台后点「继续」：恢复计时（overlay 消失/paused=false）；1.6s 后秒数从冻结值继续累计', d.paused === false && d.ov === null && d.filter === 'none', JSON.stringify({ paused: d.paused, ov: d.ov, sec: d.sec }))
  await sleep(1650)
  const afterBg = await readTP()
  check('续二十三 后台暂停恢复后累计正确（≥ 冻结秒数 + 1，不把后台时间算进去）', afterBg.paused === false && afterBg.sec >= bgAt.sec + 1 && afterBg.sec <= bgAt.sec + 3, JSON.stringify({ frozen: bgAt.sec, after: afterBg.sec }))

  // ---------- freeze 事件（Page Lifecycle）也自动暂停；用胶囊按钮恢复 ----------
  await p.eval(`document.dispatchEvent(new Event('freeze')); true`); await sleep(650)
  d = await readTP()
  check('续二十三 freeze 事件（Page Lifecycle）也自动暂停：paused=true + 灰盘覆盖层', d.paused === true && d.ov !== null && /grayscale\(1\)/.test(d.filter) && /已退到后台/.test(d.status), JSON.stringify({ paused: d.paused, ov: !!d.ov, status: d.status }))
  await p.click('[data-web-timer-toggle]'); await sleep(700)
  d = await readTP()
  check('续二十三 暂停时点计时胶囊圆形按钮也能恢复（overlay 消失、paused=false、filter=none、胶囊回暂停）', d.paused === false && d.ov === null && d.filter === 'none' && d.timerAria === '暂停计时' && /计时继续/.test(d.status), JSON.stringify({ paused: d.paused, ov: d.ov, status: d.status }))

  // ---------- 刷新不误停 / 暂停态刷新后覆盖层恢复 ----------
  const beforeReload = await readTP()
  await p.reload(); await sleep(500)
  d = await readTP()
  check('续二十三 计时中刷新页面：不误停（paused=false、无覆盖层、filter=none）且秒数接着累计（pagehide 不暂停，刷新≠退后台）', d.paused === false && d.ov === null && d.filter === 'none' && d.sec >= beforeReload.sec, JSON.stringify({ before: beforeReload.sec, after: d.sec, paused: d.paused, ov: d.ov }))
  await p.click('[data-web-timer-toggle]'); await sleep(560)
  await p.reload(); await sleep(700)
  d = await readTP()
  check('续二十三 暂停态刷新：仍暂停 + 覆盖层/灰盘/居中继续按钮恢复（localStorage 记住暂停）+ 覆盖层获焦', d.paused === true && d.ov !== null && overlayGeometryOk(d) && centeredOk(d) && /grayscale\(1\)/.test(d.filter) && d.overlayFocused === true && d.timerAria === '继续计时', JSON.stringify({ paused: d.paused, ov: d.ov, left: d.left, btn: d.btn, focused: d.overlayFocused }))
  await p.click('[data-web-timer-paused-overlay]'); await sleep(650)
  const afterReloadResume = await readTP()
  check('续二十三 刷新恢复的覆盖层点「继续」也正常恢复（overlay 消失、paused=false）', afterReloadResume.paused === false && afterReloadResume.ov === null && afterReloadResume.filter === 'none', JSON.stringify({ paused: afterReloadResume.paused, ov: afterReloadResume.ov }))

  // ---------- 暂停中键盘不改盘；继续后键盘恢复 ----------
  await restoreVisibility()
  await p.fresh()
  await p.waitFor(`!!document.querySelector('figure [data-sb-tool="tools"]') && !!document.querySelector('[data-web-timer]')`, 15000, 'v1 mounted')
  await sleep(420)
  await p.key('q'); await sleep(200)
  await p.cell('r1c2'); await sleep(260)
  const selK = await readTP()
  check('续二十三 键盘前置：V1 切填数(Q)、选中空格 r1c2（选中行含 r1c2）', /r1c2/.test(selK.sel), JSON.stringify({ sel: selK.sel }))
  await p.click('[data-web-timer-toggle]'); await sleep(600)
  const pausedK = await readTP()
  await p.key('5'); await sleep(420)
  const keyBlocked = await readTP()
  check('续二十三 暂停中按数字键 5 不改盘：r1c2 未被填数（values 不变、候选不变、选中不变）、仍暂停 + 覆盖层在（BoardCard inputBlocked）', pausedK.paused === true && pausedK.ov !== null && keyBlocked.valuesText === selK.valuesText && keyBlocked.candCount === selK.candCount && keyBlocked.sel === selK.sel && keyBlocked.paused === true && keyBlocked.ov !== null && !/r1c2=5/.test(keyBlocked.valuesText), JSON.stringify({ sel: selK.sel, values: keyBlocked.valuesText, paused: keyBlocked.paused }))
  await p.click('[data-web-timer-paused-overlay]'); await sleep(650)
  await p.cell('r1c2'); await sleep(240)
  await p.key('5'); await sleep(420)
  const keyAfter = await readTP()
  check('续二十三 点「继续」恢复后键盘恢复正常：再按 5 把 r1c2 填成 5（覆盖层消失后 BoardCard 重新接收快捷键）', keyAfter.paused === false && keyAfter.ov === null && /r1c2=5/.test(keyAfter.valuesText), JSON.stringify({ values: keyAfter.valuesText, paused: keyAfter.paused }))

  // ---------- blur：普通网页失焦不误停；PWA standalone（主屏幕）用 blur 兜底 ----------
  await p.eval(`window.dispatchEvent(new Event('blur')); true`); await sleep(700)
  d = await readTP()
  check('续二十三 普通网页窗口失焦（blur）不误停：paused=false、无覆盖层、filter=none（blur 只在 PWA standalone 启用）', d.paused === false && d.ov === null && d.filter === 'none' && d.timerAria === '暂停计时', JSON.stringify({ paused: d.paused, ov: d.ov, filter: d.filter }))
  const initScript = await p.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => { if (String(q).indexOf('display-mode: standalone') >= 0) return { matches: true, media: String(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }; return mm(q) }; try { Object.defineProperty(window.navigator, 'standalone', { configurable: true, get: () => true }) } catch (e) {} })()` })
  await p.cdp.send('Page.navigate', { url: new URL('v2/?standalone=1&loop=' + Date.now(), p.base).href })
  await p.waitFor(`!!document.querySelector('[data-sb-web-left]') && !!document.querySelector('[data-web-timer]')`, 20000, 'standalone sim mounted'); await sleep(700)
  const st0 = await readTP()
  check('续二十三 PWA standalone 模拟（display-mode: standalone + navigator.standalone）：初始计时中、无覆盖层', st0.paused === false && st0.ov === null && st0.filter === 'none', JSON.stringify({ paused: st0.paused, ov: st0.ov }))
  await p.eval(`window.dispatchEvent(new Event('blur')); true`); await sleep(720)
  d = await readTP()
  check('续二十三 PWA standalone 失焦（blur，iOS 主屏兜底）→ 自动暂停 + 灰盘覆盖层 + 「已退到后台」', d.paused === true && d.ov !== null && overlayGeometryOk(d) && /grayscale\(1\)/.test(d.filter) && /已退到后台/.test(d.status) && d.timerAria === '继续计时', JSON.stringify({ paused: d.paused, ov: d.ov, filter: d.filter, status: d.status }))
  await p.click('[data-web-timer-paused-overlay]'); await sleep(720)
  d = await readTP()
  check('续二十三 PWA standalone blur 暂停后点「继续」→ 恢复计时（overlay 消失、paused=false）', d.paused === false && d.ov === null && d.filter === 'none' && /计时继续/.test(d.status), JSON.stringify({ paused: d.paused, ov: d.ov, status: d.status }))
  if (initScript && initScript.identifier) { try { await p.cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: initScript.identifier }) } catch { /* ignore */ } }

  // ---------- 手机 390×844：覆盖层贴合盘面、居中、按钮可点 ----------
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await gotoV2()
  await p.click('[data-web-timer-toggle]'); await sleep(620)
  d = await readTP()
  check('续二十三 手机 390×844 暂停：覆盖层贴合盘面卡（四边差 ≤2px、宽度=盘面宽）、「▶ 继续」按钮居中且高 ≥44px、无横向溢出；盘面灰掉', d.paused === true && overlayGeometryOk(d) && centeredOk(d) && d.btnH >= 44 && d.btnText === '▶继续' && /grayscale\(1\)/.test(d.filter) && d.sw === d.vw, JSON.stringify({ vw: d.vw, sw: d.sw, ov: d.ov, left: d.left, btn: d.btn, filter: d.filter }))
  await p.click('[data-web-timer-paused-overlay]'); await sleep(720)
  d = await readTP()
  check('续二十三 手机 390 点「继续」恢复：覆盖层消失、盘面恢复原色、paused=false', d.paused === false && d.ov === null && d.filter === 'none', JSON.stringify({ paused: d.paused, ov: d.ov, filter: d.filter }))
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await restoreVisibility()
})


loop('testdev 版本预览页 /v2/（正式页同款 + 逻辑工具 + 地址链路 + 计时器）：/test/ 退役；8 页签工具最后 F；先选候选数再判定（未选 need-selection、显性/隐性数对命中、未命中不改盘）；Nx36 7 候选三剑鱼删 r9c4:4/部分不补全；计时器在右栏上方/手机图标下；地址链路 chips/上一题/下一题/输入载入/URL 同步', async (p, { check }) => {
  const v2Url = (q = '') => new URL('v2/' + (q ? '?' + q : ''), p.base).href
  const gotoV2 = async (q = '') => {
    await p.cdp.send('Page.navigate', { url: v2Url(q) + (q ? '&' : '?') + 'loop=' + Date.now() })
    await p.waitFor(`!!document.querySelector('figure [data-sb-option="family:subsets"]') && !!document.querySelector('figure [data-cell="r1c1"]')`, 20000, 'v2 page mounted')
    await sleep(460)
  }
  // 续二十: where is the timer rendered? desktop → right column above toolbar; mobile → header under brand.
  const timerGeo = () => p.eval(`(() => {
    const t = document.querySelector('[data-web-timer]'); if (!t) return null
    const rc = (r) => r ? { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) } : null
    const row = t.closest('[data-web-timer-row]'); const rr = row ? row.getBoundingClientRect() : null
    const tb = document.querySelector('figure [data-sb-toolbar]'); const tr = tb ? tb.getBoundingClientRect() : null
    const right = document.querySelector('figure [data-sb-web-right]')
    const col = document.querySelector('figure [data-sb-web-right-col]')
    const boardEl = document.querySelector('figure [data-sb-web-left]')
    const brand = document.querySelector('.brand'); const br = brand ? brand.getBoundingClientRect() : null
    const ctrl = document.querySelector('.controls'); const cr = ctrl ? ctrl.getBoundingClientRect() : null
    const hdr = document.querySelector('.app-header'); const hr = hdr ? hdr.getBoundingClientRect() : null
    const pillR = t.getBoundingClientRect(); const cardR = right ? right.getBoundingClientRect() : null; const colR = col ? col.getBoundingClientRect() : null; const boardR = boardEl ? boardEl.getBoundingClientRect() : null; const cs = right ? getComputedStyle(right) : null; const pillCx = pillR.left + pillR.width / 2; const cardCx = cardR ? cardR.left + cardR.width / 2 : null; const rowCx = rr ? rr.left + rr.width / 2 : null; const px = (v) => Math.round(v * 100) / 100
    return { tr: rc(pillR), row: row ? row.getAttribute('data-web-timer-row') : null, rowRect: rc(rr), rowBottom: rr ? Math.round(rr.bottom) : null, tbTop: tr ? Math.round(tr.top) : null, tbRect: rc(tr), inRight: !!(right && right.contains(t)), inCol: !!(col && col.contains(t)), inHeader: !!(hdr && hdr.contains(t)), brandRect: rc(br), ctrlRect: rc(cr), hdrRect: rc(hr), rightRect: rc(cardR), colRect: rc(colR), cardTop: cardR ? Math.round(cardR.top) : null, cardCenterX: cardCx == null ? null : px(cardCx), pillCenterX: px(pillCx), pillCenterOffset: cardCx == null ? null : px(pillCx - cardCx), rowCenterOffset: (rr && cardCx != null) ? px(rowCx - cardCx) : null, rowBottomToCardTop: (rr && cardR) ? px(cardR.top - rr.bottom) : null, timerRowOverBoard: !!(rr && boardR && rr.left < boardR.right - 0.5 && rr.right > boardR.left + 0.5 && rr.bottom > boardR.top + 0.5 && rr.top < boardR.bottom - 0.5), rowRightOfBoard: !!(rr && boardR && rr.left >= boardR.right - 1), timerCardRadius: cs ? parseFloat(cs.borderTopLeftRadius) || 0 : 0, timerCardBg: cs ? cs.backgroundColor : '', timerCardShadow: cs ? cs.boxShadow : '', timerCardBorderW: cs ? parseFloat(cs.borderTopWidth) || 0 : 0, barAbsent: !document.querySelector('[data-web-board-bar]'), brandBottom: br ? Math.round(br.bottom) : null, brandRight: br ? Math.round(br.right) : null, ctrlLeft: cr ? Math.round(cr.left) : null, ctrlRight: cr ? Math.round(cr.right) : null, hdrBottom: hr ? Math.round(hr.bottom) : null, brandTop: br ? Math.round(br.top) : null, brandRight: br ? Math.round(br.right) : null, hdrTop: hr ? Math.round(hr.top) : null, hdrH: hr ? Math.round(hr.height) : null, boardTop: (() => { const b = document.querySelector('figure [data-sb-web-left]'); return b ? Math.round(b.getBoundingClientRect().top) : null })(), mobRandom: (() => { const e = document.querySelector('[data-web-random-mobile]'); if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), vis: !!(b.width && b.height) } })(), mobMore: (() => { const e = document.querySelector('[data-web-more-open]'); if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), vis: !!(b.width && b.height) } })(), desktopVis: [...document.querySelectorAll('.controls .btn:not(.mob-only), .controls > .gh-link, .controls > .changelog-link')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).display !== 'none' }).length }
  })()`)
  const read = () => p.eval(`(() => {
    const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)]
    const res = q('figure [data-sb-tool-result]')
    const timer = q('[data-web-timer]')
    const chip = qa('[data-web-chain-chip]')
    const gh = q('[data-web-github-link]')
    const right = q('figure [data-sb-web-right]')
    const left = q('figure [data-sb-web-left]')
    const panel = q('figure [data-sb-logic-tools]')
    const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) } }
    const curChip = chip.find((e) => e.getAttribute('aria-pressed') === 'true')
    return {
      path: location.pathname, search: location.search,
      badge: (q('[data-web-v2-badge]') || {}).textContent || '',
      pickerId: q('[data-web-puzzle-picker]') ? q('[data-web-puzzle-picker]').getAttribute('data-web-puzzle-id') : '',
      header: {
        brand: !!q('.brand h1'),
        random: qa('.controls > button').some((b) => /随机/.test(b.textContent)),
        changelog: !!q('[data-web-changelog-link]'), help: !!q('[data-web-help-open]'), export: !!q('[data-web-export-open]'), state: !!q('[data-web-state-open]'), import: !!q('[data-web-import-open]'),
        gh: !!gh && gh.getAttribute('href') === 'https://github.com/penglingwei/sudoku-board-dsh',
      },
      tabs: qa('figure [data-sb-tool]').map((e) => e.getAttribute('data-sb-tool') + (e.getAttribute('aria-pressed') === 'true' ? '*' : '')),
      optIds: qa('figure [data-sb-option]').map((e) => e.getAttribute('data-sb-option') + (e.disabled ? ':dis' : ':en')),
      groups: qa('figure [data-sb-logic-group]').map((e) => e.getAttribute('data-sb-logic-group') + '=' + e.querySelectorAll('[data-sb-logic-tool]').length),
      tools: qa('figure [data-sb-logic-tool]').map((e) => e.getAttribute('data-sb-logic-tool')),
      toolLabels: qa('figure [data-sb-logic-tool]').map((e) => e.textContent),
      fams: qa('figure [data-sb-logic-family]').map((e) => e.getAttribute('data-sb-logic-family')),
      famLabels: qa('figure [data-sb-logic-family]').map((e) => e.textContent),
      hasPanel: !!q('figure [data-sb-logic-tools]'),
      oldToolNodes: qa('figure [data-sb-logic-tool]').length + qa('figure [data-sb-logic-group]').length,
      selChip: (q('figure [data-sb-tool-sel-count]') || {}).textContent || '',
      selectedText: (q('figure [data-sb-selected]') || {}).textContent || '',
      note: (q('figure [data-sb-toolbar-note]') || {}).textContent || '',
      result: res ? { status: res.getAttribute('data-sb-tool-status'), label: res.getAttribute('data-sb-tool-label'), matched: res.getAttribute('data-sb-tool-matched'), elim: res.getAttribute('data-sb-tool-elim'), place: res.getAttribute('data-sb-tool-place'), text: res.textContent, strategy: (q('figure [data-sb-tool-strategy]') || {}).textContent || '', famTag: (q('figure [data-sb-tool-family]') || {}).textContent || '' } : null,
      toolCands: qa('figure [data-sb-tool-cand]').map((e) => e.getAttribute('data-sb-tool-cand')),
      toolPat: qa('figure [data-sb-tool-pattern-cell]').map((e) => e.getAttribute('data-sb-tool-pattern-cell')),
      cands: qa('figure [data-sb-candidate]').length,
      candKeys: qa('figure [data-sb-candidate]').map((e) => e.getAttribute('data-sb-candidate')),
      values: qa('figure [data-sb-value]').length,
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      steps: q('figure [data-sb-history]') ? Number(q('figure [data-sb-history]').getAttribute('data-sb-history-steps')) : -1,
      toolMode: (q('figure [data-sb-options]') || {}).getAttribute ? q('figure [data-sb-options]').getAttribute('data-sb-options-mode') : '',
      timer: timer ? { paused: timer.getAttribute('data-web-timer-paused') === 'true', sec: Number(timer.getAttribute('data-web-timer-seconds')), text: timer.textContent } : null,
      multi: q('[data-sb-multi-toggle]') ? q('[data-sb-multi-toggle]').getAttribute('aria-pressed') : null,
      chain: {
        chips: chip.map((e) => e.getAttribute('data-web-chain-chip')),
        current: curChip ? curChip.getAttribute('data-web-chain-chip') : '',
        prevDis: q('[data-web-chain-prev]') ? q('[data-web-chain-prev]').disabled : null,
        nextDis: q('[data-web-chain-next]') ? q('[data-web-chain-next]').disabled : null,
        input: q('[data-web-chain-input]') ? q('[data-web-chain-input]').value : null,
      },
      fb: (q('figure [data-sb-tag-feedback]') || {}).textContent || '',
      statusText: (q('.status') || {}).textContent || '',
      scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
      boardRect: rect(left), panelRect: rect(panel), right: right ? { sh: right.scrollHeight, ch: right.clientHeight, oy: getComputedStyle(right).overflowY } : null,
      toolsOnOfficial: !!q('[data-sb-logic-tools]'),
      historyVisible: !!q('figure [data-sb-history]'),
    }
  })()`)
  const setChainInput = async (val) => {
    await p.eval(`(() => {
      const el = document.querySelector('[data-web-chain-input]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(val)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`)
    await sleep(160)
    await p.click('[data-web-chain-go]')
    await sleep(620)
  }
  // 续十九: 主面板只剩 5 个键（数对/数链/翼/鱼/ALS）+ 清空所选，排在数字键位置（3 列 × 2 行）；不再有 9 组 18 按钮面板。
  const expectedFamOpts = ['family:remainders:en', 'family:subsets:en', 'family:fish:en', 'family:wings:en', 'family:unique:en', 'family:chains:en', 'family:rings:en', 'family:als:en', 'tool:clear:dis']
  const expectedFamIds = ['remainders', 'subsets', 'fish', 'wings', 'unique', 'chains', 'rings', 'als']
  const expectedFamLabels = ['剩余', '数对', '鱼', '翼', '唯一解', '数链', '数环', 'ALS']

  // ---------- A. 正式页（/）保持原样：无逻辑工具；计时器已在；/test/ 退役 ----------
  await p.fresh(); await sleep(280)
  let d = await read()
  check('正式页 /（续二十二）：8 页签（填数/候选/着色/高亮/链/候选色/双色/逻辑——逻辑在最后、原 ALS 位置，F）；ALS 不再是独立页签；默认仍是高亮；没有 9 组面板/旧工具节点；顶栏按钮齐全（无随机）+ 计时器已出现（未暂停）', JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight*', 'link', 'candcolor', 'two', 'tools']) && d.optIds.includes('highlight:1:en') && d.hasPanel === false && d.oldToolNodes === 0 && !d.header.random && d.header.changelog && d.header.help && d.header.export && d.header.state && d.header.import && d.header.gh && d.timer && d.timer.paused === false, JSON.stringify({ tabs: d.tabs, timer: d.timer }))
  const tg1 = await timerGeo()
  check('电脑端计时器贴在右侧工具卡片外上方居中（续二十八）：在 [data-sb-web-right-col] 内、不在 [data-sb-web-right] 卡片内（row=right、inRight=false、inCol=true）；行底 ≤ 卡片顶；药丸中心=卡片中心（±2.5px）；卡片保留圆角/白底/边框/阴影；整行不压棋盘；V1 无地址链路条（board-bar 不存在）；棋盘吃满 830px 且仍在 900 高视口内', timerOutsideCardOk(tg1) && d.boardRect && d.boardRect.w >= d.vh - 80 && d.boardRect.b <= d.vh, JSON.stringify(tg1))
  check('续二十八：计时按钮贴右侧工具卡片外上方居中（不在卡片内占行）', tg1 && tg1.row === 'right' && tg1.inRight === false && tg1.inCol === true && tg1.rowBottom <= tg1.cardTop + 1 && Math.abs(tg1.pillCenterOffset) <= 2.5 && tg1.rowBottomToCardTop >= 6 && tg1.rowBottomToCardTop <= 10 && tg1.timerRowOverBoard === false && tg1.rowRightOfBoard === true && Math.abs(tg1.timerCardRadius - 22) <= 0.5 && tg1.timerCardBorderW >= 1 && !!tg1.timerCardShadow && tg1.timerCardShadow !== 'none', JSON.stringify({ gap: tg1.rowBottomToCardTop, rowBottom: tg1.rowBottom, cardTop: tg1.cardTop, rowRect: tg1.rowRect, pill: tg1.tr, cardRect: tg1.rightRect, colRect: tg1.colRect, pillCenterX: tg1.pillCenterX, cardCenterX: tg1.cardCenterX, pillCenterOffset: tg1.pillCenterOffset, rowCenterOffset: tg1.rowCenterOffset, inRight: tg1.inRight, inCol: tg1.inCol, timerRowOverBoard: tg1.timerRowOverBoard, rowRightOfBoard: tg1.rowRightOfBoard, cardRadius: tg1.timerCardRadius, cardBg: tg1.timerCardBg, cardBorderW: tg1.timerCardBorderW, cardShadow: tg1.timerCardShadow }))
  const testStatus = await p.eval(`fetch('test/', { cache: 'no-store' }).then((r) => r.status).catch(() => -1)`)
  const page404 = await p.eval(`fetch('404.html', { cache: 'no-store' }).then((r) => r.text()).catch(() => '')`)
  check('旧 /test/ 已退役：dist 不再构建 test/（fetch 404）；404.html 改为接 /v2/ 深链（含 /v2/ 与 addresses=）', testStatus === 404 && page404.includes('/v2/') && page404.includes('addresses=') && page404.includes('test'), JSON.stringify({ testStatus, hasV2: page404.includes('/v2/'), hasAddr: page404.includes('addresses=') }))

  // ---------- B. /v2/ = 正式页同款 + 逻辑工具面板 ----------
  await gotoV2()
  d = await read()
  check('/v2/ 版本预览：路径 /v2/；品牌旁 v2 预览角标；顶栏与正式页同款齐全（无随机；更新日志/说明/导出记录/导出状态/导入题目/GitHub）', d.path.endsWith('/v2/') && d.badge === 'v2 预览' && d.header.brand && !d.header.random && d.header.changelog && d.header.help && d.header.export && d.header.state && d.header.import && d.header.gh, JSON.stringify({ path: d.path, badge: d.badge, hdr: d.header }))
  check('/v2/ 默认落在「逻辑」页签（最后一个、ON；共 8 页签）；选项行 = 8 个逻辑键（剩余/数对/鱼/翼/唯一解/数链/数环/ALS，按难度排序）+ 清空所选（未选时禁用）；选中行=未选候选（先选候选数或格，再点逻辑）；默认多选开启', JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools*']) && d.toolMode === 'tools' && JSON.stringify(d.optIds) === JSON.stringify(expectedFamOpts) && JSON.stringify(d.fams) === JSON.stringify(expectedFamIds) && JSON.stringify(d.famLabels) === JSON.stringify(expectedFamLabels) && d.selectedText === '未选候选（先选候选数或格，再点逻辑）' && /先点盘面候选数字或格子多选/.test(d.note) && !/整盘查找/.test(d.note) && d.multi === 'true', JSON.stringify({ tabs: d.tabs, mode: d.toolMode, opts: d.optIds, fams: d.fams }))
  const tg2 = await timerGeo()
  check('/v2/ 电脑端计时器同样贴在右侧工具卡片外上方居中（续二十八）：在 [data-sb-web-right-col] 内、不在卡片内（row=right、inRight=false、inCol=true）、行底 ≤ 卡片顶、药丸中心=卡片中心（±2.5px）、行不压棋盘；/v2/ 保留地址链路条（board-bar 存在、棋盘顶 ≥ 100）', timerOutsideCardOk(tg2, { v2: true }) && d.boardRect && d.boardRect.t >= 100, JSON.stringify(tg2))
  check('/v2/ 逻辑键就是 8 个：剩余 / 数对 / 鱼 / 翼 / 唯一解 / 数链 / 数环 / ALS（+清空所选，按难度排序），排在数字键位置；不再有 9 组 18 按钮面板 / 也没有「更多」', d.hasPanel === false && d.oldToolNodes === 0 && d.fams.length === 8 && d.optIds.length === 9 && !/更多工具|更多」\)|更多面板/.test(d.note), JSON.stringify({ fams: d.fams, panel: d.hasPanel, old: d.oldToolNodes, opts: d.optIds }))
  check('/v2/ 1280×900 单屏不溢出：scrollW==vw；棋盘在视口内（boardRect 底 ≤ vh 且 board 顶 ≥ 100）；右栏在棋盘右侧且可内部滚动（overflowY=auto）；6 键+清空在工具条里，右栏比棋盘短（无 9 组面板堆积）', d.scrollW === d.vw && d.boardRect && d.boardRect.b <= d.vh && d.boardRect.t >= 100 && d.right && d.right.oy === 'auto' && d.boardRect.r < 900 && d.hasPanel === false, JSON.stringify({ scrollW: d.scrollW, vw: d.vw, board: d.boardRect, right: d.right }))

  // ---------- C. 续二十: 工具 = 先选候选数，再点工具判定所选组合（不选不查找；不画 pattern 框） ----------
  const selKey = async (key) => { await p.click(`figure [data-sb-candidate-hit="${key}"]`); await sleep(110) }
  const clickFam = async (id) => { await p.click(`figure [data-sb-option="family:${id}"]`); await sleep(720) }
  const baseBlocks = (await read()).blocks.slice()
  // C1: 未选候选 → 点 鱼 / 数对 只提示先选候选数；不查整盘、不改盘、不画 pattern 框、不写时间轴
  await clickFam('fish')
  d = await read()
  check('未选候选点「鱼」→ need-selection「先选候选数…（不选不查找）」；不改盘/不写时间轴/不圈格（toolPat=0、候选 0）', d.result && d.result.status === 'need-selection' && /先选候选数/.test(d.result.text) && /不选不查找/.test(d.result.text) && d.values === 24 && d.cands === 0 && d.toolPat.length === 0 && d.blocks.length === baseBlocks.length && d.steps === 0 && /先选候选数/.test(d.fb), JSON.stringify({ result: d.result, cands: d.cands, pat: d.toolPat.length, blocks: d.blocks, fb: d.fb.slice(0, 60) }))
  await clickFam('subsets')
  d = await read()
  check('未选候选点「数对」→ 同样只提示先选候选数（need-selection）；不做整盘数对、不补候选、不圈格', d.result && d.result.status === 'need-selection' && d.result.label === '数对' && /先选候选数/.test(d.result.text) && d.cands === 0 && d.toolPat.length === 0 && d.steps === 0 && d.blocks.length === baseBlocks.length, JSON.stringify({ result: d.result, cands: d.cands }))
  // C2: 全标候选 → 选显性数对两格 r6c6:5 + r8c6:6 → 数对 命中 显性数对（删 8 个）→ 时间轴 + 撤销
  await p.tab('candidate'); await sleep(200); await p.opt('candidate:fillAll'); await sleep(980); await p.tab('tools'); await sleep(280)
  const filledD = await read()
  const filledCands = filledD.cands
  await selKey('r6c6:5'); await selKey('r8c6:6')
  d = await read()
  check('候选多选（工具页签）：选 r6c6:5 + r8c6:6 → 2 个选中框 + 选中行「已选 2 个候选 · r6c6:5 r8c6:6」；清空所选可用', JSON.stringify(d.toolCands) === JSON.stringify(['r6c6:5', 'r8c6:6']) && d.selectedText === '已选 2 个候选 · r6c6:5 r8c6:6' && d.optIds.includes('tool:clear:en'), JSON.stringify({ tc: d.toolCands, sel: d.selectedText }))
  await clickFam('subsets')
  d = await read()
  const pairBlocks = d.blocks.slice()
  check('选显性数对两格（r6c6:5 + r8c6:6）→ 数对 命中「显性数对」：结果卡主标题=细粒度技巧「显性数对」+ 副标签「数对」；删 8 个候选（r1c6:5/6、r2c6:5/6、r5c6:5/6、r7c6:5/6）；结果卡 hit + label 数对；不画 pattern 框（toolPat=0）；选中候选清空', d.result && d.result.status === 'hit' && d.result.label === '数对' && d.result.matched === '显性数对' && d.result.strategy === '显性数对' && d.result.famTag === '数对' && /r1c6:5/.test(d.result.elim) && /r7c6:6/.test(d.result.elim) && d.toolPat.length === 0 && d.toolCands.length === 0 && d.cands === filledCands - 8 && d.values === 24, JSON.stringify({ result: d.result, pat: d.toolPat.length, tc: d.toolCands.length, cands: d.cands, filled: filledCands }))
  check('数对命中入时间轴：「逻辑工具：数对（显性数对） → 删 …」一条、步骤 +1；无「补全缺失候选」（不主动补候选）；反馈含命中+已记入时间轴', pairBlocks.some((b) => /^逻辑工具：数对（显性数对） → 删 r1c6:5/.test(b)) && !pairBlocks.some((b) => /补全缺失候选/.test(b)) && d.steps === filledD.steps + 1 && /命中/.test(d.fb) && /已记入时间轴/.test(d.fb), JSON.stringify({ blocks: pairBlocks, steps: d.steps, fb: d.fb.slice(0, 80) }))
  await p.quick('undo'); await sleep(520)
  d = await read()
  // 续三十三（产品测试 BUG-2）：撤销后旧结果卡不再保留（Before 会留着「命中…已应用」让人误读为当前结果）。
  check('撤销 数对：候选回到全标值（r1c6:5 回来）；时间轴记「撤销：逻辑工具：数对（显性数对） → 删 …」；旧结果卡清空（续三十三 BUG-2：撤销后不再显示过期命中）', d.cands === filledCands && d.candKeys.includes('r1c6:5') && d.blocks.some((b) => /^撤销：逻辑工具：数对（显性数对） → 删 /.test(b)) && !d.result, JSON.stringify({ cands: d.cands, blocks: d.blocks.slice(-2), result: d.result }))
  // C3: 所选不构成数对（同格两候选 r1c1:6 + r1c1:7）→ miss（不提示盘面别处、不改盘；选中保留）
  await selKey('r1c1:6'); await selKey('r1c1:7')
  const beforeMiss = await read()
  await clickFam('subsets')
  d = await read()
  check('所选不构成数对（r1c1:6 + r1c1:7）→ 数对 miss：「未命中：所选候选组合不构成「数对」…盘面不变」；不提示盘面其它位置、不改盘/不写时间轴、不圈格；选中候选保留', d.result && d.result.status === 'miss' && /未命中/.test(d.result.text) && /所选候选组合不构成/.test(d.result.text) && /盘面不变/.test(d.result.text) && !/盘面其它位置|其它位置有/.test(d.result.text) && d.toolPat.length === 0 && d.steps === beforeMiss.steps && d.cands === beforeMiss.cands && JSON.stringify(d.toolCands) === JSON.stringify(['r1c1:6', 'r1c1:7']), JSON.stringify({ result: d.result, tc: d.toolCands, cands: d.cands }))
  await clickFam('fish')
  d = await read()
  check('同一选择再点「鱼」→ miss（所选组合不构成鱼）；不提示盘面别处、不改盘、不圈格；选中候选仍保留', d.result && d.result.status === 'miss' && d.result.label === '鱼' && /所选候选组合不构成「鱼」/.test(d.result.text) && !/盘面其它位置/.test(d.result.text) && d.toolPat.length === 0 && d.cands === beforeMiss.cands && JSON.stringify(d.toolCands) === JSON.stringify(['r1c1:6', 'r1c1:7']), JSON.stringify({ result: d.result }))
  await p.escape(); await sleep(240)
  d = await read()
  check('Escape 清空候选选择：选中框 0、选中行回「未选候选（先选候选数或格，再点逻辑）」、清空所选回禁用、结果框保留', d.toolCands.length === 0 && d.selectedText === '未选候选（先选候选数或格，再点逻辑）' && d.optIds.includes('tool:clear:dis') && d.result && d.result.status === 'miss', JSON.stringify({ tc: d.toolCands, sel: d.selectedText, opts: d.optIds }))
  // C4: 隐数对 r3c1:4 + r3c2:9 → 隐性数对（删 4 个）；撤销
  await selKey('r3c1:4'); await selKey('r3c2:9')
  await clickFam('subsets')
  d = await read()
  check('选隐数对两格（r3c1:4 + r3c2:9）→ 数对 命中「隐性数对」：删 r3c1:6、r3c2:2/3/6（4 个）；不圈 pattern；时间轴「逻辑工具：数对（隐性数对） → 删 …」', d.result && d.result.status === 'hit' && d.result.matched === '隐性数对' && d.result.strategy === '隐性数对' && d.result.famTag === '数对' && /r3c1:6/.test(d.result.elim) && /r3c2:6/.test(d.result.elim) && d.toolPat.length === 0 && d.cands === filledCands - 4 && d.blocks.some((b) => /^逻辑工具：数对（隐性数对） → 删 /.test(b)), JSON.stringify({ result: d.result, cands: d.cands, blocks: d.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(520)

  // ---------- E. 地址链路 + 鱼：/v2/?addresses=Nx36/Nx34/Nx25 → 全标 + 选 7 个候选（三剑鱼）→ 鱼命中 ----------
  await gotoV2('addresses=' + encodeURIComponent('Nx36/Nx34/Nx25'))
  d = await read()
  check('地址链路深链 /v2/?addresses=Nx36/Nx34/Nx25：链路 3 节点（Nx36 当前）、当前题 Nx36；上一题禁用 / 下一题可用；输入框存在；URL 带 addresses', JSON.stringify(d.chain.chips) === JSON.stringify(['Nx36', 'Nx34', 'Nx25']) && d.chain.current === 'Nx36' && d.pickerId === 'Nx36' && d.chain.prevDis === true && d.chain.nextDis === false && d.chain.input === '' && /addresses=Nx36%2FNx34%2FNx25/.test(d.search), JSON.stringify({ chain: d.chain, pid: d.pickerId, search: d.search }))
  await p.tab('candidate'); await sleep(200); await p.opt('candidate:fillAll'); await sleep(980); await p.tab('tools'); await sleep(280)
  for (const k of ['r1c1:4', 'r1c2:4', 'r1c5:4', 'r2c2:4', 'r2c5:4', 'r9c1:4', 'r9c2:4']) await selKey(k)
  d = await read()
  check('Nx36 全标 + 工具页签选 7 个候选（三剑鱼 7 格）：选中框 7、选中行 已选 7 个候选、候选总数 223', d.toolCands.length === 7 && /已选 7 个候选/.test(d.selectedText) && d.cands === 223, JSON.stringify({ tc: d.toolCands.length, sel: d.selectedText, cands: d.cands }))
  await clickFam('fish')
  d = await read()
  check('Nx36 选 7 个候选 → 鱼（带鳍/不带鳍都算鱼）：命中「三剑鱼」（结果卡主标题=三剑鱼、副标签=鱼）、删 r9c4:4；候选 223→222；不圈 pattern（toolPat=0）；选中候选清空', d.result && d.result.status === 'hit' && d.result.label === '鱼' && d.result.matched === '三剑鱼' && d.result.strategy === '三剑鱼' && d.result.famTag === '鱼' && /r9c4:4/.test(d.result.elim) && d.toolPat.length === 0 && d.toolCands.length === 0 && d.cands === 222 && d.values === 24, JSON.stringify({ result: d.result, pat: d.toolPat.length, cands: d.cands }))
  check('Nx36 鱼：时间轴记「逻辑工具：鱼（三剑鱼） → 删 r9c4:4」；无补全缺失候选；反馈含命中 + 记入时间轴', d.blocks.some((b) => /^逻辑工具：鱼（三剑鱼） → 删 r9c4:4/.test(b)) && !d.blocks.some((b) => /补全缺失候选/.test(b)) && /命中/.test(d.fb) && /已记入时间轴/.test(d.fb), JSON.stringify({ blocks: d.blocks.slice(-3), fb: d.fb.slice(0, 90) }))
  await p.quick('undo'); await sleep(520)
  d = await read()
  check('撤销 鱼：r9c4:4 候选回来（候选 223）；时间轴记「撤销：逻辑工具：鱼（三剑鱼） → 删 r9c4:4」；给定仍 24', d.candKeys.includes('r9c4:4') && d.cands === 223 && d.blocks.some((b) => /^撤销：逻辑工具：鱼（三剑鱼） → 删 r9c4:4/.test(b)) && d.values === 24, JSON.stringify({ has: d.candKeys.includes('r9c4:4'), cands: d.cands, blocks: d.blocks.slice(-3) }))
  // E2: 只选 2 个鱼格（不完整）→ 鱼 miss（不替用户补全成整条鱼）
  await selKey('r1c1:4'); await selKey('r1c2:4')
  await clickFam('fish')
  d = await read()
  check('只选 2 个鱼格（r1c1:4 + r1c2:4，不到整条三剑鱼）→ 鱼 miss：不替用户补全、不删 r9c4:4、不圈格、不改盘；选中保留', d.result && d.result.status === 'miss' && /所选候选组合不构成「鱼」/.test(d.result.text) && d.cands === 223 && d.toolPat.length === 0 && d.blocks.some((b) => /^撤销：逻辑工具：鱼/.test(b)) && JSON.stringify(d.toolCands) === JSON.stringify(['r1c1:4', 'r1c2:4']), JSON.stringify({ result: d.result, cands: d.cands, tc: d.toolCands }))
  await p.escape(); await sleep(220)

  // ---------- F. 计时器：计时中/暂停/继续/每题记录 + 选关卡片显示用时 ----------
  const t0 = (await read()).timer
  await sleep(2300)
  const t1 = (await read()).timer
  await p.click('[data-web-timer-toggle]'); await sleep(420)
  const t2 = (await read()).timer
  const timerIconGeo = async () => p.eval(`(() => { const bar = document.querySelector('[data-web-timer]'), btn = document.querySelector('[data-web-timer-toggle]'); if (!bar || !btn) return null; const bc = bar.getBoundingClientRect(), tc = btn.getBoundingClientRect(), cs = getComputedStyle(btn); const svg = btn.querySelector('svg'); const label = btn.querySelector('.timer-toggle-label'); const tag = (n) => n ? n.tagName.toLowerCase() : ''; return { barW: Math.round(bc.width), barH: Math.round(bc.height), btnW: Math.round(tc.width), btnH: Math.round(tc.height), radius: cs.borderRadius, svg: !!svg, svgKids: svg ? [...svg.children].map((n) => tag(n)).join(',') : '', labelW: label ? Math.round(label.getBoundingClientRect().width) : -1, inside: tc.left >= bc.left - 1 && tc.right <= bc.right + 1 && tc.top >= bc.top - 1 && tc.bottom <= bc.bottom + 1, gapRight: Math.round(bc.right - tc.right), text: btn.textContent.trim(), aria: btn.getAttribute('aria-label'), barRadius: getComputedStyle(bar).borderRadius } })()`)
  const tgPaused = await timerIconGeo()
  await sleep(2300)
  const t3 = (await read()).timer
  check('计时器：默认计时中（2.3s 后秒数增加）；点「暂停」→ paused=true、按钮变「继续」、显示已暂停；暂停 2.3s 秒数不变', t0 && t0.paused === false && t1.sec > t0.sec && t2.paused === true && t2.sec >= t1.sec && t2.sec <= t1.sec + 2 && /继续/.test(t2.text) && /已暂停/.test(t2.text) && t3.sec === t2.sec && t3.paused === true, JSON.stringify({ t0, t1, t2, t3 }))
  await p.click('[data-web-timer-toggle]'); await sleep(1700)
  const t4 = (await read()).timer
  check('计时器 继续：paused=false、秒数从暂停值继续累计（不重置）', t4 && t4.paused === false && t4.sec >= t2.sec + 1 && /暂停/.test(t4.text), JSON.stringify({ t2, t4 }))
  const tgRun = await timerIconGeo()
  check('续二十二 计时器+暂停一体（22:40）：圆形图标按钮（26×26、border-radius 50%）嵌在椭圆计时胶囊内（inside、右侧留 ≤3px）；暂停时=▶ 图标 + 隐藏文字「继续」+ aria=继续计时；计时中=⏸ 两竖条 + 隐藏文字「暂停」+ aria=暂停计时；无圆角矩形文字按钮（label 宽 ≤1）', tgPaused && tgRun && tgPaused.btnW === 26 && tgPaused.btnH === 26 && tgPaused.radius === '50%' && tgPaused.barRadius === '999px' && tgPaused.svg && tgPaused.svgKids === 'path' && tgPaused.inside && tgPaused.gapRight <= 5 && tgPaused.labelW <= 1 && tgPaused.text === '继续' && tgPaused.aria === '继续计时' && tgRun.svg && tgRun.svgKids === 'rect,rect' && tgRun.inside && tgRun.gapRight <= 5 && tgRun.labelW <= 1 && tgRun.text === '暂停' && tgRun.aria === '暂停计时', JSON.stringify({ tgPaused, tgRun }))
  await p.click('[data-web-puzzle-picker]'); await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal')
  await sleep(360)
  const timerCard = await p.eval(`(() => { const c = document.querySelector('[data-web-picker-card][data-puzzle-id="Nx36"]'); return c ? { ms: Number(c.getAttribute('data-timer-ms') || 0), text: c.textContent } : null })()`)
  await p.escape(); await sleep(320)
  check('时间记录：选关卡片显示用时（Nx36 卡片 data-timer-ms>0 且文案含「用时 mm:ss」）；换题不丢记录', timerCard && timerCard.ms > 0 && /用时 \d{2}:\d{2}/.test(timerCard.text), JSON.stringify(timerCard))
  // pause preference persists across reload
  await p.click('[data-web-timer-toggle]'); await sleep(260)
  await p.reload(); await sleep(500)
  const pausedAfterReload = (await read()).timer
  check('暂停状态持久：暂停后刷新 → 仍暂停（paused=true），不偷偷继续计时；恢复计时供后续', pausedAfterReload && pausedAfterReload.paused === true, JSON.stringify(pausedAfterReload))
  await p.click('[data-web-timer-toggle]'); await sleep(300)

  // ---------- G. 地址链路交互：下一题/上一题/chip/输入框载入 + URL 同步 ----------
  await p.click('[data-web-chain-next]'); await sleep(620)
  d = await read()
  check('链路「下一题」：Nx36 → Nx34（当前 chip、题号、URL addresses 同步）；上一题可用、下一题可用', d.pickerId === 'Nx34' && d.chain.current === 'Nx34' && d.chain.prevDis === false && d.chain.nextDis === false && /addresses=Nx36%2FNx34%2FNx25/.test(d.search), JSON.stringify({ chain: d.chain, pid: d.pickerId, search: d.search }))
  await p.click('[data-web-chain-next]'); await sleep(620)
  d = await read()
  check('链路「下一题」到末题 Nx25：当前 Nx25；下一题禁用、上一题可用', d.pickerId === 'Nx25' && d.chain.current === 'Nx25' && d.chain.nextDis === true && d.chain.prevDis === false, JSON.stringify({ chain: d.chain, pid: d.pickerId }))
  await p.click('[data-web-chain-prev]'); await sleep(620)
  await p.click('[data-web-chain-chip="Nx36"]'); await sleep(620)
  d = await read()
  check('链路「上一题」回 Nx34；点 chip Nx36 → 回 Nx36（上一题禁用、下一题可用）', d.pickerId === 'Nx36' && d.chain.current === 'Nx36' && d.chain.prevDis === true && d.chain.nextDis === false, JSON.stringify({ chain: d.chain, pid: d.pickerId }))
  await setChainInput('Nx34/Nx25')
  d = await read()
  check('输入框载入 Nx34/Nx25：链路换为 2 节点、当前 Nx34（原 Nx36 不在新链 → 取首个）；URL 同步 addresses=Nx34%2FNx25；上一题禁用/下一题可用；状态提示「已载入地址链路」', JSON.stringify(d.chain.chips) === JSON.stringify(['Nx34', 'Nx25']) && d.chain.current === 'Nx34' && d.pickerId === 'Nx34' && d.chain.prevDis === true && d.chain.nextDis === false && /addresses=Nx34%2FNx25/.test(d.search) && /已载入地址链路/.test(d.statusText), JSON.stringify({ chain: d.chain, pid: d.pickerId, search: d.search, status: d.statusText.slice(0, 60) }))
  await setChainInput('Nx36/Nx34/Nx25')
  d = await read()
  check('输入框再载入 Nx36/Nx34/Nx25：链路回 3 节点；当前题 Nx34 仍在新链里 → 保持 Nx34；URL 同步；输入框保留原文本', JSON.stringify(d.chain.chips) === JSON.stringify(['Nx36', 'Nx34', 'Nx25']) && d.chain.current === 'Nx34' && d.pickerId === 'Nx34' && /addresses=Nx36%2FNx34%2FNx25/.test(d.search) && d.chain.input === 'Nx36/Nx34/Nx25', JSON.stringify({ chain: d.chain, pid: d.pickerId, search: d.search }))
  await p.click('[data-web-chain-chip="Nx36"]'); await sleep(620)
  d = await read()
  check('点链路 chip Nx36：切到 Nx36（当前 Nx36、上一题禁用、下一题可用）', d.pickerId === 'Nx36' && d.chain.current === 'Nx36' && d.chain.prevDis === true && d.chain.nextDis === false, JSON.stringify({ chain: d.chain, pid: d.pickerId }))

  // ---------- H. 手机 390×844：/v2/ 无横向溢出、棋盘+面板+链路都在 ----------
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
  await gotoV2()
  d = await read()
  const tgM = await timerGeo()
  check('手机 390×844 /v2/（续二十一/续四十五 顶栏单行）：无横向溢出；棋盘/8 个逻辑键（按难度排序，首个=剩余）/计时器/链路都在；默认工具页签（8 页签 5+3 两行，tools* 最后）；计时器与品牌同一行（在 header 内、品牌右侧、不压按钮）；顶栏 44px 单行，下面只隔一条 33px 链路行就到棋盘；手机只露 关卡+更多（随机已去掉；桌面按钮全隐藏）', d.scrollW <= d.vw && d.boardRect && d.boardRect.w <= 390 && d.fams.length === 8 && d.fams[0] === 'remainders' && d.fams[7] === 'als' && d.timer && d.chain.chips.length === 0 && JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools*']) && tgM && tgM.inHeader === true && tgM.row === 'brand' && tgM.tr.l >= tgM.brandRight - 1 && Math.abs((tgM.tr.t + tgM.tr.b) / 2 - (tgM.brandTop + tgM.brandBottom) / 2) <= 8 && tgM.tr.r <= tgM.ctrlLeft && tgM.tr.b <= tgM.hdrBottom + 1 && tgM.hdrH <= 48 && tgM.boardTop <= tgM.hdrBottom + 52 && !tgM.mobRandom && tgM.mobMore && tgM.mobMore.vis && tgM.desktopVis === 0, JSON.stringify({ tabs: d.tabs, tg: tgM, boardTop: tgM.boardTop, sel: d.selectedText }))
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await p.fresh()
})


/* ------------------------------------------------------------------ main */

loop('v1tools 正式页 / 工具键（续二十）：8 页签（工具在最后、F、ALS 在工具键里）；先选候选数再点工具（不选不查找，不画 pattern 框）；数链只点起点+终点/错数字/单端点；翼端点；4 键逐个判定；Selected 只蓝框；手机 390 计时器在图标下', async (p, { check }) => {
  const read = () => p.eval(`(() => {
    const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
    const res = q('figure [data-sb-tool-result]');
    return {
      tabs: qa('figure [data-sb-tool]').map((e) => e.getAttribute('data-sb-tool') + (e.getAttribute('aria-pressed') === 'true' ? '*' : '')),
      opts: qa('figure [data-sb-option]').map((e) => e.getAttribute('data-sb-option') + (e.disabled ? ':dis' : '')),
      labels: qa('figure [data-sb-option]').map((e) => e.textContent.trim()),
      fams: qa('figure [data-sb-logic-family]').map((e) => e.getAttribute('data-sb-logic-family')),
      panel: !!q('figure [data-sb-logic-tools]'), oldNodes: qa('figure [data-sb-logic-tool]').length + qa('figure [data-sb-logic-group]').length,
      selectedText: (q('figure [data-sb-selected]') || {}).textContent || '', note: (q('figure [data-sb-toolbar-note]') || {}).textContent || '',
      result: res ? { status: res.getAttribute('data-sb-tool-status'), label: res.getAttribute('data-sb-tool-label'), matched: res.getAttribute('data-sb-tool-matched'), elim: res.getAttribute('data-sb-tool-elim'), text: (q('figure [data-sb-tool-text]') || {}).textContent || '', strategy: (q('figure [data-sb-tool-strategy]') || {}).textContent || '', famTag: (q('figure [data-sb-tool-family]') || {}).textContent || '' } : null,
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      steps: q('figure [data-sb-history]') ? Number(q('figure [data-sb-history]').getAttribute('data-sb-history-steps')) : -1,
      values: qa('figure [data-sb-value]').length, cands: qa('figure [data-sb-candidate]').length,
      candKeys: qa('figure [data-sb-candidate]').map((e) => e.getAttribute('data-sb-candidate')),
      toolCands: qa('figure [data-sb-tool-cand]').map((e) => e.getAttribute('data-sb-tool-cand')),
      toolPat: qa('figure [data-sb-tool-pattern-cell]').map((e) => e.getAttribute('data-sb-tool-pattern-cell')),
      fb: (q('figure [data-sb-tag-feedback]') || {}).textContent || '',
      mini: (() => { const e = q('figure [data-sb-logic-hit-mini]'); if (!e) return null; const r = e.getBoundingClientRect(); return { text: e.textContent.trim(), status: e.getAttribute('data-sb-logic-hit-status'), names: e.getAttribute('data-sb-logic-hit-names'), role: e.getAttribute('role'), t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) } })(),
      scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
      board: (() => { const e = q('figure [data-sb-web-left]'); if (!e) return null; const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), r: Math.round(r.right), w: Math.round(r.width) } })(),
    };
  })()`)
  const tGeo = () => p.eval(`(() => {
    const t = document.querySelector('[data-web-timer]'); if (!t) return null
    const rc = (r) => r ? { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) } : null
    const row = t.closest('[data-web-timer-row]'); const rr = row ? row.getBoundingClientRect() : null
    const tb = document.querySelector('figure [data-sb-toolbar]'); const tr = tb ? tb.getBoundingClientRect() : null
    const right = document.querySelector('figure [data-sb-web-right]')
    const col = document.querySelector('figure [data-sb-web-right-col]')
    const boardEl = document.querySelector('figure [data-sb-web-left]')
    const brand = document.querySelector('.brand'); const br = brand ? brand.getBoundingClientRect() : null
    const ctrl = document.querySelector('.controls'); const cr = ctrl ? ctrl.getBoundingClientRect() : null
    const hdr = document.querySelector('.app-header'); const hr = hdr ? hdr.getBoundingClientRect() : null
    const pillR = t.getBoundingClientRect(); const cardR = right ? right.getBoundingClientRect() : null; const colR = col ? col.getBoundingClientRect() : null; const boardR = boardEl ? boardEl.getBoundingClientRect() : null; const cs = right ? getComputedStyle(right) : null; const pillCx = pillR.left + pillR.width / 2; const cardCx = cardR ? cardR.left + cardR.width / 2 : null; const rowCx = rr ? rr.left + rr.width / 2 : null; const px = (v) => Math.round(v * 100) / 100
    return { tr: rc(pillR), row: row ? row.getAttribute('data-web-timer-row') : null, rowBottom: rr ? Math.round(rr.bottom) : null, tbTop: tr ? Math.round(tr.top) : null, inRight: !!(right && right.contains(t)), inCol: !!(col && col.contains(t)), inHeader: !!(hdr && hdr.contains(t)), rightRect: rc(cardR), colRect: rc(colR), cardTop: cardR ? Math.round(cardR.top) : null, cardCenterX: cardCx == null ? null : px(cardCx), pillCenterX: px(pillCx), pillCenterOffset: cardCx == null ? null : px(pillCx - cardCx), rowCenterOffset: (rr && cardCx != null) ? px(rowCx - cardCx) : null, rowBottomToCardTop: (rr && cardR) ? px(cardR.top - rr.bottom) : null, timerRowOverBoard: !!(rr && boardR && rr.left < boardR.right - 0.5 && rr.right > boardR.left + 0.5 && rr.bottom > boardR.top + 0.5 && rr.top < boardR.bottom - 0.5), rowRightOfBoard: !!(rr && boardR && rr.left >= boardR.right - 1), timerCardRadius: cs ? parseFloat(cs.borderTopLeftRadius) || 0 : 0, timerCardBg: cs ? cs.backgroundColor : '', timerCardShadow: cs ? cs.boxShadow : '', timerCardBorderW: cs ? parseFloat(cs.borderTopWidth) || 0 : 0, barAbsent: !document.querySelector('[data-web-board-bar]'), brandBottom: br ? Math.round(br.bottom) : null, ctrlLeft: cr ? Math.round(cr.left) : null, hdrBottom: hr ? Math.round(hr.bottom) : null, brandTop: br ? Math.round(br.top) : null, brandRight: br ? Math.round(br.right) : null, hdrTop: hr ? Math.round(hr.top) : null, hdrH: hr ? Math.round(hr.height) : null, boardTop: (() => { const b = document.querySelector('figure [data-sb-web-left]'); return b ? Math.round(b.getBoundingClientRect().top) : null })(), mobRandom: (() => { const e = document.querySelector('[data-web-random-mobile]'); if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), vis: !!(b.width && b.height) } })(), mobMore: (() => { const e = document.querySelector('[data-web-more-open]'); if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), vis: !!(b.width && b.height) } })(), desktopVis: [...document.querySelectorAll('.controls .btn:not(.mob-only), .controls > .gh-link, .controls > .changelog-link')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).display !== 'none' }).length }
  })()`)
  const selKey = async (key) => { await p.click(`figure [data-sb-candidate-hit="${key}"]`); await sleep(110) }
  // 续三十七：数链先预览（画链+标删数）再点「执行」；v1tools 按新语义自动点执行（预览/取消细节由 r37 loop 覆盖）。
  const clickFam = async (id) => {
    await p.click(`figure [data-sb-option="family:${id}"]`); await sleep(720)
    if (['chains', 'rings', 'wings'].includes(id) && await p.eval(`!!document.querySelector('[data-sb-tool-execute]')`)) { await p.click('[data-sb-tool-execute]'); await sleep(760) }
  }
  const fillAll = async () => { await p.tab('candidate'); await sleep(220); await p.opt('candidate:fillAll'); await sleep(980); await p.tab('tools'); await sleep(280) }
  const expectedFams = ['remainders', 'subsets', 'fish', 'wings', 'unique', 'chains', 'rings', 'als']
  const expectedOpts = ['family:remainders', 'family:subsets', 'family:fish', 'family:wings', 'family:unique', 'family:chains', 'family:rings', 'family:als', 'tool:clear:dis']

  // ---------- A. 正式页 /：8 页签、工具最后（F）；默认高亮；桌面计时器在右栏工具条上方 ----------
  await p.fresh(); await sleep(340)
  let d = await read()
  check('正式页 /：默认仍是「高亮」页签；8 页签（填数/候选/着色/高亮/链/候选色/双色/工具——工具在最后、原 ALS 位置）；没有 ALS 独立页签；没有 9 组面板 / 旧工具节点 / 更多；盘面 24 给定', JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight*', 'link', 'candcolor', 'two', 'tools']) && d.opts.includes('highlight:1') && d.panel === false && d.oldNodes === 0 && d.values === 24, JSON.stringify({ tabs: d.tabs, panel: d.panel, old: d.oldNodes }))
  const tg1 = await tGeo()
  check('电脑端计时器贴在右侧工具卡片外上方居中（续二十八）：timer 在 [data-sb-web-right-col] 内、不在 [data-sb-web-right] 卡片内（row=right、inRight=false、inCol=true）；行底 ≤ 卡片顶；药丸中心=卡片中心（±2.5px）；卡片保留圆角/白底/边框/阴影；整行不压棋盘；V1 无地址链路条；棋盘吃满更大 stage 且仍在 900 高视口内', timerOutsideCardOk(tg1) && d.board && d.board.w >= d.vh - 80 && d.board.b <= d.vh, JSON.stringify({ tg: tg1, board: d.board }))
  await p.click('figure [data-sb-tool="tools"]'); await sleep(340)
  d = await read()
  check('续二十二：「工具」页签改名「逻辑」（角标 F 不变）；进逻辑页签默认开启「多选」', JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools*']) && (await p.eval(`document.querySelector('figure [data-sb-tool="tools"]')?.textContent.trim()`)).includes('逻辑') && !(await p.eval(`document.querySelector('figure [data-sb-tool="tools"]')?.textContent.trim()`)).includes('工具') && (await p.eval(`document.querySelector('[data-sb-multi-toggle]')?.getAttribute('aria-pressed')`)) === 'true', JSON.stringify({ multi: await p.eval(`document.querySelector('[data-sb-multi-toggle]')?.getAttribute('aria-pressed')`) }))
  await p.tab('highlight'); await sleep(240)
  check('续二十二：离开逻辑页签自动恢复多选关闭（不把多选带到其它页签）', (await p.eval(`document.querySelector('[data-sb-multi-toggle]')?.getAttribute('aria-pressed')`)) === 'false', String(await p.eval(`document.querySelector('[data-sb-multi-toggle]')?.getAttribute('aria-pressed')`)))
  await p.tab('tools'); await sleep(260)
  d = await read()
  check('点「逻辑」页签（最后、F）：tools*；选项区就是 8 个键（剩余/数对/鱼/翼/唯一解/数链/数环/ALS，按难度排序）+ 清空所选，3 列三行像数字键；没有 9 组面板 / 「更多」；选中行=未选候选（先选候选数或格，再点逻辑）；提示含「先点盘面候选数字或格子多选」「数链含 X环」「剩余=宫/行列/group 剩余」', JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools*']) && JSON.stringify(d.fams) === JSON.stringify(expectedFams) && JSON.stringify(d.opts) === JSON.stringify(expectedOpts) && d.selectedText === '未选候选（先选候选数或格，再点逻辑）' && /先点盘面候选数字或格子多选/.test(d.note) && /数链=开口链/.test(d.note) && /数环=X环\/强链环\/异数环/.test(d.note) && /剩余=宫\/行列\/group 剩余/.test(d.note), JSON.stringify({ tabs: d.tabs, opts: d.opts, sel: d.selectedText, note: d.note }))
  const tlD = await p.eval(`(() => { const opts = document.querySelector('figure [data-sb-options]'); const or = opts.getBoundingClientRect(); const items = [...opts.querySelectorAll(':scope > button[data-sb-option], :scope > [data-sb-logic-hit-mini]')].map((e) => { const r = e.getBoundingClientRect(); return { id: e.getAttribute('data-sb-option') || 'mini', t: e.textContent.trim(), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } }); return { items, opts: { l: Math.round(or.left), r: Math.round(or.right), w: Math.round(or.width) }, rows: [...new Set(items.map((i) => i.y))].length, cols: [...new Set(items.map((i) => i.x))].length } })()`)
  check('桌面逻辑页（续四十/续四十五）：8 键按难度排序（剩余/数对/鱼；翼/唯一解/数链；数环/ALS/清空所选）+ 极简命中标签独占第 4 行整行 = 3×3+1；同高 46、不溢出；未运行时标签「命中：—」', tlD.items.length === 10 && tlD.rows === 4 && tlD.cols === 3 && JSON.stringify(tlD.items.map((i) => i.id)) === JSON.stringify(['family:remainders', 'family:subsets', 'family:fish', 'family:wings', 'family:unique', 'family:chains', 'family:rings', 'family:als', 'tool:clear', 'mini']) && tlD.items.every((i) => i.h === 46 && i.x >= tlD.opts.l - 1 && i.x + i.w <= tlD.opts.r + 2) && new Set(tlD.items.map((i) => i.w)).size <= 2 && tlD.items[9].t === '命中：—' && Math.abs(tlD.items[9].x - tlD.items[0].x) <= 1 && tlD.items[9].w >= tlD.items[0].w * 2.8, JSON.stringify(tlD))

  // ---------- B. 不选候选：点工具只提示先选候选数（不整盘查找 / 不改盘 / 不圈格 / 不写时间轴） ----------
  const base0 = await read()
  await clickFam('chains')
  d = await read()
  check('未选候选点「数链」→ need-selection：结果卡「先选候选数…（不选不查找）」；不改盘（24 给定、0 候选）、不写时间轴（steps=0、无新块）、不圈格（toolPat=0）；反馈含先选候选数', d.result && d.result.status === 'need-selection' && d.result.label === '数链' && /先选候选数/.test(d.result.text) && /不选不查找/.test(d.result.text) && d.values === 24 && d.cands === 0 && d.steps === 0 && d.blocks.length === base0.blocks.length && d.toolPat.length === 0 && /先选候选数/.test(d.fb), JSON.stringify({ result: d.result, cands: d.cands, steps: d.steps, pat: d.toolPat.length, fb: d.fb.slice(0, 60) }))
  await clickFam('subsets')
  d = await read()
  check('未选候选点「数对」→ 同样 need-selection（不整盘、不补候选、不圈格、不改盘）', d.result && d.result.status === 'need-selection' && d.result.label === '数对' && /先选候选数/.test(d.result.text) && d.cands === 0 && d.toolPat.length === 0 && d.steps === 0, JSON.stringify({ result: d.result }))

  // ---------- C. 数链：只选起点+终点候选（Nx25 r3c1:9 + r6c3:9）→ 同数链；单端点/错数字 → miss ----------
  await fillAll()
  const nx25Base = await read()
  const nx25Cands = nx25Base.cands
  const nx25Steps = nx25Base.steps
  await selKey('r3c1:9')
  d = await read()
  check('只选 1 个候选（r3c1:9）：选中行「已选 1 个候选 · r3c1:9」；清空所选可用', d.selectedText === '已选 1 个候选 · r3c1:9' && d.opts.includes('tool:clear') && JSON.stringify(d.toolCands) === JSON.stringify(['r3c1:9']), JSON.stringify({ sel: d.selectedText, tc: d.toolCands }))
  await clickFam('chains')
  d = await read()
  check('只选 1 个候选点「数链」→ miss（数链要起点+终点至少 2 个候选；不替用户补另一端）；不改盘/不写时间轴/不圈格；选中保留', d.result && d.result.status === 'miss' && /所选候选组合不构成「数链」/.test(d.result.text) && d.cands === nx25Cands && d.steps === nx25Steps && d.toolPat.length === 0 && JSON.stringify(d.toolCands) === JSON.stringify(['r3c1:9']), JSON.stringify({ result: d.result, cands: d.cands, tc: d.toolCands }))
  await selKey('r6c3:9')
  await clickFam('chains')
  d = await read()
  check('选 r3c1:9 + r6c3:9（起点+终点）→ 数链 命中「摩天楼」（续三十七：基础链型不再报成 X链+1）+ 副标签 数链；执行后删 r1c3:9、r4c1:9（候选 -2）；不圈 pattern（toolPat=0）；选中候选清空', d.result && d.result.status === 'hit' && d.result.label === '数链' && d.result.matched === '摩天楼' && d.result.strategy === '摩天楼' && d.result.famTag === '数链' && /r1c3:9/.test(d.result.elim) && /r4c1:9/.test(d.result.elim) && d.toolPat.length === 0 && d.toolCands.length === 0 && d.cands === nx25Cands - 2, JSON.stringify({ result: d.result, pat: d.toolPat.length, cands: d.cands }))
  check('数链命中时间轴：「逻辑工具：数链（摩天楼） → 删 r1c3:9、r4c1:9」；无补全缺失候选；反馈含命中 + 已记入时间轴', d.blocks.some((b) => /^逻辑工具：数链（摩天楼） → 删 r1c3:9、r4c1:9/.test(b)) && !d.blocks.some((b) => /补全缺失候选/.test(b)) && /命中/.test(d.fb) && /已记入时间轴/.test(d.fb), JSON.stringify({ blocks: d.blocks.slice(-3), fb: d.fb.slice(0, 80) }))
  await p.quick('undo'); await sleep(560)
  d = await read()
  check('撤销 数链：r1c3:9、r4c1:9 回来（候选回到全标值）；时间轴记「撤销：逻辑工具：数链（摩天楼） → 删 …」', d.cands === nx25Cands && d.candKeys.includes('r1c3:9') && d.candKeys.includes('r4c1:9') && d.blocks.some((b) => /^撤销：逻辑工具：数链（摩天楼） → 删 /.test(b)), JSON.stringify({ cands: d.cands, blocks: d.blocks.slice(-2) }))
  // 错数字组合：r3c1:4 + r6c3:9（不是同一条 9 链）→ miss
  await selKey('r3c1:4'); await selKey('r6c3:9')
  const beforeWrong = await read()
  await clickFam('chains')
  d = await read()
  check('错数字组合（r3c1:4 + r6c3:9）→ 数链 miss：所选候选组合不构成「数链」；不改盘/不写时间轴/不提示别处；选中保留', d.result && d.result.status === 'miss' && /所选候选组合不构成「数链」/.test(d.result.text) && !/盘面其它位置/.test(d.result.text) && d.cands === beforeWrong.cands && d.steps === beforeWrong.steps && d.toolPat.length === 0 && JSON.stringify(d.toolCands) === JSON.stringify(['r3c1:4', 'r6c3:9']), JSON.stringify({ result: d.result, tc: d.toolCands }))
  await p.escape(); await sleep(220)
  // 异数链 XY链：r6c6:5 + r8c6:5 → XY链 删 5 的 4 个
  await selKey('r6c6:5'); await selKey('r8c6:5')
  await clickFam('chains')
  d = await read()
  check('选 r6c6:5 + r8c6:5 → 数链 命中「XY链」：删 r1c6:5、r2c6:5、r5c6:5、r7c6:5（候选 -4）；时间轴「逻辑工具：数链（XY链） → 删 …」', d.result && d.result.status === 'hit' && d.result.matched === 'XY链' && d.result.strategy === 'XY链' && d.result.famTag === '数链' && /r1c6:5/.test(d.result.elim) && /r7c6:5/.test(d.result.elim) && d.cands === nx25Cands - 4 && d.blocks.some((b) => /^逻辑工具：数链（XY链） → 删 /.test(b)), JSON.stringify({ result: d.result, cands: d.cands }))
  await p.quick('undo'); await sleep(560)

  // ---------- C5. 续二十二: 剩余工具（宫剩余 / 行列剩余）+ 多选格 ----------
  await p.cellSafe('r4c7'); await sleep(110); await p.cellSafe('r4c8'); await sleep(170)
  d = await read()
  check('续二十二 默认多选格（逻辑页签）：只点格 r4c7、r4c8（不点候选）→ 选中行「已选 2 格 · r4c7 r4c8」；清空所选可用；候选多选 0', /已选 2 格 · r4c7 r4c8/.test(d.selectedText) && d.opts.includes('tool:clear') && d.toolCands.length === 0, JSON.stringify({ sel: d.selectedText, tc: d.toolCands.length }))
  await clickFam('remainders')
  d = await read()
  check('续二十二 剩余工具（宫剩余）：选 r4c7、r4c8 两格 → 命中「宫剩余」（第 4 行数字 9 的剩余位置 r4c7,r4c8 同在第 3 宫）→ 删 r4c1:9、r4c2:9；时间轴「逻辑工具：剩余（宫剩余） → 删 …」', d.result && d.result.status === 'hit' && d.result.label === '剩余' && d.result.matched === '宫剩余、group剩余' && /r4c1:9/.test(d.result.elim) && /r4c2:9/.test(d.result.elim) && d.blocks.some((b) => /^逻辑工具：剩余（宫剩余\+1） → 删 /.test(b)), JSON.stringify({ result: d.result, blocks: d.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(560)
  await p.cellSafe('r3c1'); await sleep(110); await p.cellSafe('r3c2'); await sleep(170)
  await clickFam('remainders')
  d = await read()
  check('续二十二 剩余工具（行列剩余）：选 r3c1、r3c2 两格 → 命中「行列剩余」（第 3 行 4/9 的剩余位置都在第 1 宫）→ 删 r2c1:4、r2c2:4、r1c1:9、r1c2:9、r1c3:9；时间轴「逻辑工具：剩余（行列剩余） → 删 …」', d.result && d.result.status === 'hit' && d.result.label === '剩余' && d.result.matched === '行列剩余、group剩余' && /r2c1:4/.test(d.result.elim) && /r1c3:9/.test(d.result.elim) && d.blocks.some((b) => /^逻辑工具：剩余（行列剩余\+1） → 删 /.test(b)), JSON.stringify({ result: d.result, blocks: d.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(560)

  // ---------- D. 换 Nx34：翼端点（r2c5:9 + r3c4:8）→ XY-Wing；单端点 miss；4 键逐个判定 ----------
  await p.choosePuzzle('Nx34')
  await fillAll()
  const nx34Cands = (await read()).cands
  await selKey('r2c5:9')
  await clickFam('wings')
  d = await read()
  check('只选 1 个翼端点（r2c5:9）→ 翼 miss（至少 2 格）；不改盘；选中保留', d.result && d.result.status === 'miss' && /所选候选组合不构成「翼」/.test(d.result.text) && d.cands === nx34Cands && JSON.stringify(d.toolCands) === JSON.stringify(['r2c5:9']), JSON.stringify({ result: d.result, tc: d.toolCands }))
  await selKey('r3c4:8')
  await clickFam('wings')
  d = await read()
  check('选两翼端点 r2c5:9 + r3c4:8 → 翼 命中「XY-Wing」：删 r3c2:8、r3c3:8（候选 -2）；不圈 pattern；时间轴「逻辑工具：翼（Y翼） → 删 …」', d.result && d.result.status === 'hit' && d.result.label === '翼' && d.result.matched === 'XY-Wing' && d.result.strategy === 'XY-Wing' && d.result.famTag === '翼' && /r3c2:8/.test(d.result.elim) && /r3c3:8/.test(d.result.elim) && d.cands === nx34Cands - 2 && d.toolPat.length === 0 && d.blocks.some((b) => /^逻辑工具：翼（Y翼） → 删 /.test(b)), JSON.stringify({ result: d.result, cands: d.cands }))
  check('续二十四+续四十五 极简命中策略（桌面）：翼预览→执行后标签显示绿色「已执行：Y翼 ✓」（XY-Wing 极简名；结果卡仍 XY-Wing，pill 已执行）；role=status、非按钮（不再点击跳转）', d.mini && d.mini.text === '已执行：Y翼 ✓' && d.mini.status === 'executed' && d.mini.role === 'status' && d.mini.names === 'XY-Wing' && d.result && d.result.matched === 'XY-Wing', JSON.stringify({ mini: d.mini, matched: d.result && d.result.matched }))
  await p.quick('undo'); await sleep(560)
  // 续二十二: 宽容匹配（多选格）— 只选 Y-wing 的 3 格（r2c5 翼 + r2c2 枢轴 + r3c4 翼，不点候选）→ 翼 XY-Wing 命中
  await p.cellSafe('r2c5'); await sleep(110); await p.cellSafe('r2c2'); await sleep(110); await p.cellSafe('r3c4'); await sleep(170)
  const before3 = await read()
  await clickFam('wings'); await sleep(300)
  d = await read()
  check('续二十二 宽容匹配（只选 3 格）：r2c5、r2c2、r3c4 → 翼命中「XY-Wing」→ 删 r3c2:8、r3c3:8（候选 -2；多选格也能认，不再要求只选候选/只选两翼）；时间轴记「逻辑工具：翼（Y翼） → 删 …」', before3.toolCands.length === 0 && /已选 3 格 · r2c5 r2c2 r3c4/.test(before3.selectedText) && d.result && d.result.status === 'hit' && d.result.matched === 'XY-Wing' && /r3c2:8/.test(d.result.elim) && /r3c3:8/.test(d.result.elim) && d.cands === before3.cands - 2 && d.blocks.some((b) => /^逻辑工具：翼（Y翼） → 删 r3c2:8、r3c3:8$/.test(b)), JSON.stringify({ sel: before3.selectedText, result: d.result, cands: [before3.cands, d.cands], blocks: d.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(560)

  // 4 键逐个判定（Nx34，选 r2c5:9 + r3c4:8）：数对/数链/鱼 miss、翼 hit；每键都有结果卡、label 正确、无 error
  await selKey('r2c5:9'); await selKey('r3c4:8')
  const runMap = {}
  for (const [key, label] of [['subsets', '数对'], ['chains', '数链'], ['fish', '鱼'], ['wings', '翼']]) {
    await clickFam(key)
    const r = await read()
    runMap[key] = { status: r.result && r.result.status, label: r.result && r.result.label, matched: r.result && r.result.matched, elim: r.result && r.result.elim }
    if (r.result && r.result.status === 'hit') { await p.quick('undo'); await sleep(560) }
  }
  check('例行：同一选择（r2c5:9 + r3c4:8）逐个点 数对/数链/鱼/翼 都出结果卡（label 对、status ∈ hit/miss/inert；无 error、不提示别处）：翼=XY-Wing 命中，其余 miss；命中后撤销回全标', ['subsets', 'chains', 'fish'].every((k) => runMap[k].status === 'miss') && runMap.wings.status === 'hit' && runMap.wings.matched === 'XY-Wing' && ['subsets', 'chains', 'fish', 'wings'].every((k) => runMap[k].label === ({ subsets: '数对', chains: '数链', wings: '翼', fish: '鱼' })[k]) && (await read()).cands === nx34Cands, JSON.stringify(runMap))
  await p.escape(); await sleep(220)

  // ---------- E. 续三十二：ALS 完全自动化——无选区/失败不再进 A/B/C 构建器，只提示并留在工具页 ----------
  const beforeAls = await read()
  await p.click('figure [data-sb-option="family:als"]'); await sleep(460)
  d = await read()
  const fbAlsE = await p.feedbackText()
  check('ALS 键（续三十二）：无选区点 ALS → 不跳 A/B/C 构建器（无 als:group/als:generate 选项）；留工具页 7 键 + 清空所选并提示先选 A/B/C 三组所有格；仍 8 页签、无 ALS 页签，工具页签保持按下（tools*）；不改盘面/时间轴；结果卡不新增', JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools*']) && JSON.stringify(d.opts.slice(0, 8)) === JSON.stringify(['family:remainders', 'family:subsets', 'family:fish', 'family:wings', 'family:unique', 'family:chains', 'family:rings', 'family:als']) && d.opts.length === 9 && /^tool:clear/.test(d.opts[8] || '') && /先把 A\/B\/C/.test(fbAlsE) && d.cands === beforeAls.cands && d.steps === beforeAls.steps, JSON.stringify({ tabs: d.tabs, opts: d.opts, fb: fbAlsE.slice(0, 60), cands: d.cands, steps: d.steps, base: beforeAls.steps, result: d.result ? d.result.status : '' }))
  await p.click('figure [data-sb-tool="tools"]'); await sleep(340)
  d = await read()
  check('点回「工具」页签：仍 7 键 + 清空所选；棋盘/候选/时间轴不变', JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools*']) && JSON.stringify(d.fams) === JSON.stringify(expectedFams) && d.cands === nx34Cands, JSON.stringify({ tabs: d.tabs, cands: d.cands }))

  // ---------- F. 手机 390×844：8 页签 5+3、计时器卡在图标下面；5 键两行不溢出、可点 ----------
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await p.fresh(); await sleep(420)
  d = await read()
  const tM = await tGeo()
  check('手机 390×844 正式页（续二十一 顶栏单行）：默认高亮；8 页签（无 ALS 页签）；无横向溢出（scrollW==vw）；棋盘在视口内（棋盘上只有 44px 顶栏，无第二行选关/按钮行）；计时器与品牌同一行（header 内、品牌右侧、不压按钮）；头栏只露 关卡+更多（随机已去掉；桌面按钮隐藏）', JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight*', 'link', 'candcolor', 'two', 'tools']) && d.scrollW === d.vw && d.vw === 390 && d.board && d.board.b <= d.vh && tM && tM.inHeader === true && tM.row === 'brand' && tM.tr.l >= tM.brandRight - 1 && Math.abs((tM.tr.t + tM.tr.b) / 2 - (tM.brandTop + tM.brandBottom) / 2) <= 8 && tM.tr.r <= tM.ctrlLeft && tM.tr.b <= tM.hdrBottom + 1 && tM.hdrH <= 48 && tM.boardTop <= tM.hdrBottom + 14 && !tM.mobRandom && tM.mobMore && tM.mobMore.vis && tM.desktopVis === 0, JSON.stringify({ tabs: d.tabs, scrollW: d.scrollW, board: d.board, tg: tM }))
  const fnM = await p.eval(`(() => { const g = (s) => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return { fs: c.fontSize, fw: c.fontWeight, h: Math.round(r.height), sw: e.scrollWidth, cw: e.clientWidth } }; return { xy: g('figure [data-sb-option="highlight:xy"]'), clr: g('figure [data-sb-option="highlight:clear"]'), d1: g('figure [data-sb-option="highlight:1"]') } })()`)
  check('手机 390 功能键字号统一（续二十一 21:36）：高亮页 XY/清除 = 13px/650（不再跟数字键 17px），数字键保持 17px 大键；链/ALS 13px 一致', fnM.xy && fnM.xy.fs === '13px' && fnM.xy.fw === '650' && fnM.clr && fnM.clr.fs === '13px' && fnM.d1 && fnM.d1.fs === '17px', JSON.stringify(fnM))
  await p.click('figure [data-sb-tool="tools"]'); await sleep(360)
  d = await read()
  check('手机 390：逻辑键 3 列 × 3 行（数对/数链/数环；翼/鱼/剩余；唯一解/ALS/清空所选）+ 极简命中标签整行第 4 行、都可点；不溢出；8 页签（tools* 最后）', JSON.stringify(d.fams) === JSON.stringify(expectedFams) && d.scrollW === d.vw && d.opts.length === 9 && JSON.stringify(d.tabs) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'tools*']), JSON.stringify({ fams: d.fams, scrollW: d.scrollW, tabs: d.tabs }))
  const tlM = await p.eval(`(() => {
    const opts = document.querySelector('figure [data-sb-options]');
    const or = opts.getBoundingClientRect();
    const bs = [...opts.querySelectorAll(':scope > button[data-sb-option]')].map((e) => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return { id: e.getAttribute('data-sb-option'), t: e.textContent.trim(), fs: c.fontSize, fw: c.fontWeight, h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), sw: e.scrollWidth, cw: e.clientWidth } });
    const mini = opts.querySelector(':scope > [data-sb-logic-hit-mini]'); const mr = mini ? mini.getBoundingClientRect() : null;
    return { bs, mini: mini ? { text: mini.textContent.trim(), status: mini.getAttribute('data-sb-logic-hit-status'), role: mini.getAttribute('role'), t: Math.round(mr.top), b: Math.round(mr.bottom), l: Math.round(mr.left), r: Math.round(mr.right), w: Math.round(mr.width), h: Math.round(mr.height) } : null, opts: { l: Math.round(or.left), r: Math.round(or.right), w: Math.round(or.width) }, rows: [...new Set(bs.map((b) => b.y))].length, cols: [...new Set(bs.filter((b) => b.id !== 'tool:clear').map((b) => b.x))].length };
  })()`)
  check('手机 390 逻辑页（续四十/续四十五）：8 键 + 清空所选 = 3×3（13px/650、高 42、文字不截断）；按难度排序：行1 剩余/数对/鱼、行2 翼/唯一解/数链、行3 数环/ALS/清空所选；极简命中标签「命中：—」独占第 4 行整行（与选项区同宽、高 42、是按钮）；第 4 行不再与清空挤同一行', tlM.bs.length === 9 && tlM.rows === 3 && tlM.cols === 3 && tlM.bs.every((b) => b.fs === '13px' && b.fw === '650' && b.h === 42 && b.sw <= b.cw + 1) && (() => { const c = tlM.bs.find((b) => b.id === 'tool:clear'); const k = tlM.bs.find((b) => b.id === 'family:subsets'); const a = tlM.bs.find((b) => b.id === 'family:als'); return Boolean(c && k && a && tlM.mini) && Math.abs(c.w - k.w) <= 3 && c.x >= a.x + a.w + 2 && Math.abs(c.y - a.y) <= 2 && tlM.mini.t >= c.y + c.h - 1 && Math.abs(tlM.mini.l - tlM.opts.l) <= 2 && Math.abs(tlM.mini.r - tlM.opts.r) <= 2 && Math.abs(tlM.mini.w - tlM.opts.w) <= 3 && tlM.mini.h === 42 && tlM.mini.text === '命中：—' && tlM.mini.status === 'idle' && tlM.mini.role === null })() , JSON.stringify(tlM))
  // 续二十五 手机唯一解 + 命中：Nx25 全标 → 选 r3c1:9 + r6c3:9 → 先点「唯一解」（无 UR/BUG+1 → miss、不改盘/不写时间轴）→ 再点「数链」（X链、摩天楼）→ 极简标签「命中：X链+1」。
  await fillAll()
  await selKey('r3c1:9'); await selKey('r6c3:9')
  const beforeU = await read()
  await clickFam('unique')
  d = await read()
  check('手机 390「唯一解」键可用（续二十五）：Nx25 全标选 r3c1:9 + r6c3:9 → 唯一解 miss（结果卡 label=唯一解、未命中「所选候选组合不构成「唯一解」」）；不改盘、不写时间轴、选区保留', d.result && d.result.label === '唯一解' && d.result.status === 'miss' && /不构成「唯一解」/.test(d.result.text || '') && d.cands === beforeU.cands && d.steps === beforeU.steps && /已选 2 个候选/.test(d.selectedText), JSON.stringify({ result: d.result, candsSame: d.cands === beforeU.cands, steps: d.steps, sel: d.selectedText }))
  await clickFam('chains')
  const mh = await read()
  const mGeo = await p.eval(`(() => { const g = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) } }; return { chip: g('figure [data-sb-logic-hit-mini]'), res: g('figure [data-sb-logic-result]'), vh: innerHeight, scrollY: Math.round(scrollY) } })()`)
  check('手机 390 命中（续二十五/续三十七/续四十五）：数链预览执行后 → 极简标签变绿色「已执行：摩天楼 ✓」（status=executed/role=status、非按钮、不跳转；基础链型不再报成 X链+1）；标签完整在首屏内；详细命中卡仍在首屏内', mh.result && mh.result.status === 'hit' && mh.result.matched === '摩天楼' && mh.mini && mh.mini.text === '已执行：摩天楼 ✓' && mh.mini.status === 'executed' && mh.mini.role === 'status' && mh.mini.names === '摩天楼' && mGeo.chip && mGeo.chip.t >= 0 && mGeo.chip.b <= mGeo.vh && mGeo.res && mGeo.res.t >= 0 && mGeo.res.b <= mGeo.vh, JSON.stringify({ mini: mh.mini, mGeo }))
  await p.click('figure [data-sb-logic-hit-mini]'); await sleep(900)
  const mGeo2 = await p.eval(`(() => { const g = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom) } }; return { chip: g('figure [data-sb-logic-hit-mini]'), res: g('figure [data-sb-logic-result]'), vh: innerHeight, scrollY: Math.round(scrollY), text: (document.querySelector('figure [data-sb-logic-hit-mini]') || {}).textContent || '' } })()`)
  check('手机 390 点「已执行：摩天楼 ✓」标签 → 不滚动、不跳转（scrollY 与结果卡位置不变），标签仍有 ✓；不打断继续做题（详情卡已在首屏内可自行查看）', mGeo2.scrollY === mGeo.scrollY && mGeo2.res && mGeo.res && Math.abs(mGeo2.res.t - mGeo.res.t) <= 1 && mGeo2.res.t >= 0 && mGeo2.res.b <= mGeo2.vh && mGeo2.text.trim() === '已执行：摩天楼 ✓', JSON.stringify({ before: mGeo, after: mGeo2 }))

  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await p.fresh(); await sleep(320)
})


loop('solver 数独求解器 = 当前盘面下一步提示（续三十四，19:07 用户）：说明/手机更多入口、只给下一步（技巧/理由/填或删）不展示完整解、当前盘面/试填错误/撤销生效、7+ 卡死回退一格、只读不改盘、复制提示、Esc 关闭', async (p, { check }) => {
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  const pressKey = async (key, code, vk) => {
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk })
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk })
    await sleep(240)
  }
  const readSolver = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s)
    const res = q('[data-web-solver-result]')
    const modal = q('[data-web-solver-modal]')
    const txt = modal ? modal.innerText : ''
    return {
      open: !!modal, title: (q('[data-web-solver-title]') || {}).textContent || '',
      result: res ? res.getAttribute('data-web-solver-result') : null,
      kind: res ? (res.getAttribute('data-web-solver-kind') || '') : '',
      technique: res ? (res.getAttribute('data-web-solver-technique') || '') : '',
      techName: (q('[data-web-solver-technique-name]') || {}).textContent || '',
      meta: (q('[data-web-solver-meta]') || {}).textContent || '',
      explain: [...document.querySelectorAll('[data-web-solver-explain]')].map((e) => e.textContent),
      places: [...document.querySelectorAll('[data-web-solver-place]')].map((e) => e.getAttribute('data-web-solver-place')),
      elims: [...document.querySelectorAll('[data-web-solver-elim]')].map((e) => e.getAttribute('data-web-solver-elim')),
      wrong: [...document.querySelectorAll('[data-web-solver-wrong]')].map((e) => e.getAttribute('data-web-solver-wrong')),
      cells: document.querySelectorAll('[data-web-solver-cell]').length,
      hasCopy: !!q('[data-web-solver-copy]'), hasClose: !!q('[data-web-solver-close]'),
      modalText: txt, fullAnswer: /[1-9]{81}/.test(txt),
      boardValues: document.querySelectorAll('figure [data-sb-value]').length,
      helpOpen: !!q('[data-web-help-modal]'), moreOpen: !!q('[data-web-more-menu]'),
      inert: !!q('.app-header[inert]'),
      copied: window.__copied || [], status: (q('.status') || {}).textContent || '',
      image: (() => {
        const img = q('[data-web-solver-image]')
        if (!img) return null
        const r = img.getBoundingClientRect()
        return {
          src: (img.getAttribute('src') || '').slice(0, 64), complete: !!img.complete, naturalW: img.naturalWidth, naturalH: img.naturalHeight,
          w: Math.round(r.width), h: Math.round(r.height), kind: img.getAttribute('data-web-solver-image-kind') || '',
          pattern: img.getAttribute('data-web-solver-image-pattern') || '', elim: img.getAttribute('data-web-solver-image-elim') || '',
          place: img.getAttribute('data-web-solver-image-place') || '', links: img.getAttribute('data-web-solver-image-links') || '',
          wrong: img.getAttribute('data-web-solver-image-wrong') || '', save: !!q('[data-web-solver-save-image]'),
        }
      })(),
    }
  })()`)
  const openFromHelp = async () => {
    await p.click('[data-web-help-open]'); await sleep(420)
    await p.click('[data-web-help-modal] [data-web-solver-open]'); await sleep(560)
  }
  const closeSolver = async () => { await p.escape(); await sleep(320) }

  await p.fresh(); await p.choosePuzzle('Nx25'); await sleep(260)
  await p.eval(`(() => { window.__copied = []; try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied.push(String(t)); return Promise.resolve() } } }) } catch (e) {} return true })()`)

  // 续四十四（14:05 用户「电脑端怎么没有看到数独求解器的按钮，放到一级菜单里」）：顶栏一级入口「数独求解器」直接打开
  const topSolver = await p.eval(`(() => { const b = document.querySelector('[data-web-solver-top]'); if (!b) return null; const r = b.getBoundingClientRect(); const c = getComputedStyle(b); return { text: b.textContent.trim(), vis: r.width > 0 && r.height > 0 && c.display !== 'none', inControls: !!b.closest('.controls'), h: Math.round(r.height) } })()`)
  check('续四十四：电脑端顶栏一级菜单有「数独求解器」按钮（在 .controls 一级栏、≥1040px 可见、非隐藏；不用进「说明」里找）', topSolver && topSolver.text === '数独求解器' && topSolver.vis === true && topSolver.inControls === true, JSON.stringify(topSolver))
  await p.click('[data-web-solver-top]'); await sleep(600)
  let dTop = await readSolver()
  check('点顶栏「数独求解器」直接打开求解器弹层（不经过说明）：下一步提示正常（唯一余数 填 r3c4=6）、说明弹层未同时打开、header inert、只读', dTop.open === true && dTop.helpOpen === false && dTop.inert === true && dTop.result === 'hint' && dTop.places.includes('r3c4=6'), JSON.stringify({ open: dTop.open, helpOpen: dTop.helpOpen, result: dTop.result, places: dTop.places }))
  await closeSolver()

  // 1) 说明弹层：求解器新语义（按当前盘面下一步提示，不是完整答案）+ 不是逻辑工具
  await p.click('[data-web-help-open]'); await sleep(480)
  const helpNotes = await p.eval(`(() => ({ logic: (document.querySelector('[data-web-help-logic-note]') || {}).textContent || '', solver: (document.querySelector('[data-web-help-solver-note]') || {}).textContent || '', btn: !!document.querySelector('[data-web-help-modal] [data-web-solver-open]'), btnText: (document.querySelector('[data-web-help-modal] [data-web-solver-open]') || {}).textContent || '' }))()`)
  const helpStruct = await p.eval(`(() => { const m = document.querySelector('[data-web-help-modal]'); if (!m) return null; const toc = [...m.querySelectorAll('[data-web-help-toc-item]')].map((e) => ({ id: e.getAttribute('data-web-help-toc-item'), text: e.textContent.trim() })); const chapters = [...m.querySelectorAll('[data-web-help-chapter]')].map((e) => ({ id: e.getAttribute('data-web-help-chapter'), open: e.open, title: ((e.querySelector('summary') || {}).textContent || '').trim() })); return { toc, chapters, rating: (m.querySelector('[data-web-help-rating-note]') || {}).textContent || '', solverOpen: !!m.querySelector('[data-web-help-chapter="solver"][open]'), deployOpen: !!m.querySelector('[data-web-help-chapter="deploy"][open]') } })()`)
  check('续四十四：「说明」重排成分章节——顶部章节目录 7 项（快速上手/求解器/逻辑与评分/快捷键与时间轴/计时与更新/导入导出/部署 Prompt）+ 7 个可折叠 details 章节；求解器/逻辑与评分/部署章节默认展开（可直接点按钮）；评分说明含「体验参考分」与 arXiv:1403.7373 / arXiv:2507.21137 来源', helpStruct && helpStruct.toc.length === 7 && helpStruct.chapters.length === 7 && helpStruct.chapters.every((c) => c.title.length > 0) && helpStruct.solverOpen === true && helpStruct.deployOpen === true && /体验参考分/.test(helpStruct.rating) && /1403\.7373/.test(helpStruct.rating) && /2507\.21137/.test(helpStruct.rating), JSON.stringify(helpStruct && { toc: helpStruct.toc.map((x) => x.id), chapters: helpStruct.chapters, solverOpen: helpStruct.solverOpen, deployOpen: helpStruct.deployOpen }))
  check('说明弹层：逻辑工具不是数独求解器 + 求解器改为「按当前盘面状态给下一步提示（技巧/理由/要填或要删；只读；不直接给完整答案；7+ 回退一格）」', helpNotes.btn === true && /不是数独求解器/.test(helpNotes.logic) && /没识别到/.test(helpNotes.logic) && /不是逻辑工具/.test(helpNotes.solver) && /按当前盘面状态/.test(helpNotes.solver) && /下一步提示/.test(helpNotes.solver) && /不直接给完整答案/.test(helpNotes.solver) && /只读/.test(helpNotes.solver) && /7\+/.test(helpNotes.solver) && /下一步提示/.test(helpNotes.btnText), JSON.stringify({ solver: helpNotes.solver.slice(0, 90), btn: helpNotes.btnText }))

  // 2) Nx25 初始盘：下一步 = 唯一余数 填 r3c4=6；无完整解网格、无 81 位答案；只读不改盘
  await p.click('[data-web-help-modal] [data-web-solver-open]'); await sleep(560)
  let d = await readSolver()
  check('Nx25 当前盘面（24/81）→ 求解器打开：下一步提示 = 唯一余数 填 r3c4=6（技巧名+引擎理由+填格 chip）；不展示完整解/81 位答案（cells=0、fullAnswer=false）；只读不改盘（仍 24 格）；说明弹层已关闭、header inert', d.open === true && d.helpOpen === false && d.inert === true && d.result === 'hint' && d.technique === 'naked-single' && /下一步：唯一余数/.test(d.techName) && d.places.includes('r3c4=6') && d.explain.some((x) => /r3c4 只剩候选 6/.test(x)) && /24\/81/.test(d.meta) && /只读/.test(d.modalText) && d.cells === 0 && d.fullAnswer === false && d.boardValues === 24 && d.hasCopy === true, JSON.stringify({ result: d.result, tech: d.technique, places: d.places, explain: d.explain, meta: d.meta, cells: d.cells, board: d.boardValues }))
  check('求解器弹层文案：标题=下一步提示；明确不是逻辑工具 + 按当前盘面（已填+候选；未标自动补合法候选）+ 不直接给完整答案；不再有「复制完整解（81 位）」', /下一步提示/.test(d.title) && /不是数独求解器/.test(d.modalText) && /当前盘面状态/.test(d.modalText) && /不直接给完整答案/.test(d.modalText) && /复制下一步提示/.test(d.modalText) && !/复制完整解|完整解 81 位/.test(d.modalText), JSON.stringify({ title: d.title }))

  // 2b) 续三十八（用户 12:08）：「求解器的提示请用图片表示，九宫格加上标注」——提示以 <img>（SVG data URL）展示：
  // 九宫格 + 蓝框技巧格 / 绿框绿字可填格 / 红框红线待删候选 / 链；仍保留文字说明与复制/保存按钮。
  check('求解器提示改用图片（续三十八）：<img data-web-solver-image> 为 data:image/svg+xml 图片且已加载（naturalWidth>0）；Nx25 唯一余数提示图标出绿框/绿字 r3c4=6 + 模式格；有保存提示图按钮；图片完整在弹层内（w≤400）', d.image && /^data:image\/svg\+xml/.test(d.image.src) && d.image.complete && d.image.naturalW > 0 && d.image.naturalH > 0 && d.image.kind === 'hint' && d.image.place === 'r3c4=6' && /r3c4/.test(d.image.pattern) && d.image.save === true && d.image.w > 100 && d.image.w <= 402, JSON.stringify(d.image))
  check('提示图不替代文字：技巧名/理由/填格 chip 仍可见（可访问性/复制），图下有九宫格标注图例', /唯一余数/.test(d.techName) && d.places.includes('r3c4=6') && /蓝框=技巧涉及格/.test(d.modalText) && /红框\/红线=待删候选/.test(d.modalText) && /绿框\/绿字=可填格/.test(d.modalText), JSON.stringify({ tech: d.techName, places: d.places }))

  // 3) 复制提示：剪贴板拿到下一步提示（非 81 位完整解）；状态提示；弹层保持
  await p.click('[data-web-solver-copy]'); await sleep(420)
  d = await readSolver()
  const cText = (d.copied[0] || '')
  check('点「复制下一步提示」→ 剪贴板为下一步提示（含技巧/理由/r3c4=6；不是 81 位完整解、不含「完整解」）；状态「已复制下一步提示」；弹层保持打开', d.copied.length === 1 && /下一步提示/.test(cText) && /唯一余数/.test(cText) && /r3c4=6/.test(cText) && !/[1-9]{81}/.test(cText) && !/完整解/.test(cText) && /已复制下一步提示/.test(d.status) && d.open === true, JSON.stringify({ copied: cText.slice(0, 140), status: d.status }))
  await closeSolver()
  d = await readSolver()
  check('Esc 关闭求解器：弹层消失、header 解除 inert、盘面仍 24 格（只读）', d.open === false && d.inert === false && d.boardValues === 24)

  // 4) 当前盘面状态生效：应用提示（r3c4=6）后再打开，提示前进到后面的下一步（不再重复 r3c4=6）
  await p.tab('digit'); await sleep(220)
  await p.cell('r3c4'); await pressKey('6', 'Digit6', 54); await sleep(420)
  const afterApply = await p.eval(`document.querySelectorAll('figure [data-sb-value]').length`)
  await openFromHelp()
  d = await readSolver()
  check('在盘面填入提示 r3c4=6（25/81）后再打开：求解器按当前盘面给新的下一步（filled=25/81；不再提示 r3c4=6；仍有技巧/理由/action chip）；盘面未被求解器改动（25 格）', afterApply === 25 && d.result === 'hint' && /25\/81/.test(d.meta) && !d.places.includes('r3c4=6') && (d.places.length + d.elims.length) >= 1 && d.techName.length > 0 && d.boardValues === 25, JSON.stringify({ afterApply, meta: d.meta, places: d.places, elims: d.elims, tech: d.technique }))
  await closeSolver()

  // 5) 试填错误（Nx57 r1c3=5 合法但非唯一解）：先指出试填格要求撤销，不给下一步、不泄露正确数字
  await p.choosePuzzle('Nx57'); await sleep(300); await p.tab('digit'); await sleep(220)
  await p.cell('r1c3'); await pressKey('5', 'Digit5', 53); await sleep(420)
  const wrongVals = await p.eval(`document.querySelectorAll('figure [data-sb-value]').length`)
  await openFromHelp()
  d = await readSolver()
  check('Nx57 试填 r1c3=5（25 格）→ 求解器先报「1 格试填与唯一解不符」（wrong）：指出 r1c3=5、建议先撤销；提示图标红 r1c3；不输出下一步技巧/填删 chip、不泄露正确数字（无 r1c3=7）、无 81 位答案；盘面仍 25 格', wrongVals === 25 && d.result === 'wrong' && d.wrong.includes('r1c3=5') && /试填与本题唯一解不符/.test(d.modalText) && /撤销/.test(d.modalText) && d.techName === '' && d.places.length === 0 && d.elims.length === 0 && !/r1c3=7/.test(d.modalText) && d.fullAnswer === false && d.boardValues === 25 && d.hasCopy === true, JSON.stringify({ result: d.result, wrong: d.wrong, tech: d.techName, text: d.explain.map((x) => x.slice(0, 60)) }))
  await p.eval(`(() => { window.__copied = []; return true })()`)
  await p.click('[data-web-solver-copy]'); await sleep(380)
  d = await readSolver()
  const wText = d.copied[0] || ''
  check('试填错误时复制提示：含 r1c3=5 与「撤销」、不含 r1c3=7 / 81 位完整解；状态已复制下一步提示', d.copied.length === 1 && /r1c3=5/.test(wText) && /撤销/.test(wText) && !/r1c3=7/.test(wText) && !/[1-9]{81}/.test(wText), JSON.stringify({ copied: wText.slice(0, 120) }))
  await closeSolver()
  await p.quick('undo'); await sleep(480)
  const undoneVals = await p.eval(`document.querySelectorAll('figure [data-sb-value]').length`)
  await openFromHelp()
  d = await readSolver()
  check('撤销试填 r1c3=5（回 24 格）后再打开：恢复正常下一步提示（hint；Nx57 初始提示 = 唯一余数 填 r4c8=5）；不再报试填错误', undoneVals === 24 && d.result === 'hint' && d.places.includes('r4c8=5') && /24\/81/.test(d.meta) && d.wrong.length === 0, JSON.stringify({ undoneVals, result: d.result, places: d.places, tech: d.technique }))
  await closeSolver()

  // 6) 7+ 逻辑卡死态（Nx73 逻辑前缀推进后）：回退为唯一解的一格提示（只给一格，不给完整答案）
  const stalled = JSON.parse(readFileSync(new URL('../test/fixtures/r34-nx73-stalled.json', import.meta.url), 'utf8'))
  await p.importPuzzle(JSON.stringify(stalled)); await sleep(700); const stalledVals = await p.eval(`document.querySelectorAll('figure [data-sb-value]').length`)
  await openFromHelp()
  d = await readSolver()
  const fbCell = d.places[0] || ''
  check('7+ fallback 也画提示图：<img> 为 data:image/svg+xml、kind=fallback、绿框绿字标出该格；仍只给一格', d.image && /^data:image\/svg\+xml/.test(d.image.src) && d.image.complete && d.image.naturalW > 0 && d.image.kind === 'fallback' && d.image.place === fbCell, JSON.stringify({ fbCell, image: d.image }))
  check('7+ 逻辑卡死态（Nx73 前缀 38 格）→ 求解器：逻辑阶梯暂无单步（7+ 强制链/回溯级）→ fallback 只给唯一解的一格提示（1 个填格 chip、说明不是完整答案；无 81 位答案；盘面只读仍 38 格）', stalledVals === 38 && d.result === 'fallback' && d.places.length === 1 && /^r[1-9]c[1-9]=[1-9]$/.test(fbCell) && /逻辑阶梯暂无单步/.test(d.modalText) && /7\+/.test(d.modalText) && /只给这一格/.test(d.modalText) && d.fullAnswer === false && d.boardValues === 38 && d.hasCopy === true, JSON.stringify({ stalledVals, result: d.result, places: d.places, text: d.explain.map((x) => x.slice(0, 80)) }))
  await p.eval(`(() => { window.__copied = []; return true })()`)
  await p.click('[data-web-solver-copy]'); await sleep(380)
  d = await readSolver()
  const fbText = d.copied[0] || ''
  check('7+ fallback 复制提示：含该格提示与「逻辑阶梯暂无单步/只给这一格」，不含 81 位完整解', d.copied.length === 1 && fbText.includes(fbCell) && /逻辑阶梯暂无单步/.test(fbText) && /只给这一格/.test(fbText) && !/[1-9]{81}/.test(fbText) && !/完整解/.test(fbText), JSON.stringify({ copied: fbText.slice(0, 140) }))
  await closeSolver()

  // 7) 手机「更多 → 数独求解器」入口：同样给下一步提示（Nx57 初始 = 唯一余数 r4c8=5）
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await p.fresh(); await sleep(420)
  if ((await p.eval(`document.querySelector('[data-web-puzzle-picker]')?.textContent || ''`)).indexOf('Nx57') < 0) { await p.choosePuzzle('Nx57'); await sleep(420) }
  await p.click('[data-web-more-open]'); await sleep(420)
  const moreHas = await p.eval(`(() => { const it = [...document.querySelectorAll('[data-web-more-item]')].find((e) => e.getAttribute('data-web-more-item') === 'solver'); return !!it && /数独求解器/.test(it.textContent) })()`)
  await p.click('[data-web-more-item="solver"]'); await sleep(640)
  d = await readSolver()
  check('手机 390 求解器提示图自适应：<img> 已加载且不溢出（w≤366、h>0）；仍显示文字与保存按钮', d.image && d.image.complete && d.image.naturalW > 0 && d.image.w > 120 && d.image.w <= 366 && d.image.h > 100 && d.image.save === true, JSON.stringify(d.image))
  check('手机「更多 → 数独求解器」：更多面板关闭、求解器打开；Nx57 初始下一步提示 = 唯一余数 填 r4c8=5（hint，非完整解）；盘面仍 24 格、只读', moreHas === true && d.moreOpen === false && d.open === true && d.result === 'hint' && d.places.includes('r4c8=5') && d.techName.indexOf('唯一余数') >= 0 && d.cells === 0 && d.fullAnswer === false && d.boardValues === 24, JSON.stringify({ moreHas, result: d.result, places: d.places, tech: d.technique, board: d.boardValues }))
  await p.click('[data-web-solver-close]'); await sleep(320)
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(220)

  // 8) 逻辑面板提示仍强调不是求解器（求解器在说明·手机更多）
  await p.fresh(); await p.tab('tools'); await sleep(420)
  const logicNote = await p.eval(`(() => { const n = document.querySelector('figure [data-sb-toolbar-note]'); return n ? n.textContent : '' })()`)
  check('「逻辑」面板提示写明：只识别选区里成立的技巧/没识别到报未命中可手动删候选/逻辑工具不是数独求解器（求解器在说明·手机更多）', /不是数独求解器/.test(logicNote) && /没识别到/.test(logicNote) && /手动删候选/.test(logicNote) && /求解器/.test(logicNote), JSON.stringify(logicNote.slice(0, 120)))
})

loop('timerfinish 完成题目自动停止计时（续三十四，19:03/19:04 用户）：81 格全对 → 停表（已完成/冻结/按钮禁用、不灰盘、不出「继续」）；后台切换不触发暂停；撤销后自动恢复计时；暂停仍是用户主动暂停（灰盘+继续）；刷新后仍停表', async (p, { check }) => {
  const pressKey = async (key, code, vk) => {
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk })
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk })
    await sleep(240)
  }
  const readTF = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s)
    const tm = q('[data-web-timer]'), ov = q('[data-web-timer-paused-overlay]'), tg = q('[data-web-timer-toggle]'), host = q('[data-web-board-host]'), board = q('[data-sb-web-left] [data-sb-board]')
    const ocs = ov ? getComputedStyle(ov) : null, bcs = board ? getComputedStyle(board) : null
    return {
      finished: tm ? tm.getAttribute('data-web-timer-finished') : null,
      paused: tm ? tm.getAttribute('data-web-timer-paused') : null,
      sec: tm ? Number(tm.getAttribute('data-web-timer-seconds')) : null,
      state: (q('[data-web-timer-state]') || {}).textContent || '',
      aria: tm ? tm.getAttribute('aria-label') : '',
      title: tm ? tm.getAttribute('title') : '',
      cls: tm ? tm.className : '',
      toggleDisabled: tg ? tg.disabled === true : null,
      toggleAria: tg ? tg.getAttribute('aria-label') : '',
      togglePressed: tg ? tg.getAttribute('aria-pressed') : '',
      ov: !!ov,
      hostPaused: host ? host.getAttribute('data-web-timer-paused') : null,
      hostClass: host ? host.className : '',
      filter: bcs ? bcs.filter : 'none',
      valuesN: document.querySelectorAll('figure [data-sb-value]').length,
      status: (q('.status') || {}).textContent || '',
      vw: innerWidth, sw: document.documentElement.scrollWidth,
    }
  })()`)
  const setHidden = (hidden) => p.eval(`(() => { try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => ${hidden} ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange')); return true } catch (e) { return String(e) } })()`)
  const restoreVisibility = () => p.eval(`(() => { try { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); return true } catch (e) { return String(e) } })()`)

  // 80 给定 + 1 空格（r1c1 填 5 即完成）的自定义题：用真实导入 + 真实鼠标/键盘完成最后一格
  const sol = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'
  const rows = [sol.slice(0, 9), sol.slice(9, 18), sol.slice(18, 27), sol.slice(27, 36), sol.slice(36, 45), sol.slice(45, 54), sol.slice(54, 63), sol.slice(63, 72), sol.slice(72, 81)]
  rows[0] = '.' + rows[0].slice(1)
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await p.fresh(); await sleep(300)
  await p.importPuzzle(rows.join('\n')); await sleep(700); await sleep(300)
  let d = await readTF()
  check('导入 80 给定题（只剩 r1c1）→ 计时中：未完成/未暂停、无覆盖层、盘面不灰、按钮可用（暂停计时）；80 格', d.finished === 'false' && d.paused === 'false' && d.state === '计时中' && d.ov === false && d.hostPaused === 'false' && d.toggleDisabled === false && d.toggleAria === '暂停计时' && d.valuesN === 80 && d.filter === 'none', JSON.stringify(d))
  await sleep(1400)
  const before = await readTF()
  check('未完成时计时正常走秒（1.4s 后 ≥ 导入时 +1）', before.sec >= d.sec + 1 && before.finished === 'false' && before.paused === 'false', JSON.stringify({ import: d.sec, before: before.sec }))

  // 完成：填最后一格 r1c1=5
  await p.tab('digit'); await sleep(240)
  await p.cell('r1c1'); await pressKey('5', 'Digit5', 53); await sleep(760)
  d = await readTF()
  check('填最后一格 r1c1=5 → 81 格全对：自动停止计时 —— finished=true、paused=false、状态「已完成」、胶囊 is-finished/aria 含已完成、按钮禁用（aria=已完成，计时已停止）、无暂停覆盖层、盘面不灰（filter=none、host 无 is-timer-paused）、状态提示「已完成：计时已停止（用时 …）」', d.valuesN === 81 && d.finished === 'true' && d.paused === 'false' && d.state === '已完成' && /is-finished/.test(d.cls) && /已完成/.test(d.aria) && /计时已停止/.test(d.title) && d.toggleDisabled === true && d.toggleAria === '已完成，计时已停止' && d.ov === false && d.hostPaused === 'false' && !/is-timer-paused/.test(d.hostClass) && d.filter === 'none' && /已完成：计时已停止/.test(d.status), JSON.stringify({ finished: d.finished, paused: d.paused, state: d.state, aria: d.aria, toggle: d.toggleAria, dis: d.toggleDisabled, ov: d.ov, filter: d.filter, status: d.status }))
  const finAt = d
  const fc1 = await p.eval(`(() => { const q = (s) => document.querySelector(s); const v = q('[data-web-finish-verdict]'); return { open: !!q('[data-web-finish-modal]'), title: (q('[data-web-finish-title]') || {}).textContent || '', time: (q('[data-web-finish-time]') || {}).textContent || '', timerDisplay: (q('[data-web-timer-display]') || {}).textContent || '', verdict: v ? v.getAttribute('data-web-finish-verdict') : '', inert: !!q('.app-header[inert]'), timerPaused: q('[data-web-timer]') ? q('[data-web-timer]').getAttribute('data-web-timer-paused') : null, finished: q('[data-web-timer]') ? q('[data-web-timer]').getAttribute('data-web-timer-finished') : null, overlay: !!q('[data-web-timer-paused-overlay]') } })()`)
  check('完成题目自动弹「完成卡」：弹层打开、标题「完成！」、用时=冻结用时（与计时胶囊一致）、判定 same（与标准解相当）、header inert；同时停表/不灰盘/无继续覆盖层不变', fc1.open === true && /完成！/.test(fc1.title) && fc1.time !== '' && fc1.time === fc1.timerDisplay && fc1.verdict === 'same' && fc1.inert === true && fc1.finished === 'true' && fc1.timerPaused === 'false' && fc1.overlay === false, JSON.stringify(fc1))
  await p.click('[data-web-finish-close]'); await sleep(420)
  await sleep(2300)
  d = await readTF()
  check('完成后计时冻结（2.3s 后秒数不变）+ 仍无覆盖层/不灰盘/按钮禁用', d.finished === 'true' && d.sec === finAt.sec && d.paused === 'false' && d.ov === false && d.filter === 'none' && d.toggleDisabled === true, JSON.stringify({ at: finAt.sec, after: d.sec }))
  // 完成态点禁用按钮不应进入暂停/灰盘
  await p.eval(`(() => { const b = document.querySelector('[data-web-timer-toggle]'); if (b) b.click(); return true })()`); await sleep(480)
  d = await readTF()
  check('完成态点击计时按钮（禁用）：不进入暂停态、不出「继续」/灰盘（finished 仍 true、paused=false、ov=false、filter=none）', d.finished === 'true' && d.paused === 'false' && d.ov === false && d.filter === 'none' && d.state === '已完成', JSON.stringify({ finished: d.finished, paused: d.paused, ov: d.ov, state: d.state }))

  // 完成后退到后台（visibilitychange hidden）→ 不应变成暂停（不灰盘、不出继续）
  await setHidden(true); await sleep(720)
  d = await readTF()
  check('完成后退到后台（visibilitychange hidden）：不进入暂停态（paused=false、无覆盖层、不灰盘、仍「已完成」）', d.finished === 'true' && d.paused === 'false' && d.ov === false && d.filter === 'none' && d.hostPaused === 'false' && d.state === '已完成', JSON.stringify({ finished: d.finished, paused: d.paused, ov: d.ov, filter: d.filter }))
  await setHidden(false); await sleep(720)
  d = await readTF()
  check('完成态回到前台：仍「已完成」停表（不自动继续、不出继续按钮）', d.finished === 'true' && d.paused === 'false' && d.ov === false && d.sec === finAt.sec && d.state === '已完成', JSON.stringify({ sec: d.sec, finAt: finAt.sec, state: d.state }))
  await restoreVisibility(); await sleep(260)

  // 撤销 → 未完成：计时自动恢复（不重置）+ 可再暂停（暂停仍是用户主动暂停）
  await p.quick('undo'); await sleep(560)
  d = await readTF()
  check('撤销最后一格（回 80 格）→ 完成态解除：finished=false、state=计时中、按钮恢复「暂停计时」、无覆盖层；状态提示「已完成状态已撤销：计时继续」', d.valuesN === 80 && d.finished === 'false' && d.paused === 'false' && d.state === '计时中' && d.toggleDisabled === false && d.toggleAria === '暂停计时' && d.ov === false && /已完成状态已撤销/.test(d.status), JSON.stringify({ valuesN: d.valuesN, finished: d.finished, state: d.state, toggle: d.toggleAria, status: d.status }))
  const undoAt = d
  await sleep(1650)
  d = await readTF()
  check('撤销后计时自动恢复并累计（1.65s 后 ≥ 撤销时 +1，不重置）', d.finished === 'false' && d.paused === 'false' && d.sec >= undoAt.sec + 1 && d.sec >= finAt.sec, JSON.stringify({ undoAt: undoAt.sec, after: d.sec, finAt: finAt.sec }))
  // 暂停按钮仍是用户主动暂停：灰盘 + 中间「继续」；点继续恢复
  await p.click('[data-web-timer-toggle]'); await sleep(620)
  let pz = await readTF()
  check('未完成时点计时按钮仍是「暂停」语义：paused=true + 覆盖层（中间「继续」）+ 盘面灰 + 按钮 aria=继续计时', pz.paused === 'true' && pz.finished === 'false' && pz.ov === true && /grayscale\(1\)/.test(pz.filter) && pz.hostPaused === 'true' && pz.toggleAria === '继续计时', JSON.stringify({ paused: pz.paused, ov: pz.ov, filter: pz.filter, aria: pz.toggleAria }))
  await p.click('[data-web-timer-paused-overlay]'); await sleep(760)
  pz = await readTF()
  check('点中间「继续」恢复计时：覆盖层消失、盘面恢复原色、paused=false、finished=false', pz.paused === 'false' && pz.finished === 'false' && pz.ov === false && pz.filter === 'none' && pz.hostPaused === 'false', JSON.stringify({ paused: pz.paused, ov: pz.ov, filter: pz.filter }))

  // 再次完成 → 刷新：仍停表（已完成、不灰盘、不继续）+ 撤销后可恢复
  await p.cell('r1c1'); await pressKey('5', 'Digit5', 53); await sleep(700)
  d = await readTF()
  const fin2 = d
  check('再次填最后一格 r1c1=5 → 再次自动停表（finished=true、已完成、无覆盖层）', d.valuesN === 81 && d.finished === 'true' && d.paused === 'false' && d.state === '已完成' && d.ov === false && d.toggleDisabled === true, JSON.stringify({ finished: d.finished, state: d.state, sec: d.sec }))
  const fc2 = await p.eval(`(() => ({ open: !!document.querySelector('[data-web-finish-modal]'), time: (document.querySelector('[data-web-finish-time]') || {}).textContent || '' }))()`)
  check('再次完成（重填最后一格）→ 再次自动弹完成卡（用时=再次冻结用时）', fc2.open === true && /^\d{2}:\d{2}$/.test(fc2.time), JSON.stringify(fc2))
  await p.click('[data-web-finish-close]'); await sleep(420)
  await p.reload(); await sleep(900)
  d = await readTF()
  const afterReloadCard = await p.eval(`(() => ({ open: !!document.querySelector('[data-web-finish-modal]'), openBtn: !!document.querySelector('[data-web-finish-open]') }))()`)
  check('刷新已完成盘面：不自动弹完成卡（只有本次刚做完才弹），但计时条保留「完成卡」入口可重开；恢复 81 格 + 仍「已完成」停表（finished=true、paused=false、按钮禁用、无覆盖层/不灰盘）', afterReloadCard.open === false && afterReloadCard.openBtn === true && d.valuesN === 81 && d.finished === 'true' && d.paused === 'false' && d.state === '已完成' && d.toggleDisabled === true && d.ov === false && d.filter === 'none' && d.hostPaused === 'false', JSON.stringify({ valuesN: d.valuesN, finished: d.finished, paused: d.paused, state: d.state, ov: d.ov, filter: d.filter, card: afterReloadCard }))
  await sleep(2200)
  const afterReload = await readTF()
  check('刷新后完成态计时仍冻结（2.2s 后秒数不变）+ 无覆盖层', afterReload.finished === 'true' && afterReload.sec === d.sec && afterReload.ov === false && afterReload.state === '已完成', JSON.stringify({ at: d.sec, after: afterReload.sec }))
})

loop('finishcard 完成卡（续三十五，19:56 用户「完成卡片，正向激励」）：完成题目自动弹卡 —— 用时/题目难度(SE)/我的技巧难度(实际技巧最大权重)/对比结论/分享按钮；80 给定手动唯一余数=相当；71 给定先猜后自动1=更高阶（假设/试填 8.5 > SE 1.3）；分享复制文案；关闭后可重开；刷新不自动弹；撤销关闭；手机不溢出', async (p, { check }) => {
  const pressKey = async (key, code, vk) => {
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk })
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk })
    await sleep(240)
  }
  const readCard = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s)
    const t = (s) => { const e = q(s); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : '' }
    const m = q('[data-web-finish-modal]'), card = q('[data-web-finish-card]'), r = card ? card.getBoundingClientRect() : null
    const v = q('[data-web-finish-verdict]')
    return {
      open: !!m, title: t('[data-web-finish-title]'), sub: t('[data-web-finish-puzzle]'), time: t('[data-web-finish-time]'),
      puzzleDiff: t('[data-web-finish-puzzle-diff]'), userDiff: t('[data-web-finish-user-diff]'), ux: t('[data-web-finish-puzzle-ux]'),
      verdict: v ? v.getAttribute('data-web-finish-verdict') : '', verdictTitle: t('[data-web-finish-verdict-title]'), verdictText: t('[data-web-finish-verdict-text]'),
      chips: [...document.querySelectorAll('[data-web-finish-technique]')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim()),
      compare: t('[data-web-finish-compare]'), explain: t('[data-web-finish-explain]'),
      shareNote: t('[data-web-finish-share-note]'), hasShare: !!q('[data-web-finish-share]'), hasClose: !!q('[data-web-finish-close]'), openBtn: !!q('[data-web-finish-open]'),
      inert: !!q('.app-header[inert]'), timerState: t('[data-web-timer-state]'), finished: q('[data-web-timer]') ? q('[data-web-timer]').getAttribute('data-web-timer-finished') : null,
      timerPaused: q('[data-web-timer]') ? q('[data-web-timer]').getAttribute('data-web-timer-paused') : null, overlay: !!q('[data-web-timer-paused-overlay]'),
      rect: r ? { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height) } : null,
      vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, modalOpen: !!q('[data-web-finish-modal]'),
    }
  })()`)
  const resetClip = async () => p.eval(`(() => { window.__copied = []; try { Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }) } catch (e) {} try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied.push(String(t)); return Promise.resolve() } } }) } catch (e) {} return true })()`)
  const closeCard = async () => { await p.click('[data-web-finish-close]'); await sleep(420) }

  // ---------- A) 80 给定自定义题：手动填最后一格（唯一余数）→ 相当 ----------
  const sol = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'
  const rows = [sol.slice(0, 9), sol.slice(9, 18), sol.slice(18, 27), sol.slice(27, 36), sol.slice(36, 45), sol.slice(45, 54), sol.slice(54, 63), sol.slice(63, 72), sol.slice(72, 81)]
  rows[0] = '.' + rows[0].slice(1)
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await p.fresh(); await sleep(300)
  await p.importPuzzle(rows.join('\n')); await sleep(700); await sleep(300)
  await p.tab('digit'); await sleep(240); await p.cell('r1c1'); await pressKey('5', 'Digit5', 53); await sleep(950)
  let c = await readCard()
  check('填最后一格（81 格全对）→ 自动弹完成卡：标题「完成！」、用时=冻结用时 mm:ss、题目难度 SE 1.0 · 入门（自定义题现场估算）、我的技巧难度 1.0 · 入门、技巧 chip「唯一余数 1.0」、判定 same（相当）、对比行相当、分享战绩/关闭按钮；header inert；计时仍已完成/不灰盘/无继续覆盖层', c.open === true && /完成！/.test(c.title) && /^\d{2}:\d{2}$/.test(c.time) && c.puzzleDiff === 'SE 1.0 · 入门' && c.userDiff === '1.0 · 入门' && c.chips.includes('唯一余数 1.0') && /体验参考 1\.0 · 入门/.test(c.ux) && /技巧共识 1\.0/.test(c.ux) && c.verdict === 'same' && /与标准解难度相当/.test(c.verdictTitle) && /相当/.test(c.compare) && /SE 1\.0/.test(c.compare) && /标准逻辑路径/.test(c.explain) && /实际用到的技巧/.test(c.explain) && c.hasShare === true && c.hasClose === true && c.inert === true && c.finished === 'true' && c.timerPaused === 'false' && c.overlay === false && c.timerState === '已完成', JSON.stringify(c))
  // 分享：复制分享文案
  await resetClip()
  await p.click('[data-web-finish-share]'); await sleep(480)
  const sh = await p.eval(`(() => ({ copied: window.__copied || [], note: (document.querySelector('[data-web-finish-share-note]') || {}).textContent || '', status: (document.querySelector('.status') || {}).textContent || '', open: !!document.querySelector('[data-web-finish-modal]') }))()`)
  const shareTxt = sh.copied[0] || ''
  check('点「分享战绩」（无 navigator.share → 复制文案）：剪贴板含 完成/用时 mm:ss/题目难度 SE 1.0/我的技巧难度 1.0/唯一余数/相当/站点 URL；卡片内提示「已复制分享文案 ✓」+ 状态提示；弹层保持打开', sh.copied.length === 1 && /完成！/.test(shareTxt) && /用时 \d{2}:\d{2}/.test(shareTxt) && /题目难度：SE 1\.0（入门）/.test(shareTxt) && /我的技巧难度：1\.0（入门）/.test(shareTxt) && /唯一余数/.test(shareTxt) && /与标准解难度相当/.test(shareTxt) && /https?:\/\//.test(shareTxt) && /已复制分享文案/.test(sh.note) && /已复制分享文案/.test(sh.status) && sh.open === true, JSON.stringify({ copied: shareTxt.slice(0, 180), note: sh.note, status: sh.status }))
  // 关闭 → 重开（计时条「完成卡」）
  await closeCard()
  let closed = await readCard()
  check('关闭完成卡：弹层消失、header 解除 inert、计时仍已完成；计时条保留「完成卡」入口（可重开）', closed.open === false && closed.inert === false && closed.finished === 'true' && closed.openBtn === true && closed.timerState === '已完成', JSON.stringify({ open: closed.open, inert: closed.inert, openBtn: closed.openBtn, state: closed.timerState }))
  await p.click('[data-web-finish-open]'); await sleep(500)
  const re = await readCard()
  check('点计时条「完成卡」重新打开：同一完成卡（用时/难度/判定一致；不自动再次打开别的弹层）', re.open === true && re.time === c.time && re.puzzleDiff === c.puzzleDiff && re.userDiff === c.userDiff && re.verdict === 'same' && re.inert === true, JSON.stringify({ time: re.time, want: c.time, verdict: re.verdict }))
  await p.click('[data-web-finish-x]'); await sleep(380)
  // 撤销 → 完成卡入口消失、计时恢复
  await p.quick('undo'); await sleep(650)
  const afterUndo = await p.eval(`(() => ({ modal: !!document.querySelector('[data-web-finish-modal]'), openBtn: !!document.querySelector('[data-web-finish-open]'), finished: document.querySelector('[data-web-timer]').getAttribute('data-web-timer-finished'), state: (document.querySelector('[data-web-timer-state]') || {}).textContent }))()`)
  check('撤销最后一格（回 80 格）：完成卡保持关闭、「完成卡」入口消失、完成态解除（finished=false、计时中）', afterUndo.modal === false && afterUndo.openBtn === false && afterUndo.finished === 'false' && afterUndo.state === '计时中', JSON.stringify(afterUndo))
  // 重新填最后一格 → 完成卡自动弹；关闭后刷新 → 不自动弹，但可点「完成卡」重开
  await p.cell('r1c1'); await pressKey('5', 'Digit5', 53); await sleep(900)
  const again = await readCard()
  check('重新填最后一格（再次完成）→ 再次自动弹完成卡', again.open === true && again.verdict === 'same', JSON.stringify({ open: again.open, verdict: again.verdict }))
  await closeCard()
  await p.reload(); await sleep(1000)
  const reloaded = await readCard()
  check('刷新已完成盘面：不自动弹完成卡（只有本局刚做完才弹），计时仍已完成；计时条「完成卡」可重开且内容一致', reloaded.open === false && reloaded.openBtn === true && reloaded.finished === 'true' && reloaded.timerState === '已完成', JSON.stringify({ open: reloaded.open, openBtn: reloaded.openBtn, finished: reloaded.finished }))
  await p.click('[data-web-finish-open]'); await sleep(500)
  const re2 = await readCard()
  check('刷新后点「完成卡」重开：用时=冻结用时、题目难度 SE 1.0、我的技巧难度 1.0、判定相当；关闭正常', re2.open === true && re2.time === again.time && re2.puzzleDiff === 'SE 1.0 · 入门' && re2.userDiff === '1.0 · 入门' && re2.verdict === 'same', JSON.stringify({ open: re2.open, time: re2.time, again: again.time, verdict: re2.verdict }))
  await closeCard()

  // ---------- B) 71 给定自定义题：先手动猜 r5c7=7（非单数 → 假设/试填 8.5）+ 自动1 填完 → 更高阶（SE 1.3 < 8.5） ----------
  const GRID71 = '53467891.\n672..5348\n198342567\n8.9761423\n426853...\n713924856\n961537284\n287419635\n34.286..9'
  await p.importPuzzle(GRID71); await sleep(700); await sleep(300)
  await p.tab('candidate'); await sleep(240); await p.opt('candidate:fillAll'); await sleep(620)
  await p.tab('digit'); await sleep(240); await p.cell('r5c7'); await pressKey('7', 'Digit7', 55); await sleep(520)
  await p.quick('auto1'); await sleep(1200)
  await p.waitFor(`!!document.querySelector('[data-web-finish-modal]')`, 8000, 'finish card after auto1 completes')
  const hard = await readCard()
  check('71 给定题：先手动填 r5c7=7（候选 [1,7] 非单数 → 假设/试填 8.5）再自动1 填完 → 自动弹完成卡：标题含「硬核挑战成功」、题目难度 SE 1.3 · 入门、我的技巧难度 8.5 · 极限、技巧 chips「假设 / 试填 8.5」「自动1（唯一余数） 1.0」、判定 harder（你用了更高阶的技巧！/更简单的路）、对比「更高阶 +7.2」；用时 mm:ss；header inert；盘面 81', hard.open === true && /硬核挑战成功/.test(hard.title) && hard.puzzleDiff === 'SE 1.3 · 入门' && hard.userDiff === '8.5 · 极限' && /体验参考 1\.3 · 入门/.test(hard.ux) && /技巧共识 1\.3/.test(hard.ux) && hard.chips.some((x) => /假设 \/ 试填 8\.5/.test(x)) && hard.chips.some((x) => /自动1（唯一余数） 1\.0/.test(x)) && hard.verdict === 'harder' && /更高阶的技巧/.test(hard.verdictTitle) && /更简单的路/.test(hard.verdictText) && /假设 \/ 试填/.test(hard.verdictText) && /更高阶 \+7\.2/.test(hard.compare) && /^\d{2}:\d{2}$/.test(hard.time) && hard.inert === true, JSON.stringify(hard))
  await resetClip()
  await p.click('[data-web-finish-share]'); await sleep(480)
  const sh2 = await p.eval(`(() => ({ copied: window.__copied || [], note: (document.querySelector('[data-web-finish-share-note]') || {}).textContent || '' }))()`)
  const share2 = sh2.copied[0] || ''
  check('更高阶卡分享文案：含 题目难度 SE 1.3 / 我的技巧难度 8.5 / 假设 / 试填 / 挑战成功 / 更简单的路 / URL；提示已复制', sh2.copied.length === 1 && /题目难度：SE 1\.3（入门）/.test(share2) && /我的技巧难度：8\.5（极限）/.test(share2) && /假设 \/ 试填/.test(share2) && /挑战成功/.test(share2) && /更简单的路/.test(share2) && /https?:\/\//.test(share2) && /已复制分享文案/.test(sh2.note), JSON.stringify({ copied: share2.slice(0, 200), note: sh2.note }))
  // 手机视口：卡片不溢出、按钮可见可点、无横向滚动
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(700)
  const mob = await readCard()
  check('手机 390×844：完成卡在视口内（l≥0、r≤390、t≥0、b≤844）、无横向溢出、分享/关闭按钮可见；内容不丢（判定 harder、8.5、SE 1.3）', mob.open === true && mob.rect && mob.rect.l >= 0 && mob.rect.r <= mob.vw && mob.rect.t >= 0 && mob.rect.b <= mob.vh + 2 && mob.sw <= mob.vw + 1 && mob.verdict === 'harder' && mob.userDiff === '8.5 · 极限' && mob.puzzleDiff === 'SE 1.3 · 入门' && mob.hasShare === true && mob.hasClose === true, JSON.stringify({ rect: mob.rect, vw: mob.vw, vh: mob.vh, sw: mob.sw }))
  await closeCard()
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(260)
})

loop('uivis 续五十三（2026-01-02 13:05 用户「“做完”这个按钮看不到了…题目面板更新了…UI 闭环没检测到」）：UI 可见性/裁切闭环（真实鼠标 + 几何盒 + 命中测试）— 选关卡片「做过」/✓/体验/SE 全在卡片内容盒内且可命中（旧版 177px 卡宽下 做过/✓ 被 overflow:hidden 裁掉）；桌面 1280/1024 + 手机 390/360 逐卡审计；完成卡按钮在计时条可见可点；完成卡行动按钮视口内/窄屏滚动可达；全程无横向溢出', async (p, { check }) => {
  const readFileSync = (await import('node:fs')).readFileSync
  const hard5 = JSON.parse(readFileSync(new URL('../../puzzles/hard5-bank.json', import.meta.url), 'utf8'))
  const nx86 = hard5.puzzles.find((x) => x.id === 'Nx86')
  const solRows = Array.isArray(nx86.solutionRows) ? nx86.solutionRows : String(nx86.solution || '').match(/.{9}/g)
  const setVp = async (w, h, mobile = false) => { await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }); await sleep(420) }
  const openPicker = async () => { await p.click('[data-web-puzzle-picker]'); await p.waitFor(`!!document.querySelector('[data-web-picker-modal]')`, 4000, 'picker modal'); await sleep(420) }
  const centerCard = (id) => p.eval(`(() => { const card = document.querySelector('[data-web-picker-card][data-puzzle-id="${id}"]'); const sc = document.querySelector('[data-web-picker-scroll]'); if (!card || !sc) return false; const cb = card.getBoundingClientRect(), sb = sc.getBoundingClientRect(); sc.scrollTop = Math.max(0, Math.min(sc.scrollHeight - sc.clientHeight, sc.scrollTop + (cb.top - sb.top) - (sb.height - cb.height) / 2)); return true })()`)

  // 逐卡几何审计：卡内关键元素必须落在卡片 padding 内容盒内（旧版 做过 的 rect 右缘 469 > 卡右 448 → outside-card）；
  // 同时统计 做过 / ✓ / 体验+SE 徽标数量，避免"元素没了所以不越界"的假绿。
  const AUDIT_CARDS = `(() => {
    const cards = [...document.querySelectorAll('[data-web-picker-card]')];
    const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } };
    const rt = (r) => ({ l: Math.round(r.l), t: Math.round(r.t), r: Math.round(r.r), b: Math.round(r.b), w: Math.round(r.w), h: Math.round(r.h) });
    const out = { vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, count: cards.length, violations: [], attempted: [], flags: 0, checks: 0, ratings: 0 };
    for (const c of cards) {
      const cr = R(c); const cs = getComputedStyle(c);
      const padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0, padT = parseFloat(cs.paddingTop) || 0, padB = parseFloat(cs.paddingBottom) || 0;
      const content = { l: cr.l + padL, r: cr.r - padR, t: cr.t + padT, b: cr.b - padB };
      const id = c.getAttribute('data-puzzle-id');
      for (const e of c.querySelectorAll('.level-card-id,.level-card-check,.level-card-flag,.level-card-title,.level-card-dots,.level-card-se,.level-card-meta')) {
        const r = R(e);
        const inCard = r.l >= cr.l - 1 && r.r <= cr.r + 1 && r.t >= cr.t - 1 && r.b <= cr.b + 1;
        const inContent = r.l >= content.l - 1 && r.r <= content.r + 1 && r.t >= content.t - 1 && r.b <= content.b + 1;
        if (!inCard || !inContent) out.violations.push({ id, kind: !inCard ? 'outside-card' : 'outside-content', cls: String(e.className), text: (e.textContent || '').trim().slice(0, 14), rect: rt(r), card: rt(cr), content: rt(content) });
        if (e.classList.contains('level-card-flag')) out.flags += 1;
        if (e.classList.contains('level-card-check')) out.checks += 1;
        if (e.classList.contains('level-card-se')) out.ratings += 1;
      }
      if (c.scrollWidth > c.clientWidth + 1) out.violations.push({ id, kind: 'card-scrollWidth', sw: c.scrollWidth, cw: c.clientWidth });
      if (c.scrollHeight > c.clientHeight + 1) out.violations.push({ id, kind: 'card-scrollHeight', sh: c.scrollHeight, ch: c.clientHeight });
      if (c.getAttribute('data-attempted') === 'true') out.attempted.push({ id, selected: c.getAttribute('aria-current') === 'true', card: rt(cr), flag: !!c.querySelector('.level-card-flag'), check: !!c.querySelector('.level-card-check') });
    }
    return out;
  })()`

  // 卡滚到选关滚动区中间后：做过 / ✓ / 体验 / SE / 标题 / 元信息都必须在视口内、且 elementFromPoint 命中的是自己（不是被裁掉/被别的元素盖住）。
  const AUDIT_VISIBLE = `(() => {
    const id = '__ID__';
    const card = document.querySelector('[data-web-picker-card][data-puzzle-id="' + id + '"]');
    const sc = document.querySelector('[data-web-picker-scroll]');
    if (!card || !sc) return { missing: true };
    const R = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } };
    const hit = (e) => {
      if (!e) return null;
      const b = e.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const inVp = x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight;
      const h = inVp ? document.elementFromPoint(x, y) : null;
      return { rect: R(e), inVp, hitSelf: !!h && (h === e || e.contains(h)), hit: h ? (h.tagName + '.' + String(h.className).slice(0, 32)) : '' };
    };
    const sel = (s) => card.querySelector(s);
    const modal = document.querySelector('[data-web-picker-modal]');
    return { card: R(card), modal: modal ? R(modal) : null, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
      flag: hit(sel('.level-card-flag')), check: hit(sel('.level-card-check')), ux: hit(sel('[data-web-picker-rating-ux]')), se: hit(sel('[data-web-picker-rating]')),
      title: hit(sel('.level-card-title')), meta: hit(sel('.level-card-meta')), dots: hit(sel('.level-card-dots')),
      flagText: (sel('.level-card-flag') || {}).textContent || '', checkText: (sel('.level-card-check') || {}).textContent || '',
      metaText: (sel('.level-card-meta') || {}).textContent || '' };
  })()`
  const visOk = (v) => !!v && !v.missing && v.flag && v.flag.inVp && v.flag.hitSelf && v.flagText === '做过' && v.check && v.check.inVp && v.check.hitSelf && v.checkText === '✓' && v.ux && v.ux.inVp && v.ux.hitSelf && v.se && v.se.inVp && v.se.hitSelf && v.title && v.title.inVp && v.title.hitSelf && v.meta && v.meta.inVp && v.meta.hitSelf && v.dots && v.dots.inVp && v.dots.hitSelf && v.flag.rect.r <= v.card.r - 2 && v.sw <= v.vw + 1
  const visBrief = (v) => ({ card: v && v.card, flag: v && v.flag, check: v && v.check, ux: v && v.ux, se: v && v.se, meta: v && v.meta, sw: v && v.sw, vw: v && v.vw, flagText: v && v.flagText })

  // ---------- A) 选关卡片：做过的题（Nx86）在桌面 1280 / 1024 与手机 390 / 360：做过 + ✓ + 评分全可见 ----------
  await setVp(1280, 900, false)
  await p.fresh()
  await p.choosePuzzle('Nx86')
  await p.tab('digit')
  // 找第一个空格填它的正确数字（只填一格 → 做成「做过」进度；不必真做完）
  let fillCell = null
  for (let r = 0; r < 9 && !fillCell; r += 1) for (let c = 0; c < 9 && !fillCell; c += 1) {
    const cell = 'r' + (r + 1) + 'c' + (c + 1)
    const given = await p.eval(`!!document.querySelector('figure [data-sb-given="${cell}"]') || !!document.querySelector('figure [data-sb-value="${cell}"]')`)
    if (!given) fillCell = { cell, digit: String(solRows[r][c]) }
  }
  await p.cell(fillCell.cell); await p.key(fillCell.digit); await sleep(520)
  await openPicker()
  const a1280 = await p.eval(AUDIT_CARDS)
  check('选关卡片 1280：70 张卡逐元素几何审计（编号/✓/做过/标题/难度点/体验/SE/进度元信息）全部落在卡片内容盒内、卡片无内部滚动裁切（旧版 Nx86 做过 rect 426–469 超出卡右 448、✓ 474–494 同样被裁）', a1280.count === 70 && a1280.violations.length === 0 && a1280.flags === 1 && a1280.checks === 1 && a1280.ratings === 140 && a1280.attempted.length === 1 && a1280.attempted[0].id === 'Nx86' && a1280.attempted[0].selected === true, JSON.stringify({ count: a1280.count, flags: a1280.flags, checks: a1280.checks, ratings: a1280.ratings, attempted: a1280.attempted, violations: a1280.violations.slice(0, 4) }))
  await centerCard('Nx86'); await sleep(340)
  const v1280 = await p.eval(AUDIT_VISIBLE.replace('__ID__', 'Nx86'))
  check('选关卡片 1280：滚到 Nx86 后「做过」pill / ✓ / 体验 8.4 / SE 6.8 / 标题 / 难度点 / 已填 26/81 都在视口内且命中测试命中的就是自己（旧版 做过 中心命中卡本身 → 看不见）', visOk(v1280) && /已填 26\/81/.test(v1280.metaText) && v1280.modal && v1280.modal.l >= 0 && v1280.modal.r <= v1280.vw, JSON.stringify(visBrief(v1280)))

  for (const [w, h, mobile] of [[1024, 768, false], [390, 844, true], [360, 740, true]]) {
    await setVp(w, h, mobile); await sleep(420)
    const ac = await p.eval(AUDIT_CARDS)
    await centerCard('Nx86'); await sleep(360)
    const vc = await p.eval(AUDIT_VISIBLE.replace('__ID__', 'Nx86'))
    check(`选关卡片 ${w}×${h}：70 张卡 0 裁切/0 越界 + Nx86 的「做过」/✓/体验/SE/标题/元信息全部可见可命中 + 页面无横向溢出（${mobile ? '手机' : '桌面'}）`, ac.count === 70 && ac.violations.length === 0 && ac.flags === 1 && ac.checks === 1 && ac.ratings === 140 && ac.sw <= ac.vw + 1 && visOk(vc) && vc.card.l >= 0 && vc.card.r <= vc.vw && vc.modal && vc.modal.l >= 0 && vc.modal.r <= vc.vw, JSON.stringify({ cards: { count: ac.count, flags: ac.flags, checks: ac.checks, ratings: ac.ratings, sw: ac.sw, vw: ac.vw, violations: ac.violations.slice(0, 3) }, vis: visBrief(vc) }))
  }
  // 点选关卡片整卡仍可点（做过 pill 不挡点击）：真实鼠标点 Nx86 卡 → 切回该题并关闭选关
  await setVp(1280, 900, false); await sleep(280)
  await centerCard('Nx86'); await sleep(340)
  await p.click('[data-puzzle-id="Nx86"]'); await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed after card click'); await sleep(320)
  check('选关卡片：做过 / ✓ / 评分徽标可见后整卡仍可点（真实鼠标点 Nx86 卡 → 选关关闭、切到 Nx86）', await p.eval(`!document.querySelector('[data-web-picker-modal]')`) === true, 'picker closed')

  // ---------- B) 默认题面：顶栏 / 计时条无横向溢出、控件不越界 ----------
  const auditHeader = () => p.eval(`(() => {
    const vw = innerWidth, sw = document.documentElement.scrollWidth; const bad = [];
    for (const e of document.querySelectorAll('.app-header .btn, [data-web-puzzle-picker], .brand')) {
      const r = e.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0)) continue;
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (r.left < -1 || r.right > vw + 1) bad.push({ text: (e.textContent || '').trim().slice(0, 14), cls: String(e.className).slice(0, 36), l: Math.round(r.left), r: Math.round(r.right) });
    }
    return { vw, sw, bad };
  })()`)
  for (const [w, h, mobile] of [[1280, 900, false], [390, 844, true], [360, 740, true]]) {
    await setVp(w, h, mobile); await sleep(420)
    const ah = await auditHeader()
    check(`默认题面 ${w}×${h}：顶栏控件全部在视口宽度内、页面无横向溢出`, ah.bad.length === 0 && ah.sw <= ah.vw + 1, JSON.stringify(ah))
  }
  await setVp(1280, 900, false); await sleep(200)
  await p.fresh()

  // ---------- C) 完成态：计时条「完成卡」按钮在所有视口可见可点；完成卡弹层「分享战绩/关闭」在视口内（窄屏可滚动到） ----------
  const sol = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'
  const rows = [sol.slice(0, 9), sol.slice(9, 18), sol.slice(18, 27), sol.slice(27, 36), sol.slice(36, 45), sol.slice(45, 54), sol.slice(54, 63), sol.slice(63, 72), sol.slice(72, 81)]
  rows[0] = '.' + rows[0].slice(1)
  await p.importPuzzle(rows.join('\n')); await sleep(650)
  await p.tab('digit'); await p.cell('r1c1'); await p.key('5'); await sleep(900)
  await p.waitFor(`!!document.querySelector('[data-web-finish-modal]')`, 7000, 'finish modal auto open')
  await p.closeFinishCard(); await sleep(380)

  const readFinishBar = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } };
    const btn = q('[data-web-finish-open]'), timer = q('[data-web-timer]'), rowR = q('[data-web-timer-row="right"]'), rowB = q('[data-web-timer-row="brand"]');
    const hit = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; const inVp = x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight; const h = inVp ? document.elementFromPoint(x, y) : null; return { inVp, hitSelf: !!h && (h === e || e.contains(h)), hit: h ? (h.tagName + '.' + String(h.className).slice(0, 36)) : '' } };
    const row = rowR && getComputedStyle(rowR).display !== 'none' ? rowR : rowB;
    return { vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, finished: timer ? timer.getAttribute('data-web-timer-finished') : null, modal: !!q('[data-web-finish-modal]'),
      btn: btn ? { rect: R(btn), text: (btn.textContent || '').trim(), hit: hit(btn), inTimer: !!(timer && (timer === btn || timer.contains(btn))), inRow: !!(row && (row === btn || row.contains(btn))) } : null, timer: R(timer), row: R(row) };
  })()`)
  const readFinishActions = () => p.eval(`(() => {
    const m = document.querySelector('[data-web-finish-card]'); if (!m) return { open: false };
    const R = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } };
    const btns = [...m.querySelectorAll('button')].filter((e) => /分享战绩|关闭/.test(e.textContent || '')).map((e) => { const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const inVp = x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight; const h = inVp ? document.elementFromPoint(x, y) : null; return { text: (e.textContent || '').trim(), rect: R(e), inVp, hit: !!h && (h === e || e.contains(h)) }; });
    return { open: true, modal: R(m), scroll: { top: Math.round(m.scrollTop), ch: m.clientHeight, sh: m.scrollHeight }, vw: innerWidth, vh: innerHeight, btns };
  })()`)

  for (const [w, h, mobile] of [[1280, 900, false], [1024, 768, false], [820, 1180, false], [390, 844, true], [360, 740, true]]) {
    await setVp(w, h, mobile); await sleep(480)
    const b = await readFinishBar()
    const btnOk = !!b.btn && b.finished === 'true' && b.btn.text === '完成卡' && b.btn.inTimer === true && b.btn.inRow === true && b.btn.rect.l >= 0 && b.btn.rect.t >= 0 && b.btn.rect.r <= b.vw && b.btn.rect.b <= b.vh && b.btn.hit.inVp === true && b.btn.hit.hitSelf === true && b.sw <= b.vw + 1
    check(`完成态 ${w}×${h}：计时条「完成卡」按钮在计时胶囊内、视口内、命中测试命中自己（可直接点）且无横向溢出`, btnOk, JSON.stringify(b))
    // 真实鼠标点「完成卡」→ 完成卡弹层打开；分享战绩 / 关闭 在视口内（窄屏允许在弹层内滚动到）
    await p.click('[data-web-finish-open]'); await sleep(520)
    const act0 = await readFinishActions()
    let act = act0
    const direct = act0.open && act0.btns.length === 2 && act0.btns.every((x) => x.inVp && x.hit)
    if (act0.open && !direct) {
      await p.eval(`(() => { const m = document.querySelector('[data-web-finish-card]'); if (!m) return false; m.scrollTop = m.scrollHeight; return true })()`); await sleep(260)
      act = await readFinishActions()
    }
    const reach = act.open && act.btns.length === 2 && act.btns.every((x) => x.inVp && x.hit)
    check(`完成卡弹层 ${w}×${h}：点「完成卡」能重开；分享战绩 / 关闭 两个行动按钮${direct ? '直接就在视口内可点' : '在弹层内滚到底后可见可点'}（不被裁掉/不被遮住）`, reach && (w === 1280 || w === 390 ? direct === true : true), JSON.stringify({ direct, act: { modal: act.modal, btns: act.btns, scroll: act.scroll } }))
    // 关闭：真实点击关闭按钮（必要时已滚到可见）
    await p.click('[data-web-finish-close]'); await sleep(380)
    if (await p.eval(`!!document.querySelector('[data-web-finish-modal]')`)) await p.closeFinishCard()
    await sleep(200)
  }
  await setVp(1280, 900, false); await sleep(240)
  await p.closeFinishCard()
})

loop('alswxyz 续三十：ALS 按选区自动推断 A/B/C（选格/选候选；不足/不匹配如实未识别）+ WXYZ-Wings（Nx57 3166aabc 选 r2c4/r2c7/r3c5/r3c6 → 删 r3c9:5；含候选选法/撤销）', async (p, { check }) => {
  const readFileSync = (await import('node:fs')).readFileSync
  const alsPre = JSON.parse(readFileSync(new URL('../test/fixtures/r30-als-pre-state.json', import.meta.url), 'utf8'))
  const bug1 = JSON.parse(readFileSync(new URL('../test/fixtures/r26-nx57-finned.json', import.meta.url), 'utf8'))
  const knownA = ['r4c1', 'r4c4', 'r4c6', 'r4c8']
  const knownB = ['r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3']
  const knownC = ['r2c1', 'r2c2', 'r2c4', 'r2c7', 'r2c8', 'r2c9']
  const allCells = [...knownA, ...knownB, ...knownC]
  const clickFam = async (id) => {
    await p.click(`figure [data-sb-option="family:${id}"]`); await sleep(760)
    // 续四十五：数链/数环/翼 命中先预览 → 自动点执行（与旧语义一致；预览/取消专项另测）
    if (['chains', 'rings', 'wings'].includes(id) && await p.eval(`!!document.querySelector('[data-sb-tool-execute]')`)) { await p.click('[data-sb-tool-execute]'); await sleep(760) }
  }
  const cellSafeClick = async (c) => {
    const r = await p.eval(`(() => { const e = document.querySelector('figure [data-cell="${c}"]'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })()`)
    if (!r) throw new Error('missing cell ' + c)
    const pts = [[r.x + r.w / 2, r.y + r.h / 2], [r.x + 3, r.y + 3], [r.x + r.w - 3, r.y + 3], [r.x + 3, r.y + r.h - 3], [r.x + r.w - 3, r.y + r.h - 3], [r.x + r.w / 2, r.y + 3], [r.x + r.w / 2, r.y + r.h - 3], [r.x + 3, r.y + r.h / 2], [r.x + r.w - 3, r.y + r.h / 2]]
    let pick = pts[0]
    for (const [x, y] of pts) {
      const onCand = await p.eval(`(() => { const e = document.elementFromPoint(${x}, ${y}); return !!(e && e.closest && e.closest('[data-sb-candidate-hit]')) })()`)
      if (!onCand) { pick = [x, y]; break }
    }
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pick[0], y: pick[1], button: 'none' })
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pick[0], y: pick[1], button: 'left', buttons: 1, clickCount: 1 })
    await sleep(30)
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pick[0], y: pick[1], button: 'left', buttons: 0, clickCount: 1 })
    await sleep(150)
  }
  const keysOf = (elim) => String(elim || '').split(/[、,，\s]+/).filter(Boolean).sort()

  // ---------- A) ALS：只选 A/B/C 三组的格 → 打开 ALS 自动推断（不再手动分组） ----------
  await p.fresh()
  await p.importPuzzle(JSON.stringify(alsPre))
  await p.tab('tools'); await sleep(360)
  let d = await p.dom()
  const G0 = d.candidates.length
  for (const c of allCells) await cellSafeClick(c)
  await sleep(320); d = await p.dom()
  check('ALS 自动推断准备：工具页选 A/B/C 16 格（r4c1468 / r135689c3 / r2c124789 风格）', JSON.stringify(d.selection.slice().sort()) === JSON.stringify(allCells.slice().sort()), JSON.stringify({ sel: d.selection.length }))
  await p.click('figure [data-sb-option="family:als"]'); await sleep(880)
  const exA = (await p.exportState()).state; d = await p.dom()
  const alsA = Array.isArray(exA.als) && exA.als.length === 1 ? exA.als[0] : null
  check('ALS 自动推断（选格）：点 ALS → 直接推出 A/B/C（r4c1468 {1,2,5,7,8} / r135689c3 {2,3,5,6,7,8,9} / r2c124789 {2,3,4,5,6,7,9}）+ X=5 Y=9 Z=7,8 → 删 r4c3:7、r4c3:8；画 notation+legend', !!alsA && alsA.type === 'als-xy-wing' && JSON.stringify(alsA.groups.A) === JSON.stringify({ cells: knownA, digits: [1, 2, 5, 7, 8] }) && JSON.stringify(alsA.groups.B) === JSON.stringify({ cells: knownB, digits: [2, 3, 5, 6, 7, 8, 9] }) && JSON.stringify(alsA.groups.C) === JSON.stringify({ cells: knownC, digits: [2, 3, 4, 5, 6, 7, 9] }) && JSON.stringify(alsA.rc) === JSON.stringify([{ id: 'X', digit: 5, between: ['A', 'C'] }, { id: 'Y', digit: 9, between: ['B', 'C'] }]) && JSON.stringify(alsA.z) === JSON.stringify([7, 8]) && JSON.stringify(alsA.targets) === JSON.stringify([{ cell: 'r4c3', digits: [7, 8] }]) && d.als.notation > 0 && d.als.legendRows > 0 && d.als.targets.includes('r4c3'), JSON.stringify({ als: alsA && { A: alsA.groups && alsA.groups.A, B: alsA.groups && alsA.groups.B, C: alsA.groups && alsA.groups.C, rc: alsA.rc, z: alsA.z, targets: alsA.targets }, dom: d.als }))
  check('ALS 自动推断：标注层不改候选/填数/stateId（候选仍 51 格）；时间轴记「ALS：按选区推断 ALS-XY-Wing：X=5 Y=9 Z=7,8」', exA.stateId === (await p.exportState()).state.stateId && d.candidates.length === G0 && exA.als.length === 1 && d.history.blocks.some((b) => /^ALS：按选区推断 ALS-XY-Wing/.test(b.label)), JSON.stringify({ stateId: exA.stateId, cands: d.candidates.length, base: G0, blocks: d.history.blocks.map((b) => b.label) }))
  await p.quick('undo'); await sleep(560); d = await p.dom()
  check('ALS 自动推断撤销：notation 消失、export als 空、候选不变', d.als.notation === 0 && ((await p.exportState()).state.als || []).length === 0 && d.candidates.length === G0, JSON.stringify({ notation: d.als.notation, cands: d.candidates.length }))

  // ---------- B) ALS：选候选（每格 1 个候选，所在格 = A/B/C）→ 同样自动推断 ----------
  await p.fresh()
  await p.importPuzzle(JSON.stringify(alsPre))
  await p.tab('tools'); await sleep(360)
  for (const c of allCells) {
    const dg = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-candidate-hit^="${c}:"]'); return e ? Number(e.getAttribute('data-sb-candidate-hit').split(':')[1]) : 0 })()`)
    await p.cand(c, dg); await sleep(70)
  }
  await sleep(260); d = await p.dom()
  const candSel = await p.eval(`[...document.querySelectorAll('figure [data-sb-tool-cand]')].map((e) => e.getAttribute('data-sb-tool-cand'))`)
  await p.click('figure [data-sb-option="family:als"]'); await sleep(880)
  const exB = (await p.exportState()).state; d = await p.dom()
  const alsB = Array.isArray(exB.als) && exB.als.length === 1 ? exB.als[0] : null
  check('ALS 自动推断（选候选）：选 16 个候选（每格 1 个）→ 点 ALS 同样推出同一 A/B/C 与 X=5 Y=9 Z=7,8、目标 r4c3', candSel.length === 16 && !!alsB && JSON.stringify(alsB.groups.A.cells) === JSON.stringify(knownA) && JSON.stringify(alsB.groups.B.cells) === JSON.stringify(knownB) && JSON.stringify(alsB.groups.C.cells) === JSON.stringify(knownC) && JSON.stringify(alsB.rc) === JSON.stringify([{ id: 'X', digit: 5, between: ['A', 'C'] }, { id: 'Y', digit: 9, between: ['B', 'C'] }]) && JSON.stringify(alsB.targets) === JSON.stringify([{ cell: 'r4c3', digits: [7, 8] }]), JSON.stringify({ candSel: candSel.length, als: alsB && { A: alsB.groups && alsB.groups.A, rc: alsB.rc, targets: alsB.targets } }))

  // ---------- C) ALS：选区不完整（只选 A 组 4 格）→ 判定失败：不跳 A/B/C 构建页、留在工具页、保留选区；补齐 B/C 后重试成功 ----------
  await p.fresh()
  await p.importPuzzle(JSON.stringify(alsPre))
  await p.tab('tools'); await sleep(360)
  for (const c of knownA) await cellSafeClick(c)
  await sleep(260)
  await p.click('figure [data-sb-option="family:als"]'); await sleep(760)
  d = await p.dom(); const fbC = (await p.eval(`(document.querySelector('figure [data-sb-tag-feedback]') || {}).textContent || ''`)); const exC = (await p.exportState()).state
  const optsC = await p.eval(`[...document.querySelectorAll('figure [data-sb-option]')].map((e) => e.getAttribute('data-sb-option'))`)
  check('ALS 选区不完整（只选 A 组 4 格）：判定失败不硬猜——留工具页（无 als:group/als:generate 构建器选项）；反馈「ALS 判定失败…未识别到 ALS-XY-Wing」；无 notation/时间轴节点；选区保留 4 格', (exC.als || []).length === 0 && d.als.notation === 0 && /ALS 判定失败/.test(fbC) && /未识别到 ALS-XY-Wing/.test(fbC) && !optsC.some((o) => String(o).startsWith('als:group') || o === 'als:generate') && optsC.includes('family:als') && JSON.stringify(d.selection.slice().sort()) === JSON.stringify(knownA.slice().sort()) && exC.stateId === (await p.exportState()).state.stateId, JSON.stringify({ fb: fbC.slice(0, 80), sel: d.selection, opts: optsC.slice(0, 3) }))
  // 补齐 B/C 组 12 格 → 再点 ALS：自动推断成功
  for (const c of allCells) if (!knownA.includes(c)) await cellSafeClick(c)
  await sleep(260); d = await p.dom()
  await p.click('figure [data-sb-option="family:als"]'); await sleep(880)
  const exC2 = (await p.exportState()).state; d = await p.dom(); const alsC = Array.isArray(exC2.als) && exC2.als.length === 1 ? exC2.als[0] : null
  check('ALS 补选 B/C 组剩余 12 格（选区 16 格）→ 再点 ALS：自动推断成功（als 落标注 + 时间轴「ALS：按选区推断…」），不再进构建器', !!alsC && alsC.type === 'als-xy-wing' && JSON.stringify(alsC.groups.A.cells) === JSON.stringify(knownA) && d.als.notation > 0 && d.history.blocks.some((b) => /^ALS：按选区推断/.test(b.label)), JSON.stringify({ notation: d.als.notation, blocks: d.history.blocks.slice(-1) }))

  // ---------- D) WXYZ-Wings：Nx57 3166aabc 选 r2c4/r2c7/r3c5/r3c6 → 翼 hit WXYZ-Wing 删 r3c9:5 ----------
  await p.fresh()
  await p.importPuzzle(JSON.stringify(bug1))
  await p.tab('tools'); await sleep(360)
  const G1 = (await p.dom()).candidates.length
  for (const c of ['r2c4', 'r2c7', 'r3c5', 'r3c6']) await cellSafeClick(c)
  await sleep(280); d = await p.dom()
  check('WXYZ 选区准备：Nx57 3166aabc 选 r2c4/r2c7/r3c5/r3c6 四格', JSON.stringify(d.selection.slice().sort()) === JSON.stringify(['r2c4', 'r2c7', 'r3c5', 'r3c6']), JSON.stringify({ sel: d.selection }))
  await clickFam('wings'); d = await p.dom()
  const resW = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-tool-result]'); return e ? e.textContent : '' })()`)
  const wCands = d.candidates
  check('WXYZ-Wing：翼 hit 报「WXYZ-Wing」（不是 XYZ-Wing/miss），删 r3c9:5（r3c9 候选 1,7；r2c4:1/9 保留）；候选 -1；时间轴记 WXYZ', /WXYZ-Wing/.test(resW) && !wCands.includes('r3c9:5') && wCands.includes('r3c9:1') && wCands.includes('r3c9:7') && wCands.includes('r2c4:9') && wCands.length === G1 - 1 && d.history.blocks.some((b) => /WXYZ/.test(b.label)), JSON.stringify({ res: resW.slice(0, 120), cands: wCands.length, base: G1, r3c9: ['r3c9:1', 'r3c9:5', 'r3c9:7'].filter((k) => wCands.includes(k)), blocks: d.history.blocks.map((b) => b.label) }))
  await p.quick('undo'); await sleep(560); d = await p.dom()
  check('WXYZ 撤销：r3c9:5 回来（候选回 44）', d.candidates.length === G1 && d.candidates.includes('r3c9:5'), JSON.stringify({ cands: d.candidates.length, base: G1 }))

  // ---------- E) WXYZ：选候选（每格 1 个候选，所在格 = 4 格模式）→ 同样命中 ----------
  await p.fresh()
  await p.importPuzzle(JSON.stringify(bug1))
  await p.tab('tools'); await sleep(360)
  for (const [c, dg] of [['r2c4', 1], ['r2c7', 1], ['r3c5', 2], ['r3c6', 2]]) { await p.cand(c, dg); await sleep(130) }
  await sleep(240); d = await p.dom()
  await clickFam('wings'); d = await p.dom()
  const resW2 = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-tool-result]'); return e ? e.textContent : '' })()`)
  check('WXYZ-Wing（选候选）：选 r2c4:1/r2c7:1/r3c5:2/r3c6:2 → 翼 hit WXYZ-Wing 删 r3c9:5；候选 -1', /WXYZ-Wing/.test(resW2) && !d.candidates.includes('r3c9:5') && d.candidates.length === G1 - 1, JSON.stringify({ res: resW2.slice(0, 100), cands: d.candidates.length, base: G1 }))
  // ---------- F) 续三十二：W-Wing 选区带已填格（r1c5 已填 3 + r3c2、r5c3 [3,5]）→ 命中 W-Wing 删 r1c3:5（修 R28/R30 严格匹配误伤） ----------
  const wwingState = JSON.parse(readFileSync(new URL('../test/fixtures/r32-wwing-state.json', import.meta.url), 'utf8'))
  await p.fresh()
  await p.importPuzzle(JSON.stringify(wwingState))
  await p.tab('tools'); await sleep(360)
  for (const c of ['r1c5', 'r3c2', 'r5c3']) await cellSafeClick(c)
  await sleep(280); d = await p.dom()
  const wwBefore = d.candidates.slice().sort()
  await clickFam('wings'); d = await p.dom()
  const resWW = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-tool-result]'); return e ? e.textContent : '' })()`)
  check('W-Wing（续三十二修）：选区带已填格 r1c5 不再否决 → 翼 hit W-Wing（r3c2、r5c3 都是 [3,5]；3 的强链 r9c2–r9c3 / r3c1–r6c1）→ 删 r1c3:5；不是 WXYZ；候选 -1', /W-Wing/.test(resWW) && !/WXYZ/.test(resWW) && !d.candidates.includes('r1c3:5') && d.candidates.includes('r1c3:7') && d.candidates.length === wwBefore.length - 1, JSON.stringify({ res: resWW.slice(0, 120), cands: d.candidates.length, before: wwBefore.length }))
  await p.quick('undo'); await sleep(560); d = await p.dom()
  check('W-Wing 撤销：r1c3:5 回来（候选恢复原数）', d.candidates.length === wwBefore.length && d.candidates.includes('r1c3:5'), JSON.stringify({ cands: d.candidates.length }))

  // ---------- G) 续三十二：grouped 单数链（r4c2:9 = r4c6:9 - {r7c6,r8c6}:9 = r9c5:9）+ 同数字端点异数链 AIC ----------
  const chainState = JSON.parse(readFileSync(new URL('../test/fixtures/r32-chain-state.json', import.meta.url), 'utf8'))
  await p.fresh()
  await p.importPuzzle(JSON.stringify(chainState))
  await p.tab('tools'); await sleep(360)
  const G2 = (await p.dom()).candidates.length
  // 导入成功的固定 toast（.status）在底部约 4s，会盖住 r9c5 的候选点击；等它消失再点（真实用户等 toast 消失即可）。
  for (let k = 0; k < 45; k += 1) { if (!(await p.eval(`!!document.querySelector('.status')`))) break; await sleep(200) }
  for (const [c, dg] of [['r4c2', 9], ['r9c5', 9]]) { await p.cand(c, dg); await sleep(200) }
  await sleep(240); d = await p.dom()
  await clickFam('chains'); await sleep(560)
  // 续三十七：数链先预览（画链+标删数），点「执行」才真正删数；这里按新语义执行后再断言。
  if (await p.eval(`!!document.querySelector('[data-sb-tool-execute]')`)) { await p.click('[data-sb-tool-execute]'); await sleep(760) }
  d = await p.dom()
  const resCH = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-tool-result]'); return e ? e.textContent : '' })()`)
  check('grouped 单数链（续三十三）：选 r4c2:9 + r9c5:9 → 数链 hit：3 链 r4c2 = r4c6 - {r7c6,r8c6} = r9c5 删 r9c2:9，且同端点 5 链（r4c2 = r4c6 - r5c4 = {r2c4,r3c4} - r3c5 = r9c5）也被识别（不再限 3 链）；候选 -1', /分组单数链|Grouped X-Chain/.test(resCH) && /r4c2 = r4c6 - \{r7c6,r8c6\} = r9c5/.test(resCH) && /r4c2 = r4c6 - r5c4 = \{r2c4,r3c4\} - r3c5 = r9c5/.test(resCH) && !d.candidates.includes('r9c2:9') && d.candidates.includes('r5c3:9') && d.candidates.length === G2 - 1 && d.candidates.includes('r1c3:5'), JSON.stringify({ res: resCH.slice(0, 360), cands: d.candidates.length, before: G2 }))
})

loop('deployprompt 一键复制部署 Prompt（续十九 18:56）：顶栏按钮（≥1040 显示）/说明弹层/页脚（<1040）三处都能复制；提示文案、2.2s 自动复原、盘面不动、复制失败回退；/v2/ 同款；1024/768/390 响应式不溢出', async (p, { check }) => {
  const viewport = async (w, h) => { await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); await sleep(260) }
  const stubClip = (mode = 'ok') => p.eval(`(() => {
    window.__copied = [];
    try {
      if (${JSON.stringify(mode)} === 'ok') Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied.push(String(t)); return Promise.resolve() } } });
      else Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } });
    } catch (e) {}
    if (${JSON.stringify(mode)} !== 'ok') { try { document.execCommand = () => false } catch (e) {} }
    return true;
  })()`)
  const read = () => p.eval(`(() => {
    const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
    const modalOpen = !!q('[data-web-help-modal]');
    const scope = modalOpen ? '[data-web-help-modal] ' : 'details.help ';
    const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.left), y: Math.round(b.top), vis: !!(b.width && b.height) } };
    const top = q('[data-web-deploy-prompt]'), gh = q('[data-web-github-link]'), foot = q('[data-web-deploy-prompt-footer]');
    const hb = q(scope + '[data-web-deploy-prompt-copy]'), hd = q(scope + '[data-web-deploy-help]'), ta = q(scope + '[data-web-deploy-prompt-text]');
    return {
      modalOpen,
      moreOpen: !!q('[data-web-more-menu]'),
      top: top ? { text: top.textContent.trim(), copied: top.getAttribute('data-web-deploy-copied'), ...r(top) } : null,
      gh: r(gh),
      footer: foot ? { text: foot.textContent.trim(), ...r(foot) } : null,
      help: hd ? { ...r(hd), taLen: ta ? ta.value.length : -1, taHead: ta ? ta.value.slice(0, 40) : '' } : null,
      helpBtn: hb ? { text: hb.textContent.trim(), copied: hb.getAttribute('data-web-deploy-copied'), ...r(hb) } : null,
      hint: (q(scope + '.deploy-prompt-hint') || {}).textContent || '',
      copied: window.__copied || [], status: (q('.status') || {}).textContent || '',
      values: qa('figure [data-sb-value]').length, blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      scrollW: document.documentElement.scrollWidth, vw: innerWidth,
    };
  })()`)
  const scrollDeployIntoView = () => p.eval(`(() => { const el = document.querySelector('${'[data-web-help-modal] [data-web-deploy-help]'}') || document.querySelector('details.help [data-web-deploy-help]'); if (el) el.scrollIntoView({ block: 'center' }); return true })()`)
  const closeModal = async () => { await p.eval(`(() => { const b = document.querySelector('[data-web-help-modal] .modal-close'); if (b) b.click(); return true })()`); await sleep(380) }

  // ---------- A. 桌面 1280：顶栏按钮（GitHub 图标左边）→ 一键复制 ----------
  await viewport(1280, 900); await p.fresh(); await sleep(320); await stubClip('ok')
  let d = await read()
  check('1280 顶栏出现「复制部署 Prompt」按钮（在 GitHub 图标左侧、同一行；说明弹层未开、页脚隐藏）；盘面 24 给定 / 时间轴只有开始', d.top && d.top.vis && d.top.text === '复制部署 Prompt' && d.top.copied === 'false' && d.gh && d.gh.vis && Math.abs(d.top.y - d.gh.y) <= 8 && d.top.x + d.top.w <= d.gh.x + 1 && d.gh.x + d.gh.w <= 1280 && d.values === 24 && JSON.stringify(d.blocks) === JSON.stringify(['开始']) && !(d.footer && d.footer.vis), JSON.stringify({ top: d.top, gh: d.gh, footer: d.footer, values: d.values }))
  await p.click('[data-web-deploy-prompt]'); await sleep(300)
  d = await read()
  const prompt = (d.copied || [])[0] || ''
  check('点顶栏按钮 → 剪贴板收到完整部署 Prompt（>1500 字；含仓库地址 / gh repo fork --clone --default-branch-only / gh-pages Pages 配置 / npm ci && npm run build / 本地 8080 / /v2/ / 不改原仓库）', d.copied.length === 1 && prompt.length >= 1500 && prompt.includes('penglingwei/sudoku-board-dsh') && prompt.includes('gh repo fork') && prompt.includes('--default-branch-only') && prompt.includes('source[branch]=gh-pages') && prompt.includes('npm ci') && prompt.includes('npm run build') && prompt.includes('http://localhost:8080/') && prompt.includes('/v2/') && /不要.*原仓库|不要直接改原仓库/.test(prompt), JSON.stringify({ len: prompt.length, head: prompt.slice(0, 60) }))
  check('复制反馈：按钮变「已复制 ✓」（data-web-deploy-copied=true、绿色），底部状态含「已复制部署 Prompt」+ 发给 AI Agent / GitHub Pages；盘面不变（24 给定、时间轴仍只有开始，无弹层）', d.top && d.top.text === '已复制 ✓' && d.top.copied === 'true' && /已复制部署 Prompt/.test(d.status) && /AI Agent/.test(d.status) && /GitHub Pages/.test(d.status) && d.values === 24 && JSON.stringify(d.blocks) === JSON.stringify(['开始']) && d.modalOpen === false, JSON.stringify({ top: d.top, status: d.status }))
  await sleep(2450)
  d = await read()
  check('2.2s 后按钮自动复原「复制部署 Prompt」（copied=false），不再变绿', d.top && d.top.text === '复制部署 Prompt' && d.top.copied === 'false', JSON.stringify(d.top))
  // 续二十一 (21:36 bug): the transient status clears after 4.6s; a SECOND identical copy must restart
  // that timer. Old bug: same string → React state unchanged → old timer stayed and cleared the
  // second copy's status early. Copy again right after the restore, then check just past t0+4.6s.
  await p.click('[data-web-deploy-prompt]'); await sleep(260)
  const secondCopy = await p.eval(`(() => ({ n: (window.__copied || []).length }))()`)
  await sleep(2000)
  d = await read()
  check('续二十一：同一条「已复制部署 Prompt」连续两次触发时 4.6s 自动清除重新计时（第二次复制后 ~2.3s、距第一次已 >4.8s，状态仍在；旧 bug 会被第一次的定时器提前清掉）', secondCopy.n === 2 && d.copied.length === 2 && d.copied[0] === prompt && /已复制部署 Prompt/.test(d.status), JSON.stringify({ n: d.copied.length, status: d.status.slice(0, 40) }))
  await sleep(280)

  // ---------- B. 说明弹层：部署 Prompt 只读文本框 + 复制按钮 ----------
  await p.click('[data-web-help-open]'); await sleep(520)
  await scrollDeployIntoView(); await sleep(460)
  d = await read()
  check('说明弹层里有「部署 Prompt」区（可见，滚到中间）：只读 textarea 与按钮复制的完全一致（len==prompt）；提示地址形如 <用户名>.github.io/sudoku-board-dsh/；按钮「复制部署 Prompt」', d.modalOpen && d.help && d.help.vis && d.help.taLen === prompt.length && d.help.taHead.startsWith('你是一个 AI 编程 Agent') && /github\.io\/sudoku-board-dsh\//.test(d.hint) && d.helpBtn && d.helpBtn.vis && d.helpBtn.text === '复制部署 Prompt', JSON.stringify({ help: d.help, hint: d.hint, btn: d.helpBtn }))
  await p.eval(`(() => { window.__copied = []; return true })()`)
  await p.click('[data-web-help-modal] [data-web-deploy-prompt-copy]'); await sleep(340)
  d = await read()
  check('点弹层里「复制部署 Prompt」→ 剪贴板收到同一份 Prompt；按钮变「已复制 ✓」；状态栏同样提示', d.copied.length === 1 && d.copied[0] === prompt && d.helpBtn && d.helpBtn.text === '已复制 ✓' && d.helpBtn.copied === 'true' && /已复制部署 Prompt/.test(d.status), JSON.stringify({ n: d.copied.length, btn: d.helpBtn }))
  await closeModal()

  // ---------- C. /v2/ 同款顶栏按钮 ----------
  await p.navigate(new URL('v2/', p.base).href); await sleep(320); await stubClip('ok')
  d = await read()
  await p.click('[data-web-deploy-prompt]'); await sleep(300)
  d = await read()
  check('/v2/ 顶栏同样有「复制部署 Prompt」并可复制出同一份 Prompt（1855 字）+「已复制 ✓」+ 状态提示', d.top && d.top.vis && d.top.text === '已复制 ✓' && d.copied.length === 1 && d.copied[0] === prompt && /已复制部署 Prompt/.test(d.status), JSON.stringify({ top: d.top, n: d.copied.length }))

  // ---------- D. 1024×768：顶栏隐藏（无空间）；用说明弹层复制 ----------
  await viewport(1024, 768); await p.fresh(); await sleep(340); await stubClip('ok')
  d = await read()
  const top1024Hidden = !d.top || d.top.vis === false
  check('1024×768：顶栏按钮隐藏（无横向空间）；页脚隐藏；无横向溢出（scrollW==vw）；说明弹层仍可复制', top1024Hidden && d.scrollW === d.vw && d.vw === 1024, JSON.stringify({ top: d.top, scrollW: d.scrollW }))
  await p.click('[data-web-help-open]'); await sleep(520); await scrollDeployIntoView(); await sleep(460)
  await p.click('[data-web-help-modal] [data-web-deploy-prompt-copy]'); await sleep(320)
  d = await read()
  check('1024 说明弹层：部署区可见、复制成功（同一份 Prompt）、按钮变「已复制 ✓」', d.modalOpen && d.help && d.help.vis && d.copied.length === 1 && d.copied[0] === prompt && d.helpBtn && d.helpBtn.text === '已复制 ✓', JSON.stringify({ help: d.help && { vis: d.help.vis, taLen: d.help.taLen }, n: d.copied.length }))
  await closeModal()

  // ---------- E. 768×900（平板）：顶栏/弹层都没有空间 → 页脚按钮 + 说明 details ----------
  await viewport(768, 900); await p.fresh(); await sleep(340); await stubClip('ok')
  d = await read()
  const top768Hidden = !d.top || d.top.vis === false
  check('768×900：顶栏按钮隐藏；页脚出现「复制部署 Prompt」；无横向溢出', top768Hidden && d.footer && d.footer.vis && d.footer.text === '复制部署 Prompt' && d.scrollW === d.vw, JSON.stringify({ top: d.top, footer: d.footer, scrollW: d.scrollW }))
  // phone/tablet: the fixed status toast sits at the bottom — click the footer button first
  // (natural flow: page bottom), then open 使用说明 and use the in-details copy button.
  await p.eval(`window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(420)
  await p.click('[data-web-deploy-prompt-footer]'); await sleep(420)
  d = await read()
  check('768 点页脚「复制部署 Prompt」→ 复制同一份 Prompt；页脚按钮文字反馈「已复制 ✓」', d.copied.length === 1 && d.copied[0] === prompt && /已复制/.test(d.footer ? d.footer.text : '') && d.footer && d.footer.text === '已复制 ✓', JSON.stringify({ n: d.copied.length, footer: d.footer }))
  await p.eval(`(() => { window.__copied = []; const de = document.querySelector('details.help'); if (de) de.open = true; return true })()`); await sleep(420)
  await scrollDeployIntoView(); await sleep(460)
  d = await read()
  await p.click('details.help [data-web-deploy-prompt-copy]'); await sleep(360)
  d = await read()
  check('768 展开「使用说明」：部署区 + 只读 textarea（1855 字）可见，点里面复制键得到同一份 Prompt', d.help && d.help.vis && d.help.taLen === prompt.length && d.copied.length === 1 && d.copied[0] === prompt, JSON.stringify({ help: d.help && { vis: d.help.vis, taLen: d.help.taLen }, n: d.copied.length }))

  // ---------- F. 390×844（手机）：页脚按钮 + 说明 details；无横向溢出 ----------
  await viewport(390, 844); await p.fresh(); await sleep(360); await stubClip('ok')
  d = await read()
  check('390×844：顶栏按钮隐藏；页脚「复制部署 Prompt」可见；无横向溢出（scrollW==vw==390）', (!d.top || d.top.vis === false) && d.footer && d.footer.vis && d.scrollW === d.vw && d.vw === 390, JSON.stringify({ top: d.top, footer: d.footer, scrollW: d.scrollW, vw: d.vw }))
  await p.eval(`(() => { window.scrollTo(0, document.documentElement.scrollHeight); return true })()`); await sleep(420)
  await p.click('[data-web-deploy-prompt-footer]'); await sleep(340)
  d = await read()
  // 续二十一: 手机上「复制部署 Prompt」也在「更多」面板里可达（顶栏按钮隐藏后仍能一键复制）
  await p.eval(`(() => { window.scrollTo(0, 0); window.__copied = []; return true })()`); await sleep(380)
  await p.click('[data-web-more-open]'); await sleep(420)
  await p.click('[data-web-more-item="deploy"]'); await sleep(420)
  d = await read()
  check('390 手机「更多」面板 → 复制部署 Prompt：剪贴板收到同一份 Prompt、状态提示「已复制部署 Prompt」、面板自动关闭、仍无横向溢出', d.copied.length === 1 && d.copied[0] === prompt && /已复制部署 Prompt/.test(d.status) && d.moreOpen === false && d.modalOpen === false && d.scrollW === d.vw, JSON.stringify({ n: d.copied.length, status: d.status.slice(0, 36), moreOpen: d.moreOpen, scrollW: d.scrollW }))
  await p.eval(`(() => { window.scrollTo(0, document.documentElement.scrollHeight); return true })()`); await sleep(380)
  await p.eval(`(() => { window.__copied = []; const de = document.querySelector('details.help'); if (de) de.open = true; return true })()`); await sleep(380)
  await scrollDeployIntoView(); await sleep(460)
  d = await read()
  const mobHelp = d.help
  await p.click('details.help [data-web-deploy-prompt-copy]'); await sleep(340)
  d = await read()
  check('390 手机：页脚按钮与说明 details 里的复制键都能复制同一份 Prompt（textarea 1855 字可见）；仍无横向溢出', d.copied.length === 1 && d.copied[0] === prompt && mobHelp && mobHelp.taLen === prompt.length && d.scrollW === d.vw, JSON.stringify({ n: d.copied.length, help: mobHelp && { vis: mobHelp.vis, taLen: mobHelp.taLen }, scrollW: d.scrollW }))

  // ---------- G. 复制失败回退：状态提示 + 自动打开说明并滚到部署区（可手动全选复制） ----------
  await viewport(1280, 900); await p.fresh(); await sleep(340); await stubClip('fail')
  await p.click('[data-web-deploy-prompt]'); await sleep(850)
  d = await read()
  check('剪贴板不可用（writeText 拒绝 + execCommand 返回 false）：状态提示「复制失败：已打开『说明』…手动全选复制」；说明弹层自动打开并滚到部署区（textarea 可见、1855 字）；按钮「复制部署 Prompt」仍可用', /复制失败/.test(d.status) && /说明/.test(d.status) && /手动全选复制|全选复制/.test(d.status) && d.modalOpen && d.help && d.help.vis && d.help.taLen === prompt.length && d.helpBtn && d.helpBtn.vis && d.helpBtn.text === '复制部署 Prompt', JSON.stringify({ status: d.status, modalOpen: d.modalOpen, help: d.help && { vis: d.help.vis, taLen: d.help.taLen, y: d.help.y }, btn: d.helpBtn && { vis: d.helpBtn.vis, text: d.helpBtn.text } }))
  await closeModal()
  await p.fresh(); await sleep(300)
})


// ===== 续三十七（2026-12-30 11:57 用户）：ALS「执行」真实删数 · 数链先画链+标删数+「执行」/「取消」· 基础链不再 X+1 · 标注相关性 · 其它工具命中不再无删数（幽灵删数） =====
loop('r37 续三十七：ALS 执行删数；数链「画链+标删数+执行/取消」（摩天楼不再 X+1）；其它工具命中目标未标候选时幽灵删数不再无删数', async (p, { check }) => {
  const readFileSync = (await import('node:fs')).readFileSync
  const alsPre = JSON.parse(readFileSync(new URL('../test/fixtures/r30-als-pre-state.json', import.meta.url), 'utf8'))
  const clickCell = async (cell) => {
    const r = await p.eval(`(() => { const e = document.querySelector('figure [data-cell="${cell}"]'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })()`)
    if (!r) throw new Error('missing cell ' + cell)
    const pts = [[r.x + r.w / 2, r.y + r.h / 2], [r.x + 3, r.y + 3], [r.x + r.w - 3, r.y + 3], [r.x + 3, r.y + r.h - 3], [r.x + r.w - 3, r.y + r.h - 3]]
    let pick = pts[0]
    for (const [x, y] of pts) {
      const onCand = await p.eval(`(() => { const e = document.elementFromPoint(${x}, ${y}); return !!(e && e.closest && e.closest('[data-sb-candidate-hit]')) })()`)
      if (!onCand) { pick = [x, y]; break }
    }
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pick[0], y: pick[1], button: 'none' })
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pick[0], y: pick[1], button: 'left', buttons: 1, clickCount: 1 })
    await sleep(30)
    await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pick[0], y: pick[1], button: 'left', buttons: 0, clickCount: 1 })
    await sleep(150)
  }
  const chainsProbe = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s)
    const f = document.querySelector('figure')
    const tr = q('[data-sb-tool-result]')
    return {
      status: tr && tr.getAttribute('data-sb-tool-status'), names: tr && tr.getAttribute('data-sb-tool-matched'),
      elim: tr && tr.getAttribute('data-sb-tool-elim'), exec: tr && tr.getAttribute('data-sb-tool-executed'),
      text: tr ? tr.textContent.replace(/\\s+/g, ' ').trim() : '',
      hasExecBtn: !!q('[data-sb-tool-execute]'), hasCancelBtn: !!q('[data-sb-tool-cancel]'),
      lelims: [...f.querySelectorAll('[data-sb-logic-elim]')].map((e) => e.getAttribute('data-sb-logic-elim') + ':' + e.getAttribute('data-sb-logic-elim-state')).sort(),
      pat: [...f.querySelectorAll('[data-sb-logic-pattern-cell]')].map((e) => e.getAttribute('data-sb-logic-pattern-cell')).sort(),
      chainLines: f.querySelectorAll('[data-sb-link-shape]').length,
      cand1: !!f.querySelector('[data-sb-candidate-hit="r1c3:9"]'), cand2: !!f.querySelector('[data-sb-candidate-hit="r4c1:9"]'), sy: Math.round(scrollY),
      mini: (() => { const m = q('[data-sb-logic-hit-mini]'); return m ? { text: m.textContent.trim(), status: m.getAttribute('data-sb-logic-hit-status'), role: m.getAttribute('role'), exec: m.getAttribute('data-sb-tool-execute'), tag: m.tagName, aria: m.getAttribute('aria-label') || '', title: m.getAttribute('title') || '' } : null })(),
    }
  })()`)

  // A) 数链：Nx25 全标，选起点 r3c1:9 + 终点 r6c3:9 → 只命中「摩天楼」（不再 X链+1），先预览不删数
  await p.fresh(); await sleep(280)
  await p.tab('candidate'); await sleep(300)
  await p.click('figure [data-sb-option="candidate:fillAll"]'); await sleep(760)
  await p.tab('tools'); await sleep(420)
  await p.click('figure [data-sb-candidate-hit="r3c1:9"]'); await sleep(180)
  await p.click('figure [data-sb-candidate-hit="r6c3:9"]'); await sleep(240)
  await p.click('figure [data-sb-option="family:chains"]'); await sleep(900)
  let pv = await chainsProbe()
  let ex = await p.exportState()
  let d = await p.dom()
  check('数链基础名修复（续三十七）：只选起点+终点（Nx25 r3c1:9 + r6c3:9）→ 只报「摩天楼」（不再 X链+1 / 不并列 X链/AIC）', pv.status === 'preview' && pv.names === '摩天楼' && /摩天楼/.test(pv.text) && !/X链\+1|X链、/.test(pv.text), JSON.stringify({ status: pv.status, names: pv.names, text: pv.text.slice(0, 140) }))
  check('数链先画链+标删数（预览，不自动应用）：3 条链线 + 4 个模式格框 + 2 个待删候选红框/红线；候选仍在（r1c3:9/r4c1:9 未删）；时间轴无「逻辑工具」节点', pv.hasExecBtn && pv.hasCancelBtn && pv.chainLines >= 3 && pv.pat.length === 4 && pv.lelims.join(',') === 'r1c3:9:present,r4c1:9:present' && pv.cand1 && pv.cand2 && !d.history.blocks.some((b) => /逻辑工具：/.test(b.label || '')), JSON.stringify({ lines: pv.chainLines, pat: pv.pat, elims: pv.lelims, cand1: pv.cand1, cand2: pv.cand2, hist: d.history.blocks.map((b) => b.label) }))
  check('数链预览结果卡：状态「待执行」+ 文案含删 r1c3:9、r4c1:9 + 执行/取消按钮；有说明（摩天楼结构）', /删 r1c3:9/.test(pv.text) && /r4c1:9/.test(pv.text) && /执行/.test(pv.text) && /摩天楼结构/.test(pv.text), pv.text.slice(0, 220))
  // 续四十一：极简命中标签本身做成执行按钮（「命中：摩天楼」= 按钮，点一下直接执行；不再只是滚到结果卡）
  check('续四十一+续四十五：预览时极简标签就是「命中：摩天楼 执行 ▶」执行按钮——真 <button>（tag=BUTTON、role=button）、data-sb-tool-execute=mini、文案含独立「执行 ▶」徽标、title/aria 写明直接执行删数；不是「待执行：」纯文本', pv.mini && pv.mini.text === '命中：摩天楼 执行 ▶' && pv.mini.status === 'preview' && pv.mini.tag === 'BUTTON' && pv.mini.role === 'button' && pv.mini.exec === 'mini' && /直接执行|点一下执行/.test(pv.mini.title) && /执行：摩天楼/.test(pv.mini.aria), JSON.stringify(pv.mini))
  // 续四十二：预览还没执行时按撤销（Z）→ 优先撤销「这次识别」：取消预览、盘面不变、不记时间轴
  await p.quick('undo'); await sleep(600)
  const cancelPreviewProbe = await chainsProbe(); const cancelPreviewEx = await p.exportState(); const cancelPreviewDom = await p.dom()
  check('续四十二：预览未执行时按撤销 → 撤销这次识别：预览链/模式框/红框消失、候选 r1c3:9/r4c1:9 仍在、时间轴不新增节点（不往回撤盘面）', cancelPreviewProbe.lelims.length === 0 && cancelPreviewProbe.pat.length === 0 && cancelPreviewProbe.chainLines === 0 && cancelPreviewProbe.status !== 'preview' && cancelPreviewEx.state.candidates.r1c3.indexOf(9) >= 0 && cancelPreviewEx.state.candidates.r4c1.indexOf(9) >= 0 && cancelPreviewDom.history.blocks.length === 2, JSON.stringify({ probe: cancelPreviewProbe, blocks: cancelPreviewDom.history.blocks, r1c3: cancelPreviewEx.state.candidates.r1c3 }))
  // 重新预览 → 点「命中：摩天楼」极简按钮直接执行
  // 续四十六：撤销预览 / 取消都保留选区（r3c1:9 + r6c3:9 仍选中），直接再点数链即可重新预览；
  // 旧版在这里重选两个候选（因旧版预览会清空选区）→ 现在会把已选候选点掉。
  await p.click('figure [data-sb-option="family:chains"]'); await sleep(900)
  const pv2 = await chainsProbe()
  await p.click('figure [data-sb-logic-hit-mini]'); await sleep(820)
  pv = await chainsProbe(); ex = await p.exportState(); d = await p.dom()
  check('点极简「命中：摩天楼 执行 ▶」直接执行（续四十一/四十五）：真实删数（r1c3/r4c1 的候选 9 消失；候选数 223→221）；结果卡「已执行」；时间轴记「逻辑工具：数链（摩天楼） → 删 r1c3:9、r4c1:9」；极简标签变成绿色「已执行：摩天楼 ✓」状态（SPAN、role=status、非按钮/无执行属性），且不滚动跳转', pv2.mini && pv2.mini.exec === 'mini' && pv.status === 'hit' && pv.exec === 'true' && !pv.cand1 && !pv.cand2 && d.history.blocks.some((b) => /^逻辑工具：数链（摩天楼） → 删 r1c3:9、r4c1:9/.test(b.label || '')) && pv.mini && pv.mini.text === '已执行：摩天楼 ✓' && pv.mini.status === 'executed' && pv.mini.tag === 'SPAN' && pv.mini.role === 'status' && !pv.mini.exec && pv.sy === pv2.sy, JSON.stringify({ status: pv.status, exec: pv.exec, ex: pv.elim, mini: pv.mini, sy: [pv2.sy, pv.sy] }))
  check('续四十二：执行后工具产生的 notation 清掉——无幽灵红框/删除线、无模式格框、无预览链（lelims/pat/chainLines=0）；盘面候选 9 已删；结果卡保留文字', pv.lelims.length === 0 && pv.pat.length === 0 && pv.chainLines === 0 && ex.state.candidates.r1c3.indexOf(9) < 0 && ex.state.candidates.r4c1.indexOf(9) < 0, JSON.stringify({ elims: pv.lelims, pat: pv.pat, lines: pv.chainLines }))
  // 撤销 → 恢复候选 & 清预览标记
  await p.quick('undo'); await sleep(700)
  const undoEx = await p.exportState(); const undoProbe = await p.eval(`(() => { const f = document.querySelector('figure'); return { lelims: f.querySelectorAll('[data-sb-logic-elim]').length, pat: f.querySelectorAll('[data-sb-logic-pattern-cell]').length, lines: f.querySelectorAll('[data-sb-link-shape]').length, c1: !!f.querySelector('[data-sb-candidate-hit="r1c3:9"]'), c2: !!f.querySelector('[data-sb-candidate-hit="r4c1:9"]') } })()`)
  const undoDom = await p.dom()
  check('撤销「执行」：候选 r1c3:9/r4c1:9 恢复；工具标注清除（无幽灵/无模式框/无链线）；时间轴出现「撤销：逻辑工具：数链（摩天楼）…」', undoEx.state.candidates.r1c3.indexOf(9) >= 0 && undoEx.state.candidates.r4c1.indexOf(9) >= 0 && undoProbe.lelims === 0 && undoProbe.pat === 0 && undoProbe.lines === 0 && undoProbe.c1 && undoProbe.c2 && undoDom.history.blocks.some((b) => /^撤销：逻辑工具：数链（摩天楼）/.test(b.label || '')), JSON.stringify({ probe: undoProbe, r1c3: undoEx.state.candidates.r1c3, last: undoDom.history.blocks[undoDom.history.blocks.length - 1] }))
  // B) 取消：预览后点取消 → 盘面不变、无逻辑工具节点
  await p.click('figure [data-sb-candidate-hit="r3c1:9"]'); await sleep(180)
  await p.click('figure [data-sb-candidate-hit="r6c3:9"]'); await sleep(220)
  await p.click('figure [data-sb-option="family:chains"]'); await sleep(900)
  pv = await chainsProbe()
  const histBeforeCancel = (await p.dom()).history.blocks.length
  await p.click('[data-sb-tool-cancel]'); await sleep(650)
  const cancelEx = await p.exportState(); const cancelProbe = await chainsProbe(); const cancelDom = await p.dom()
  check('点「取消」：盘面候选不变（r1c3:9/r4c1:9 仍在）、链/红框预览消失、无新时间轴节点', cancelEx.state.candidates.r1c3.indexOf(9) >= 0 && cancelEx.state.candidates.r4c1.indexOf(9) >= 0 && cancelProbe.lelims.length === 0 && cancelDom.history.blocks.length === histBeforeCancel && /取消/.test(cancelProbe.text), JSON.stringify({ elims: cancelProbe.lelims, hist: cancelDom.history.blocks.length, before: histBeforeCancel, text: cancelProbe.text.slice(0, 80) }))

  // C) ALS：r30 fixture 选 16 格 → 推断 ALS；点工具条「执行」→ 真正删 r4c3:7、r4c3:8；保留标注；撤销恢复
  const knownA = ['r4c1', 'r4c4', 'r4c6', 'r4c8']
  const knownB = ['r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3']
  const knownC = ['r2c1', 'r2c2', 'r2c4', 'r2c7', 'r2c8', 'r2c9']
  const allCells = [...knownA, ...knownB, ...knownC]
  await p.fresh()
  await p.importPuzzle(JSON.stringify(alsPre))
  await p.tab('tools'); await sleep(360)
  const d0 = await p.dom()
  for (const c of allCells) await clickCell(c)
  await sleep(300)
  await p.click('figure [data-sb-option="family:als"]'); await sleep(880)
  const alsBefore = await p.dom(); const exAls0 = (await p.exportState()).state
  const alsCands0 = exAls0.candidates.r4c3 ? exAls0.candidates.r4c3.slice() : []
  const alsViewOpts = await p.eval(`[...document.querySelectorAll('figure [data-sb-option]')].map((e) => ({ id: e.getAttribute('data-sb-option'), text: e.textContent.trim() }))`)
  check('ALS 推断后：标注存在（1 个 ALS 标注，目标 r4c3:7/r4c3:8）、候选尚未删除；工具条无子菜单——只有一个「命中：ALS-XY-Wing」按钮（als:execute，点一下即执行）', Array.isArray(exAls0.als) && exAls0.als.length === 1 && alsBefore.als.targets.includes('r4c3') && alsBefore.als.notation > 0 && alsCands0.includes(7) && alsCands0.includes(8) && alsViewOpts.length === 1 && alsViewOpts[0].id === 'als:execute' && alsViewOpts[0].text === '命中：ALS-XY-Wing', JSON.stringify({ r4c3: alsCands0, als: exAls0.als && exAls0.als.length, opts: alsViewOpts }))
  await p.click('figure [data-sb-option="als:execute"]'); await sleep(860)
  const exAls1 = (await p.exportState()).state; const alsAfter = await p.dom()
  check('点「命中：ALS-XY-Wing」：真实删数——r4c3 的 7/8 候选消失；时间轴记「执行 ALS 删数：r4c3:7、r4c3:8」；续四十二：执行后 ALS 标注/ghost 清除（als 空、notation=0、盘面不再画 ALS）', Array.isArray(exAls1.candidates.r4c3) && exAls1.candidates.r4c3.indexOf(7) < 0 && exAls1.candidates.r4c3.indexOf(8) < 0 && (!Array.isArray(exAls1.als) || exAls1.als.length === 0) && alsAfter.als.notation === 0 && alsAfter.history.blocks.some((b) => /^执行 ALS 删数：r4c3:7、r4c3:8/.test(b.label || '')), JSON.stringify({ r4c3: exAls1.candidates.r4c3, als: exAls1.als && exAls1.als.length, notation: alsAfter.als.notation, blocks: alsAfter.history.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(700)
  const exAls2 = (await p.exportState()).state; const alsUndo = await p.dom()
  check('续四十二：ALS 执行可撤销——撤销后 r4c3 的 7/8 候选恢复，并且 ALS 标注同样清除（als 空、notation=0，不再回到识别态标注）', exAls2.candidates.r4c3.includes(7) && exAls2.candidates.r4c3.includes(8) && (!Array.isArray(exAls2.als) || exAls2.als.length === 0) && alsUndo.als.notation === 0, JSON.stringify({ r4c3: exAls2.candidates.r4c3, als: exAls2.als && exAls2.als.length, notation: alsUndo.als.notation }))

  // D) 其它工具：部分候选盘（只标了链两端）→ 命中不再「无删数」：目标未标候选以幽灵红框/删除线标出并计入删数清单/时间轴注记
  await p.fresh(); await sleep(280)
  await p.tab('candidate'); await sleep(300)
  await clickCell('r3c1'); await p.key('9'); await sleep(160)
  await clickCell('r6c3'); await p.key('9'); await sleep(220)
  const partial0 = await p.dom()
  await p.tab('tools'); await sleep(360)
  await p.click('figure [data-sb-candidate-hit="r3c1:9"]'); await sleep(170)
  await p.click('figure [data-sb-candidate-hit="r6c3:9"]'); await sleep(220)
  await p.click('figure [data-sb-option="family:chains"]'); await sleep(900)
  pv = await chainsProbe()
  check('部分候选盘（只标 r3c1:9/r6c3:9）数链预览：待删目标 r1c3:9/r4c1:9 未标记 → 以幽灵红框/虚线删除线标出（ghost，state=ghost），不再无标记无提示', pv.status === 'preview' && pv.lelims.join(',') === 'r1c3:9:ghost,r4c1:9:ghost' && /删 r1c3:9/.test(pv.text) && /r4c1:9/.test(pv.text), JSON.stringify({ elims: pv.lelims, text: pv.text.slice(0, 180) }))
  await p.click('figure [data-sb-logic-hit-mini]'); await sleep(800)
  pv = await chainsProbe(); const partialAfter = await p.exportState(); const partialDom = await p.dom()
  check('部分候选盘执行（点极简「命中：摩天楼」）：目标未标记 → 不算「无删数」：结果卡列出 r1c3:9/r4c1:9 并注明原本未标记、时间轴记注记「目标候选未标记」；已标候选保留；续四十二：执行后幽灵/预览标注清除（lelims=0、无链线）', pv.status === 'hit' && /原本未标记/.test(pv.text) && /r1c3:9/.test(pv.text) && partialAfter.state.candidates.r3c1.includes(9) && partialAfter.state.candidates.r6c3.includes(9) && pv.lelims.length === 0 && pv.chainLines === 0 && partialDom.history.blocks.some((b) => /逻辑工具：数链（摩天楼）/.test(b.label || '') && /目标候选未标记/.test(b.label || '')), JSON.stringify({ elims: pv.lelims, text: pv.text.slice(0, 160), blocks: partialDom.history.blocks.slice(-2) }))
})

loop('r46 续四十六：Nx65 同格非双值格 AIC/异数环（r8c6:1+r8c6:4 → 数链异数链删 r8c6:6；数环异数环删 r1c6:6/r7c6:1/r8c6:6）；数链/数环连点两次一致；执行后清选区；空选区不再按双色网凑链', async (p, { check }) => {
  const st = JSON.parse(readFileSync(new URL('../test/fixtures/r46-nx65-fd534ac9.json', import.meta.url), 'utf8'))
  const rd = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const qa = (s) => [...document.querySelectorAll(s)]
    const m = q('[data-sb-logic-hit-mini]'); const tr = q('figure [data-sb-tool-result]')
    return {
      mini: m ? { text: m.textContent.trim(), tag: m.tagName, status: m.getAttribute('data-sb-logic-hit-status'), exec: m.getAttribute('data-sb-tool-execute'), role: m.getAttribute('role') } : null,
      result: tr ? { status: tr.getAttribute('data-sb-tool-status'), matched: tr.getAttribute('data-sb-tool-matched'), elim: tr.getAttribute('data-sb-tool-elim') || '' } : null,
      pat: qa('figure [data-sb-logic-pattern-cell]').length,
      links: qa('figure [data-sb-link-shape]').length,
      elims: qa('figure [data-sb-logic-elim]').map((e) => e.getAttribute('data-sb-logic-elim') + ':' + e.getAttribute('data-sb-logic-elim-state')).sort(),
      candN: qa('figure [data-sb-candidate]').length,
      tc: qa('figure [data-sb-tool-cand]').map((e) => e.getAttribute('data-sb-tool-cand')).sort(),
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      hasExec: !!q('[data-sb-tool-execute]'), hasCancel: !!q('[data-sb-tool-cancel]'),
    }
  })()`)
  const keysOf = (elim) => String(elim || '').split(/[、,，\s]+/).filter(Boolean).sort()
  const clickFam = async (id) => { await p.click(`figure [data-sb-option="family:${id}"]`); await sleep(900) }
  const clickMini = async () => { await p.click('[data-sb-tool-execute]'); await sleep(900) }
  const pickPair = async () => { await p.cand('r8c6', 1); await p.cand('r8c6', 4); await sleep(360) }
  const samePreview = (a, b) => a.mini && b.mini && a.mini.text === b.mini.text && a.mini.tag === b.mini.tag && a.result && b.result && a.result.status === b.result.status && a.result.matched === b.result.matched && a.result.elim === b.result.elim && a.links === b.links && a.pat === b.pat && JSON.stringify(a.tc) === JSON.stringify(b.tc) && a.candN === b.candN && JSON.stringify(a.blocks) === JSON.stringify(b.blocks)

  await p.fresh(); await sleep(300)
  await p.importPuzzle(JSON.stringify(st)); await p.tab('tools'); await sleep(360)
  const G0 = (await rd()).candN
  await pickPair()
  let d = await rd()
  check('导入 Nx65 fd534ac9（130 候选）并点选 r8c6:1 + r8c6:4', G0 === 130 && JSON.stringify(d.tc) === JSON.stringify(['r8c6:1', 'r8c6:4']) && d.result === null, JSON.stringify({ G0, tc: d.tc }))

  await clickFam('chains'); d = await rd()
  check('数链：识别同格 1/4 异数链（AIC）→ 预览「命中：异数链 执行 ▶」删 r8c6:6；7 条链/5 模式格；选区保留、未写时间轴', d.result && d.result.status === 'preview' && d.result.matched === '异数链' && JSON.stringify(keysOf(d.result.elim)) === JSON.stringify(['r8c6:6']) && d.links === 7 && d.pat === 5 && d.mini && d.mini.text === '命中：异数链 执行 ▶' && d.mini.tag === 'BUTTON' && JSON.stringify(d.tc) === JSON.stringify(['r8c6:1', 'r8c6:4']) && d.candN === G0 && d.blocks.length === 2 && d.hasExec && d.hasCancel, JSON.stringify({ r: d.result, links: d.links, pat: d.pat, mini: d.mini, tc: d.tc, candN: d.candN }))
  const dChain1 = d
  await clickFam('chains'); d = await rd()
  check('同盘再点数链（第二次）：结果完全一致（同异数链/删 r8c6:6/7 链/5 格/选区保留/无新时间轴），不再冒出更多链', JSON.stringify({ mini: d.mini, result: d.result, links: d.links, pat: d.pat, tc: d.tc, candN: d.candN, blocks: d.blocks }) === JSON.stringify({ mini: dChain1.mini, result: dChain1.result, links: dChain1.links, pat: dChain1.pat, tc: dChain1.tc, candN: dChain1.candN, blocks: dChain1.blocks }) && samePreview(dChain1, d), JSON.stringify({ second: { r: d.result, links: d.links, pat: d.pat, tc: d.tc }, first: { r: dChain1.result, links: dChain1.links, pat: dChain1.pat, tc: dChain1.tc } }))

  await clickFam('rings'); d = await rd()
  check('点数环（同选区）：命中异数环（不再 inert X环）→ 删 r1c6:6、r7c6:1、r8c6:6；8 条环链/5 模式格；预览按钮「命中：异数环 执行 ▶」', d.result && d.result.status === 'preview' && d.result.matched === '异数环' && JSON.stringify(keysOf(d.result.elim)) === JSON.stringify(['r1c6:6', 'r7c6:1', 'r8c6:6']) && d.links === 8 && d.pat === 5 && d.mini && d.mini.text === '命中：异数环 执行 ▶' && d.mini.tag === 'BUTTON' && d.candN === G0, JSON.stringify({ r: d.result, links: d.links, pat: d.pat, mini: d.mini }))
  const dRing1 = d
  await clickFam('rings'); d = await rd()
  check('同盘再点数环（第二次）：结果完全一致（同异数环/同 3 删/8 链/5 格/无新时间轴）', JSON.stringify({ mini: d.mini, result: d.result, links: d.links, pat: d.pat, candN: d.candN, blocks: d.blocks }) === JSON.stringify({ mini: dRing1.mini, result: dRing1.result, links: dRing1.links, pat: dRing1.pat, candN: dRing1.candN, blocks: dRing1.blocks }) && samePreview(dRing1, d), JSON.stringify({ second: { r: d.result, links: d.links, pat: d.pat }, first: { r: dRing1.result, links: dRing1.links, pat: dRing1.pat } }))

  await clickMini(); d = await rd()
  check('执行异数环：候选 130→127；「已执行：异数环 ✓」（status executed、非按钮）；选区清空；时间轴记「逻辑工具：数环（异数环） → 删 r1c6:6、r7c6:1、r8c6:6」', d.candN === G0 - 3 && d.mini && d.mini.text === '已执行：异数环 ✓' && d.mini.tag === 'SPAN' && d.mini.status === 'executed' && d.mini.exec === null && d.tc.length === 0 && d.blocks.includes('逻辑工具：数环（异数环） → 删 r1c6:6、r7c6:1、r8c6:6'), JSON.stringify({ candN: d.candN, mini: d.mini, tc: d.tc, blocks: d.blocks }))

  await clickFam('chains'); d = await rd()
  check('执行后无选区再点数链：提示「先选候选/格」（need-selection），不再按双色网自动凑出更多链；候选/时间轴不变', d.result && d.result.status === 'need-selection' && d.mini && d.mini.text === '先选候选/格' && d.candN === G0 - 3 && d.tc.length === 0 && d.blocks.length === 3 && !d.hasExec, JSON.stringify({ r: d.result, mini: d.mini, candN: d.candN, blocks: d.blocks }))

  await p.quick('undo'); await sleep(720); d = await rd()
  check('撤销异数环执行：候选回 130、时间轴记「撤销：逻辑工具：数环（异数环） → 删 …」', d.candN === G0 && d.blocks.some((b) => /^撤销：逻辑工具：数环（异数环）/.test(b)), JSON.stringify({ candN: d.candN, blocks: d.blocks.slice(-2) }))

  await pickPair(); await clickFam('chains'); await clickMini(); d = await rd()
  check('重选 r8c6:1+r8c6:4 点数链→执行：只删 r8c6:6（130→129）；「已执行：异数链 ✓」；时间轴「逻辑工具：数链（异数链） → 删 r8c6:6」', d.candN === G0 - 1 && d.mini && d.mini.text === '已执行：异数链 ✓' && d.mini.status === 'executed' && d.blocks.includes('逻辑工具：数链（异数链） → 删 r8c6:6'), JSON.stringify({ candN: d.candN, mini: d.mini, blocks: d.blocks.slice(-2) }))
})

loop('r47 续四十七：Nx66 数字 4 带鳍三剑鱼——只选鱼身 6 格（漏两片鳍 r1c6/r3c6）也命中删 r2c5:4；用户原选区 8 格（含 r3c7/已填 r9c9）同样；4 格带鳍X翼仍 inert；2 格不凑整鱼', async (p, { check }) => {
  const st = JSON.parse(readFileSync(new URL('../test/fixtures/r47-nx66-fish.json', import.meta.url), 'utf8'))
  const rd = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const qa = (s) => [...document.querySelectorAll(s)]
    const tr = q('figure [data-sb-tool-result]'); const m = q('[data-sb-logic-hit-mini]')
    return {
      result: tr ? { status: tr.getAttribute('data-sb-tool-status'), matched: tr.getAttribute('data-sb-tool-matched'), elim: tr.getAttribute('data-sb-tool-elim') || '', text: tr.textContent.replace(/\\s+/g, ' ').trim() } : null,
      mini: m ? { text: m.textContent.trim(), status: m.getAttribute('data-sb-logic-hit-status') } : null,
      sel: qa('figure [data-sb-selection-cell]').map((e) => e.getAttribute('data-sb-selection-cell')).sort(),
      cands: qa('figure [data-sb-candidate]').map((e) => e.getAttribute('data-sb-candidate')),
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
    }
  })()`)
  const clearSel = async () => {
    const en = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-option="tool:clear"]'); return !!(e && !e.disabled) })()`)
    if (en) { await p.opt('tool:clear'); await sleep(240) }
  }
  const selectCells = async (cells) => {
    await clearSel()
    for (const c of cells) {
      const hasVal = await p.eval(`!!document.querySelector('figure [data-sb-value="${c}"]')`)
      if (hasVal) await p.cell(c); else await p.cellSafe(c)
      await sleep(110)
    }
    await sleep(300)
  }
  await p.fresh(); await sleep(280)
  await p.importPuzzle(JSON.stringify(st)); await p.tab('tools'); await sleep(360)
  const G0 = (await rd()).cands.length
  check('导入 Nx66 e02ab181（143 候选）', G0 === 143, JSON.stringify({ G0 }))

  // 1) 只选鱼身 6 格（没选鳍格 r1c6/r3c6）→ 旧版只报 inert 带鳍X翼；现在应命中带鳍三剑鱼删 r2c5:4
  await selectCells(['r2c6', 'r2c8', 'r5c4', 'r5c8', 'r8c4', 'r8c6'])
  await p.click('figure [data-sb-option="family:fish"]'); await sleep(950)
  let d = await rd()
  check('只选鱼身 6 格（漏两片鳍 r1c6/r3c6）→ 鱼 hit「带鳍三剑鱼」删 r2c5:4（旧版只报 inert 带鳍X翼、0 删数）；候选 143→142；结果说明第 4、6、8 列与鳍 r1c6、r3c6；时间轴「逻辑工具：鱼（带鳍三剑鱼） → 删 r2c5:4」', d.result && d.result.status === 'hit' && d.mini && d.mini.text === '命中：带鳍三剑鱼' && d.result.matched === '带鳍三剑鱼' && d.result.elim === 'r2c5:4' && d.cands.length === G0 - 1 && !d.cands.includes('r2c5:4') && /第 4、6、8 列/.test(d.result.text) && /r1c6、r3c6/.test(d.result.text) && d.blocks.includes('逻辑工具：鱼（带鳍三剑鱼） → 删 r2c5:4'), JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, mini: d.mini, candN: d.cands.length, blocks: d.blocks.slice(-2) }))

  await p.quick('undo'); await sleep(650); d = await rd()
  check('撤销带鳍三剑鱼：r2c5:4 恢复（候选回 143）；时间轴记「撤销：逻辑工具：鱼（带鳍三剑鱼） → 删 r2c5:4」', d.cands.length === G0 && d.cands.includes('r2c5:4') && d.blocks.some((b) => /^撤销：逻辑工具：鱼（带鳍三剑鱼）/.test(b)), JSON.stringify({ candN: d.cands.length, blocks: d.blocks.slice(-2) }))

  // 2) 用户原选区 8 格（6 鱼身 + r3c7 + 已填 r9c9）→ 仍命中删 r2c5:4
  await selectCells(['r9c9', 'r2c6', 'r2c8', 'r3c7', 'r5c4', 'r5c8', 'r8c4', 'r8c6'])
  const sels = (await rd()).sel
  await p.click('figure [data-sb-option="family:fish"]'); await sleep(950); d = await rd()
  check('用户原选区 8 格（6 鱼身 + r3c7 + 已填 r9c9）→ 仍 hit「带鳍三剑鱼」删 r2c5:4（多余格不挡）；候选 143→142', sels.length === 8 && d.result && d.result.status === 'hit' && d.result.matched === '带鳍三剑鱼' && d.result.elim === 'r2c5:4' && d.cands.length === G0 - 1 && !d.cands.includes('r2c5:4'), JSON.stringify({ sel: sels, r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, candN: d.cands.length }))
  await p.quick('undo'); await sleep(650)

  // 3) 只选 4 格（带鳍 X翼 inert）→ 仍 inert、不误删（保留 R26/续二十二 inert 语义）
  await selectCells(['r2c8', 'r5c4', 'r5c8', 'r8c4'])
  await p.click('figure [data-sb-option="family:fish"]'); await sleep(950); d = await rd()
  check('只选 4 格（含 r2c8/r5c4/r5c8/r8c4）→ 仍「成立但无可排除：带鳍 X翼」，候选 143 不变（不硬删）', d.result && d.result.status === 'inert' && /带鳍 X翼/.test(d.result.matched || '') && d.cands.length === G0, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched }, candN: d.cands.length }))

  // 4) 只选 2 格 → miss（不自动补全整条鱼）
  await selectCells(['r2c6', 'r2c8'])
  await p.click('figure [data-sb-option="family:fish"]'); await sleep(900); d = await rd()
  check('只选 2 格（r2c6/r2c8）→ 鱼 miss（不凑整条鱼；候选 143 不变）', d.result && d.result.status === 'miss' && d.cands.length === G0, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched }, candN: d.cands.length }))
})

loop('r49 续四十九：Nx73 当前盘面 9fe11230 的惰性 W 翼——r1c6+r7c8（都 {4,7}；7 强链 r2c4–r7c4，共同可见格 r1c8/r7c6 已填）点翼 → inert「成立但无可排除」不删数、记时间轴；r1c7+r7c8 不是 W 翼 → miss；单格/两格不凑；下一步提示仍为隐性数对', async (p, { check }) => {
  const st = JSON.parse(readFileSync(new URL('../test/fixtures/r49-nx73-wwing.json', import.meta.url), 'utf8'))
  const rd = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const qa = (s) => [...document.querySelectorAll(s)]
    const tr = q('figure [data-sb-tool-result]'); const m = q('[data-sb-logic-hit-mini]')
    return {
      result: tr ? { status: tr.getAttribute('data-sb-tool-status'), matched: tr.getAttribute('data-sb-tool-matched') || '', elim: tr.getAttribute('data-sb-tool-elim') || '', text: tr.textContent.replace(/\\s+/g, ' ').trim() } : null,
      mini: m ? { text: m.textContent.trim(), status: m.getAttribute('data-sb-logic-hit-status') } : null,
      sel: qa('figure [data-sb-selection-cell]').map((e) => e.getAttribute('data-sb-selection-cell')).sort(),
      cands: qa('figure [data-sb-candidate]').map((e) => e.getAttribute('data-sb-candidate')),
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
    }
  })()`)
  const clearSel = async () => {
    const en = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-option="tool:clear"]'); return !!(e && !e.disabled) })()`)
    if (en) { await p.opt('tool:clear'); await sleep(240) }
  }
  const selectCells = async (cells) => {
    await clearSel()
    for (const c of cells) {
      const hasVal = await p.eval(`!!document.querySelector('figure [data-sb-value="${c}"]')`)
      if (hasVal) await p.cell(c); else await p.cellSafe(c)
      await sleep(110)
    }
    await sleep(300)
  }
  await p.fresh(); await sleep(280)
  await p.importPuzzle(JSON.stringify(st)); await p.tab('tools'); await sleep(360)
  const G0 = (await rd()).cands.length
  check('导入 Nx73 9fe11230（53 格 / 202 候选）：r1c6/r1c7/r7c8 都是 {4,7}', G0 === 202, JSON.stringify({ G0 }))

  // 1) r1c6 + r7c8 → 惰性 W 翼（旧版 miss）
  await selectCells(['r1c6', 'r7c8'])
  await p.click('figure [data-sb-option="family:wings"]'); await sleep(950)
  let d = await rd()
  check('选 r1c6+r7c8 点翼 → inert W 翼（不是 miss）：结果 status=inert、matched 含 W-Wing、0 删数；候选仍 202；反馈「成立但无可排除」；时间轴记「逻辑工具：翼（W翼） · 成立但无可排除」', d.result && d.result.status === 'inert' && /W-Wing/.test(d.result.matched) && !/WXYZ/.test(d.result.matched) && d.result.elim === '' && d.cands.length === G0 && /成立但无可排除/.test(d.result.text) && d.blocks.some((b) => /^逻辑工具：翼（W翼） · 成立但无可排除/.test(b)), JSON.stringify({ r: d.result, n: d.cands.length, blocks: d.blocks.slice(-2), mini: d.mini }))

  // 2) 撤销 inert 识别（盘面不变；时间轴记撤销）
  await p.quick('undo'); await sleep(650); d = await rd()
  check('撤销 inert W 翼识别：候选仍 202（无删数）；时间轴记「撤销：逻辑工具：翼（W翼） · 成立但无可排除」', d.cands.length === G0 && d.blocks.some((b) => /^撤销：逻辑工具：翼（W翼） · 成立但无可排除/.test(b)), JSON.stringify({ n: d.cands.length, blocks: d.blocks.slice(-2) }))

  // 3) 用户所报 r1c7 + r7c8 → 不是 W 翼（r1c7 看不到强链端 r2c4/r7c4）→ miss；候选不变
  const blocksBefore = (await rd()).blocks.length
  await selectCells(['r1c7', 'r7c8'])
  await p.click('figure [data-sb-option="family:wings"]'); await sleep(950); d = await rd()
  check('选 r1c7+r7c8 点翼 → miss（不构成 W 翼；WXYZ 也不完整）；候选仍 202；不新增时间轴节点；选区保留', d.result && d.result.status === 'miss' && !/Wing|翼|WXYZ/.test(d.result.matched || '') && d.cands.length === G0 && d.blocks.length === blocksBefore, JSON.stringify({ r: d.result, n: d.cands.length, blocks: d.blocks.slice(-2), sel: d.sel }))

  // 4) 4 个模式格全选（r1c6,r7c8,r2c4,r7c4）→ 仍 inert W 翼
  await selectCells(['r1c6', 'r7c8', 'r2c4', 'r7c4'])
  await p.click('figure [data-sb-option="family:wings"]'); await sleep(950); d = await rd()
  check('选整只 W 翼 4 格（r1c6/r7c8/r2c4/r7c4）→ 仍 inert W 翼、0 删数、候选 202', d.result && d.result.status === 'inert' && /W-Wing/.test(d.result.matched) && d.result.elim === '' && d.cands.length === G0, JSON.stringify({ r: d.result, n: d.cands.length }))

  // 5) 只选 1 格 / r1c6+r1c7（同行双值对，不是 W 翼）→ miss
  await selectCells(['r1c6'])
  await p.click('figure [data-sb-option="family:wings"]'); await sleep(900); d = await rd()
  check('只选 r1c6 → miss（不凑 W 翼）', d.result && d.result.status === 'miss' && d.cands.length === G0, JSON.stringify({ r: d.result }))
  await selectCells(['r1c6', 'r1c7'])
  await p.click('figure [data-sb-option="family:wings"]'); await sleep(900); d = await rd()
  check('选 r1c6+r1c7（同行双值对 {4,7}）→ miss（无强链→不是 W 翼）', d.result && d.result.status === 'miss' && d.cands.length === G0, JSON.stringify({ r: d.result }))
})

loop('r50 续五十：Nx76 当前盘面 858a5812 的 r2c3:8↔r2c4:8 同数字端点 XY链——选候选 r2c3:8+r2c4:8 点数链 → 预览「命中：XY链 执行 ▶」删 r2c8:8、r2c9:8（旧版 miss）；执行 114→112 + 时间轴；撤销回 114；数环（双色网 r1c4:7 强链环）本就命中；下一步提示仍唯一余数 r9c4=6', async (p, { check }) => {
  const st = JSON.parse(readFileSync(new URL('../test/fixtures/r50-nx76-858a5812.json', import.meta.url), 'utf8'))
  const rd = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const qa = (s) => [...document.querySelectorAll(s)]
    const m = q('[data-sb-logic-hit-mini]'); const tr = q('figure [data-sb-tool-result]')
    return {
      mini: m ? { text: m.textContent.trim(), tag: m.tagName, status: m.getAttribute('data-sb-logic-hit-status'), exec: m.getAttribute('data-sb-tool-execute') } : null,
      result: tr ? { status: tr.getAttribute('data-sb-tool-status'), matched: tr.getAttribute('data-sb-tool-matched'), elim: tr.getAttribute('data-sb-tool-elim') || '', text: tr.textContent.replace(/\\s+/g, ' ').trim() } : null,
      pat: qa('figure [data-sb-logic-pattern-cell]').length,
      links: qa('figure [data-sb-link-shape]').length,
      elims: qa('figure [data-sb-logic-elim]').map((e) => e.getAttribute('data-sb-logic-elim') + ':' + e.getAttribute('data-sb-logic-elim-state')).sort(),
      cands: qa('figure [data-sb-candidate-hit]').map((e) => e.getAttribute('data-sb-candidate-hit')),
      tc: qa('figure [data-sb-tool-cand]').map((e) => e.getAttribute('data-sb-tool-cand')).sort(),
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      nets: qa('figure [data-sb-two-net]').length,
      candBoxes: qa('figure [data-sb-cand-box]').map((e) => e.getAttribute('data-sb-cand-box') + '=' + e.getAttribute('data-sb-cand-box-color')),
      hasExec: !!q('[data-sb-tool-execute]'), hasCancel: !!q('[data-sb-tool-cancel]'),
    }
  })()`)
  const keysOf = (elim) => String(elim || '').split(/[、,，\s]+/).filter(Boolean).sort()
  const clickFam = async (id) => { await p.click(`figure [data-sb-option="family:${id}"]`); await sleep(950) }
  const pickPair = async () => { await p.cand('r2c3', 8); await p.cand('r2c4', 8); await sleep(360) }
  await p.fresh(); await sleep(300)
  await p.importPuzzle(JSON.stringify(st)); await p.tab('tools'); await sleep(420)
  const d0 = await rd()
  check('导入 Nx76 858a5812（34 格 / 114 候选 / 双色网 r1c4:7 navy + r1c4:8 yellow + 白框）', d0.cands.length === 114 && d0.nets > 0 && d0.candBoxes.includes('r1c4:7=navy') && d0.candBoxes.includes('r1c4:8=yellow'), JSON.stringify({ cands: d0.cands.length, nets: d0.nets, boxes: d0.candBoxes.slice(0, 4) }))

  // 0) 下一步提示：简单优先 → 唯一余数 r9c4=6（顶栏一级入口「数独求解器」）
  await p.click('[data-web-solver-top]'); await sleep(1000)
  const hint = await p.eval(`(() => { const p = document.querySelector('[data-web-solver-panel]'); return p ? p.textContent.replace(/\\s+/g, ' ').trim() : '' })()`)
  check('求解器下一步提示：唯一余数 r9c4=6（简单优先；不剧透完整答案）', /唯一余数/.test(hint) && /r9c4/.test(hint) && /6/.test(hint), JSON.stringify({ hint: hint.slice(-160) }))
  if (await p.eval(`!!document.querySelector('[data-web-solver-close]')`)) { await p.click('[data-web-solver-close]'); await sleep(550) }
  await p.waitFor(`!document.querySelector('[data-web-solver-modal]')`, 4000, 'solver closed')

  // 1) 用户操作：选候选 r2c3:8 + r2c4:8 → 数链（旧版 miss；现在 XY链 预览）
  await pickPair(); let d = await rd()
  check('点选候选 r2c3:8 + r2c4:8；候选仍 114', JSON.stringify(d.tc) === JSON.stringify(['r2c3:8', 'r2c4:8']) && d.cands.length === 114, JSON.stringify({ tc: d.tc, n: d.cands.length }))
  const blocks0 = d.blocks.length
  await clickFam('chains'); d = await rd()
  check('选 r2c3:8+r2c4:8 点数链 → 预览命中 XY链（旧版 miss）：matched=XY链、删 r2c8:8、r2c9:8；模式/链线已画；候选仍 114；不写时间轴；极简标签是「命中：XY链 执行 ▶」按钮', d.result && d.result.status === 'preview' && d.result.matched === 'XY链' && JSON.stringify(keysOf(d.result.elim)) === JSON.stringify(['r2c8:8', 'r2c9:8']) && d.mini && d.mini.exec === 'mini' && /XY链/.test(d.mini.text) && /执行/.test(d.mini.text) && d.cands.length === 114 && d.blocks.length === blocks0 && d.links > 0 && d.pat > 0, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, mini: d.mini, links: d.links, pat: d.pat, blocks: d.blocks.length }))

  // 2) 执行 → 删 r2c8:8/r2c9:8（114→112）+ 时间轴
  await p.click('[data-sb-tool-execute]'); await sleep(900); d = await rd()
  check('点执行：删 r2c8:8、r2c9:8（候选 114→112）；结果 hit；时间轴「逻辑工具：数链（XY链） → 删 r2c8:8、r2c9:8」；极简标签绿色「已执行：XY链 ✓」；链/模式标注清除', d.result && d.result.status === 'hit' && d.result.matched === 'XY链' && d.cands.length === 112 && !d.cands.includes('r2c8:8') && !d.cands.includes('r2c9:8') && d.blocks.some((b) => /^逻辑工具：数链（XY链） → 删 r2c8:8、r2c9:8/.test(b)) && d.mini && d.mini.text === '已执行：XY链 ✓' && d.mini.status === 'executed' && d.mini.tag === 'SPAN' && d.pat === 0 && d.links === 0, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, n: d.cands.length, mini: d.mini, last: d.blocks.slice(-2) }))

  // 3) 撤销 → 候选回 114
  await p.quick('undo'); await sleep(700); d = await rd()
  check('撤销 XY链执行：r2c8:8、r2c9:8 恢复（候选回 114）；时间轴「撤销：逻辑工具：数链（XY链） → 删 r2c8:8、r2c9:8」', d.cands.length === 114 && d.cands.includes('r2c8:8') && d.cands.includes('r2c9:8') && d.blocks.some((b) => /^撤销：逻辑工具：数链（XY链） → 删 r2c8:8、r2c9:8/.test(b)), JSON.stringify({ n: d.cands.length, blocks: d.blocks.slice(-2) }))

  // 4) 数环（用户双色网 r1c4:7 → 强链环）：同选区本来就命中（含 r2c8:8/r2c9:8 + r1c4:2/r9c5:6）
  await pickPair(); await clickFam('rings'); d = await rd()
  check('同选区点数环：命中强链环预览，删数含 r2c8:8、r2c9:8（另 r1c4:2、r9c5:6）；候选仍 114、不写时间轴（数链/数环分工不变）', d.result && d.result.status === 'preview' && /强链环/.test(d.result.matched || '') && keysOf(d.result.elim).includes('r2c8:8') && keysOf(d.result.elim).includes('r2c9:8') && d.cands.length === 114, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim } }))
})

loop('r50w 续五十：Nx76 858a5812 W 翼多选/多强链——六个 {7,8} 双值格一起选（选格或选 8 候选）点翼 → 预览 W 翼删 r1c2:7、r2c7:7、r2c9:7（旧版 miss）；执行 114→111 + 时间轴；撤销回 114；惰性 W 翼 r1c6+r2c6 + 两条强链 6 格 → inert「成立但无可排除」（旧版 miss）', async (p, { check }) => {
  const st = JSON.parse(readFileSync(new URL('../test/fixtures/r50-nx76-858a5812.json', import.meta.url), 'utf8'))
  const rd = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const qa = (s) => [...document.querySelectorAll(s)]
    const m = q('[data-sb-logic-hit-mini]'); const tr = q('figure [data-sb-tool-result]')
    return {
      mini: m ? { text: m.textContent.trim(), tag: m.tagName, status: m.getAttribute('data-sb-logic-hit-status'), exec: m.getAttribute('data-sb-tool-execute') } : null,
      result: tr ? { status: tr.getAttribute('data-sb-tool-status'), matched: tr.getAttribute('data-sb-tool-matched'), elim: tr.getAttribute('data-sb-tool-elim') || '', text: tr.textContent.replace(/\\s+/g, ' ').trim() } : null,
      pat: qa('figure [data-sb-logic-pattern-cell]').length,
      cands: qa('figure [data-sb-candidate-hit]').map((e) => e.getAttribute('data-sb-candidate-hit')),
      tc: qa('figure [data-sb-tool-cand]').map((e) => e.getAttribute('data-sb-tool-cand')).sort(),
      sel: qa('figure [data-sb-selection-cell]').map((e) => e.getAttribute('data-sb-selection-cell')).sort(),
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      fb: ((q('[data-sb-tag-feedback]') || {}).textContent || '').trim(),
      hasExec: !!q('[data-sb-tool-execute]'),
    }
  })()`)
  const keysOf = (elim) => String(elim || '').split(/[、,，\s]+/).filter(Boolean).sort()
  const clearSel = async () => {
    const en = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-option="tool:clear"]'); return !!(e && !e.disabled) })()`)
    if (en) { await p.opt('tool:clear'); await sleep(260) }
  }
  const selectCells = async (cells) => {
    await clearSel()
    for (const c of cells) { await p.cellSafe(c); await sleep(120) }
    await sleep(300)
  }
  const clickWings = async () => { await p.click('figure [data-sb-option="family:wings"]'); await sleep(1000) }
  await p.fresh(); await sleep(300)
  await p.importPuzzle(JSON.stringify(st)); await p.tab('tools'); await sleep(420)
  const d0 = await rd()
  check('导入 Nx76 858a5812（34 格 / 114 候选）', d0.cands.length === 114, JSON.stringify({ cands: d0.cands.length }))

  // 1) 选 6 个 {7,8} 双值格 → 翼（旧版 miss）
  const B78 = ['r1c9', 'r2c3', 'r6c1', 'r6c2', 'r8c3', 'r8c5']
  await selectCells(B78); let d = await rd()
  check('选 6 个 {7,8} 双值格 r1c9/r2c3/r6c1/r6c2/r8c3/r8c5', d.sel.length === 6 && d.cands.length === 114, JSON.stringify({ sel: d.sel }))
  const blocks0 = d.blocks.length
  await clickWings(); d = await rd()
  check('点翼 → 预览 W 翼（旧版 miss）：matched=W-Wing、删 r1c2:7、r2c7:7、r2c9:7；3 条 active W 翼并集（r1c9+r2c3 两条强链 + r1c9+r6c2）；候选仍 114；不写时间轴；极简标签「命中：W翼 执行 ▶」', d.result && d.result.status === 'preview' && d.result.matched === 'W-Wing' && JSON.stringify(keysOf(d.result.elim)) === JSON.stringify(['r1c2:7', 'r2c7:7', 'r2c9:7']) && d.mini && d.mini.exec === 'mini' && /W翼/.test(d.mini.text) && /执行/.test(d.mini.text) && d.cands.length === 114 && d.blocks.length === blocks0 && d.pat > 0 && /r1c9、r2c3/.test(d.result.text) && /r1c9、r6c2/.test(d.result.text), JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, mini: d.mini, pat: d.pat, blocks: d.blocks.length }))

  // 2) 执行 → 删 r1c2:7/r2c7:7/r2c9:7（114→111）+ 时间轴
  await p.click('[data-sb-tool-execute]'); await sleep(950); d = await rd()
  check('点执行：删 r1c2:7、r2c7:7、r2c9:7（候选 114→111）；结果 hit；时间轴「逻辑工具：翼（W翼） → 删 r1c2:7、r2c7:7、r2c9:7」；极简标签绿色「已执行：W翼 ✓」；模式标注清除', d.result && d.result.status === 'hit' && /W-Wing/.test(d.result.matched || '') && d.cands.length === 111 && !d.cands.includes('r1c2:7') && !d.cands.includes('r2c7:7') && !d.cands.includes('r2c9:7') && d.blocks.some((b) => /^逻辑工具：翼（W翼） → 删 r1c2:7、r2c7:7、r2c9:7/.test(b)) && d.mini && d.mini.text === '已执行：W翼 ✓' && d.mini.status === 'executed' && d.mini.tag === 'SPAN' && d.pat === 0, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, n: d.cands.length, mini: d.mini, last: d.blocks.slice(-2) }))

  // 3) 撤销 → 回 114
  await p.quick('undo'); await sleep(720); d = await rd()
  check('撤销 W 翼执行：r1c2:7、r2c7:7、r2c9:7 恢复（候选 111→114）；时间轴「撤销：逻辑工具：翼（W翼） → 删 r1c2:7、r2c7:7、r2c9:7」', d.cands.length === 114 && d.cands.includes('r1c2:7') && d.cands.includes('r2c7:7') && d.cands.includes('r2c9:7') && d.blocks.some((b) => /^撤销：逻辑工具：翼（W翼） → 删 r1c2:7、r2c7:7、r2c9:7/.test(b)), JSON.stringify({ n: d.cands.length, blocks: d.blocks.slice(-2) }))

  // 4) 选 6 个候选（各格 8）→ 翼（旧版 miss；候选多选也认）
  await clearSel()
  for (const c of B78) { await p.cand(c, 8); await sleep(110) }
  await sleep(300); d = await rd()
  check('改选 6 个 8 候选（r1c9:8 等）', JSON.stringify(d.tc) === JSON.stringify(B78.map((c) => c + ':8')) && d.cands.length === 114, JSON.stringify({ tc: d.tc }))
  await clickWings(); d = await rd()
  check('选 6 个 8 候选点翼 → 预览 W 翼、删 r1c2:7、r2c7:7、r2c9:7（旧版 miss）', d.result && d.result.status === 'preview' && d.result.matched === 'W-Wing' && JSON.stringify(keysOf(d.result.elim)) === JSON.stringify(['r1c2:7', 'r2c7:7', 'r2c9:7']) && d.cands.length === 114, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim } }))
  if (d.hasExec || (await p.eval(`!!document.querySelector('[data-sb-tool-cancel]')`))) { await p.click('[data-sb-tool-cancel]'); await sleep(550) }

  // 5) 惰性 W 翼 r1c6+r2c6 的双值格 + 两条强链（r1c7–r2c7、r1c8–r2c8）6 格 → inert（旧版 miss）
  await selectCells(['r1c6', 'r2c6', 'r1c7', 'r2c7', 'r1c8', 'r2c8']); d = await rd()
  await clickWings(); d = await rd()
  check('选惰性 W 翼 6 格（r1c6/r2c6 + r1c7/r2c7 + r1c8/r2c8 两条强链）点翼 → inert W 翼（旧版 miss）：matched=W-Wing、0 删数、候选仍 114、反馈「成立但无可排除」、时间轴末块「逻辑工具：翼（W翼） · 成立但无可排除」（最近 3 块折叠，旧节点在更早里）', d.result && d.result.status === 'inert' && /W-Wing/.test(d.result.matched || '') && d.result.elim === '' && d.cands.length === 114 && /成立但无可排除/.test(d.fb) && d.blocks[d.blocks.length - 1] === '逻辑工具：翼（W翼） · 成立但无可排除' && d.blocks.includes('撤销：逻辑工具：翼（W翼） → 删 r1c2:7、r2c7:7、r2c9:7'), JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, fb: d.fb, blocks: d.blocks.slice(-3) }))
})

loop('r52 续五十二：翼家族全量排查（用户「各种翼可能都有问题哦，你都排查一下」）— WXYZ 4 格同时报 XYZ+WXYZ 且 WXYZ 删数不丢（旧版只报 XYZ）；两条 WXYZ 并选并集；Y+XYZ 混合并选；惰性 Y / XYZ 成立但无可排除（旧版 miss）；R32 边界仍 miss', async (p, { check }) => {
  const stR50 = JSON.parse(readFileSync(new URL('../test/fixtures/r50-nx76-858a5812.json', import.meta.url), 'utf8'))
  const stRing = JSON.parse(readFileSync(new URL('../test/fixtures/r22-nx55-ring.json', import.meta.url), 'utf8'))
  const stR32 = JSON.parse(readFileSync(new URL('../test/fixtures/r32-wwing-state.json', import.meta.url), 'utf8'))
  const rd = () => p.eval(`(() => {
    const q = (s) => document.querySelector(s); const qa = (s) => [...document.querySelectorAll(s)]
    const m = q('[data-sb-logic-hit-mini]'); const tr = q('figure [data-sb-tool-result]')
    return {
      mini: m ? { text: m.textContent.trim(), tag: m.tagName, status: m.getAttribute('data-sb-logic-hit-status'), exec: m.getAttribute('data-sb-tool-execute') } : null,
      result: tr ? { status: tr.getAttribute('data-sb-tool-status'), matched: tr.getAttribute('data-sb-tool-matched'), elim: tr.getAttribute('data-sb-tool-elim') || '', text: tr.textContent.replace(/\\s+/g, ' ').trim() } : null,
      pat: qa('figure [data-sb-logic-pattern-cell]').length,
      cands: qa('figure [data-sb-candidate-hit]').map((e) => e.getAttribute('data-sb-candidate-hit')),
      sel: qa('figure [data-sb-selection-cell]').map((e) => e.getAttribute('data-sb-selection-cell')).sort(),
      blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
      fb: ((q('[data-sb-tag-feedback]') || {}).textContent || '').trim(),
      hasExec: !!q('[data-sb-tool-execute]'),
    }
  })()`)
  const keysOf = (elim) => String(elim || '').split(/[、,，\s]+/).filter(Boolean).sort()
  const hasKeys = (elim, want) => { const s = keysOf(elim); return want.every((k) => s.includes(k)) }
  const clearSel = async () => {
    const en = await p.eval(`(() => { const e = document.querySelector('figure [data-sb-option="tool:clear"]'); return !!(e && !e.disabled) })()`)
    if (en) { await p.opt('tool:clear'); await sleep(260) }
  }
  const selectCells = async (cells) => {
    await clearSel()
    const multiOn = await p.eval(`document.querySelector('figure [data-sb-multi-toggle]')?.getAttribute('aria-pressed') === 'true'`)
    if (!multiOn) { await p.click('figure [data-sb-multi-toggle]'); await sleep(220) }
    for (const c of cells) { await p.cellSafe(c); await sleep(140) }
    await sleep(280)
    for (let a = 0; a < 3; a++) {
      const d = await p.dom(); const sel = d.selection || []; const missing = cells.filter((c) => !sel.includes(c))
      if (!missing.length) return
      for (const c of missing) { await p.cellSafe(c); await sleep(190) }
      await sleep(260)
    }
  }
  const clickWings = async () => { await p.click('figure [data-sb-option="family:wings"]'); await sleep(1150) }
  const doExec = async () => { await p.click('[data-sb-tool-execute]'); await sleep(1000) }
  const fillAll = async () => { await p.tab('candidate'); await sleep(240); await p.opt('candidate:fillAll'); await sleep(1050); await p.tab('tools'); await sleep(330) }

  // ---------- A) Nx26：WXYZ 4 格（r4c6/r5c6/r6c6/r8c6）→ 同时报 XYZ-Wing + WXYZ-Wing；WXYZ 删数 r3c6:4/r7c6:4/r7c6:6 不丢（旧版只报 XYZ-Wing） ----------
  await p.fresh(); await p.choosePuzzle('Nx26'); await fillAll()
  let d = await rd(); const G26 = d.cands.length
  check('Nx26 全标候选（24 给定 / 219 候选）', d.cands.length === 219, JSON.stringify({ cands: d.cands.length }))
  await selectCells(['r4c6', 'r5c6', 'r6c6', 'r8c6']); d = await rd()
  check('Nx26 选 WXYZ 4 格 r4c6/r5c6/r6c6/r8c6', JSON.stringify(d.sel) === JSON.stringify(['r4c6', 'r5c6', 'r6c6', 'r8c6']), JSON.stringify({ sel: d.sel }))
  const blocksA0 = d.blocks.length
  await clickWings(); d = await rd()
  check('点翼 → 预览同时报「XYZ-Wing、WXYZ-Wing」：WXYZ 自身删数 r3c6:4、r7c6:4、r7c6:6 与 XYZ 删数都在（旧版只报 XYZ-Wing、漏 WXYZ 三数）；候选仍 219、不写时间轴；极简标签「命中：XYZ翼+1 执行 ▶」', d.result && d.result.status === 'preview' && /XYZ-Wing/.test(d.result.matched || '') && /WXYZ-Wing/.test(d.result.matched || '') && hasKeys(d.result.elim, ['r5c5:9', 'r6c4:9', 'r8c6:9', 'r3c6:4', 'r7c6:4', 'r7c6:6']) && d.cands.length === 219 && d.blocks.length === blocksA0 && d.mini && d.mini.exec === 'mini' && /XYZ翼\+1/.test(d.mini.text) && /执行/.test(d.mini.text), JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, mini: d.mini, blocks: d.blocks.length }))
  await doExec(); d = await rd()
  check('执行：删 6 个候选（含 WXYZ 的 r3c6:4、r7c6:4、r7c6:6；219→213）；时间轴「逻辑工具：翼（XYZ翼+1） → 删 r5c5:9、r6c4:9、r8c6:9、r3c6:4、r7c6:4、r7c6:6」；极简标签绿色「已执行：XYZ翼+1 ✓」', d.result && d.result.status === 'hit' && /WXYZ-Wing/.test(d.result.matched || '') && d.cands.length === 213 && ['r5c5:9', 'r6c4:9', 'r8c6:9', 'r3c6:4', 'r7c6:4', 'r7c6:6'].every((k) => !d.cands.includes(k)) && d.blocks.some((b) => b === '逻辑工具：翼（XYZ翼+1） → 删 r5c5:9、r6c4:9、r8c6:9、r3c6:4、r7c6:4、r7c6:6') && d.mini && d.mini.text === '已执行：XYZ翼+1 ✓' && d.mini.status === 'executed' && d.pat === 0, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, n: d.cands.length, mini: d.mini, last: d.blocks.slice(-2) }))
  await p.quick('undo'); await sleep(760); d = await rd()
  check('撤销 WXYZ+XYZ 执行：6 个候选恢复（213→219）', d.cands.length === 219 && ['r3c6:4', 'r7c6:4', 'r7c6:6'].every((k) => d.cands.includes(k)), JSON.stringify({ n: d.cands.length }))

  // ---------- B) Nx26：两条 WXYZ 一起选（r4c1/r4c2/r4c3/r4c6 + r1c7/r2c7/r8c7/r9c7 8 格）→ 并集删数（旧版 miss） ----------
  await selectCells(['r4c1', 'r4c2', 'r4c3', 'r4c6', 'r1c7', 'r2c7', 'r8c7', 'r9c7']); d = await rd()
  check('Nx26 选两条 WXYZ 共 8 格（r4c1/r4c2/r4c3/r4c6 + r1c7/r2c7/r8c7/r9c7）', d.sel.length === 8 && d.cands.length === 219, JSON.stringify({ sel: d.sel }))
  await clickWings(); d = await rd()
  check('点翼 → 预览 WXYZ-Wing（旧版 miss）：并集删数 r4c9:5、r5c1:5、r5c2:5、r6c1:5、r6c2:5、r5c7:5、r5c7:4 都在；候选仍 219', d.result && d.result.status === 'preview' && /WXYZ-Wing/.test(d.result.matched || '') && hasKeys(d.result.elim, ['r4c9:5', 'r5c1:5', 'r5c2:5', 'r6c1:5', 'r6c2:5', 'r5c7:5', 'r5c7:4']) && d.cands.length === 219, JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim } }))
  await doExec(); d = await rd()
  check('执行两条 WXYZ：删 7 个候选（219→212）；时间轴「逻辑工具：翼（WXYZ翼） → 删 r4c9:5、r5c1:5、r5c2:5、r6c1:5、r6c2:5、r5c7:5、r5c7:4」；极简标签「已执行：WXYZ-Wing ✓」', d.result && d.result.status === 'hit' && d.cands.length === 212 && ['r4c9:5', 'r5c1:5', 'r5c2:5', 'r6c1:5', 'r6c2:5', 'r5c7:5', 'r5c7:4'].every((k) => !d.cands.includes(k)) && d.blocks.some((b) => b === '逻辑工具：翼（WXYZ翼） → 删 r4c9:5、r5c1:5、r5c2:5、r6c1:5、r6c2:5、r5c7:5、r5c7:4') && d.mini && d.mini.text === '已执行：WXYZ-Wing ✓', JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, n: d.cands.length, mini: d.mini, last: d.blocks.slice(-2) }))

  // ---------- C) Nx79：Y 翼 3 格 + XYZ 翼 3 格混合选 6 格 → 两个翼都报、并集删数（旧版 miss） ----------
  await p.fresh(); await p.choosePuzzle('Nx79'); await fillAll()
  d = await rd(); const G79 = d.cands.length
  await selectCells(['r4c8', 'r5c8', 'r6c8', 'r2c7', 'r3c7', 'r7c7']); d = await rd()
  check('Nx79 选 Y 翼 r4c8/r5c8/r6c8 + XYZ 翼 r2c7/r3c7/r7c7 共 6 格', d.sel.length === 6 && d.cands.length === G79, JSON.stringify({ sel: d.sel, cands: d.cands.length }))
  await clickWings(); d = await rd()
  check('点翼 → 预览同时报「XY-Wing、XYZ-Wing」：Y 翼删数 r1c8:3、r6c9:3、r8c8:3、r9c8:3、r1c8:9、r4c7:9… 与 XYZ 翼删数 r8c7:1 都在（旧版 miss）；极简标签「命中：Y翼+1 执行 ▶」', d.result && d.result.status === 'preview' && /XY-Wing/.test(d.result.matched || '') && /XYZ-Wing/.test(d.result.matched || '') && hasKeys(d.result.elim, ['r1c8:3', 'r6c9:3', 'r8c8:3', 'r9c8:3', 'r1c8:9', 'r4c7:9', 'r6c9:9', 'r7c8:9', 'r8c8:9', 'r9c8:9', 'r8c7:1']) && d.cands.length === G79 && d.mini && /Y翼\+1/.test(d.mini.text), JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, mini: d.mini }))
  await doExec(); d = await rd()
  check('执行混合 Y+XYZ：删 11 个候选（G79→G79-11，含 r8c7:1 与 r1c8:3）；时间轴「逻辑工具：翼（Y翼+1） → 删 …」；极简标签「已执行：Y翼+1 ✓」', d.result && d.result.status === 'hit' && d.cands.length === G79 - 11 && ['r1c8:3', 'r8c8:3', 'r9c8:3', 'r1c8:9', 'r4c7:9', 'r8c7:1'].every((k) => !d.cands.includes(k)) && d.blocks.some((b) => /^逻辑工具：翼（Y翼\+1） → 删 r1c8:3、r6c9:3/.test(b)) && d.mini && d.mini.text === '已执行：Y翼+1 ✓', JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched }, n: d.cands.length, base: G79, mini: d.mini, last: d.blocks.slice(-2) }))

  // ---------- D) 惰性 Y 翼：R50 fixture r6c1{7,8}/r7c1{3,7}/r9c1{3,8} 3 格 → inert Y（旧版 miss） ----------
  await p.fresh(); await p.importPuzzle(JSON.stringify(stR50)); await p.tab('tools'); await sleep(420)
  await selectCells(['r6c1', 'r7c1', 'r9c1']); d = await rd()
  check('导入 Nx76 858a5812（114 候选）并选惰性 Y 翼 3 格 r6c1/r7c1/r9c1', d.cands.length === 114 && JSON.stringify(d.sel) === JSON.stringify(['r6c1', 'r7c1', 'r9c1']), JSON.stringify({ cands: d.cands.length, sel: d.sel }))
  await clickWings(); d = await rd()
  check('点翼 → inert Y 翼（旧版 miss）：matched=XY-Wing、0 删数、候选仍 114、反馈「成立但无可排除」、时间轴末块「逻辑工具：翼（Y翼） · 成立但无可排除」', d.result && d.result.status === 'inert' && /XY-Wing/.test(d.result.matched || '') && d.result.elim === '' && d.cands.length === 114 && /成立但无可排除/.test(d.fb) && d.blocks[d.blocks.length - 1] === '逻辑工具：翼（Y翼） · 成立但无可排除', JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, fb: d.fb, blocks: d.blocks.slice(-2) }))

  // ---------- E) 惰性 XYZ 翼：R22 ring r1c1[1,4,5] + r1c2[4,5] + r6c1[1,4] 3 格 → inert XYZ（旧版 miss） ----------
  await p.fresh(); await p.importPuzzle(JSON.stringify(stRing)); await p.tab('tools'); await sleep(420)
  await selectCells(['r1c1', 'r1c2', 'r6c1']); d = await rd()
  check('导入 R22 ring 并选惰性 XYZ 翼 3 格 r1c1/r1c2/r6c1', JSON.stringify(d.sel) === JSON.stringify(['r1c1', 'r1c2', 'r6c1']), JSON.stringify({ sel: d.sel }))
  await clickWings(); d = await rd()
  check('点翼 → inert XYZ 翼（旧版 miss）：matched=XYZ-Wing、0 删数、反馈「成立但无可排除」、时间轴末块「逻辑工具：翼（XYZ翼） · 成立但无可排除」', d.result && d.result.status === 'inert' && /XYZ-Wing/.test(d.result.matched || '') && d.result.elim === '' && /成立但无可排除/.test(d.fb) && d.blocks[d.blocks.length - 1] === '逻辑工具：翼（XYZ翼） · 成立但无可排除', JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim }, fb: d.fb, blocks: d.blocks.slice(-2) }))

  // ---------- F) 边界：R32 r9c9+r3c2+r5c3 仍 miss（续五十一 新增惰性 Y/XYZ 与多选并集不能把不构成翼的选区说成翼） ----------
  await p.fresh(); await p.importPuzzle(JSON.stringify(stR32)); await p.tab('tools'); await sleep(420)
  await selectCells(['r9c9', 'r3c2', 'r5c3']); d = await rd()
  const blocksF0 = d.blocks.length
  await clickWings(); d = await rd()
  check('R32 边界：选 r9c9/r3c2/r5c3 点翼仍 miss（不是 inert/不报任何翼、不删数、不写时间轴；反馈不构成翼）', d.result && d.result.status === 'miss' && !/Wing|翼|WXYZ/.test(d.result.matched || '') && d.result.elim === '' && d.blocks.length === blocksF0 && /不构成|未识别|未命中/.test(d.result.text || '') && !/WXYZ-Wing|XYZ-Wing|XY-Wing|W-Wing/.test(d.result.text || ''), JSON.stringify({ r: d.result && { s: d.result.status, m: d.result.matched, e: d.result.elim, text: (d.result.text || '').slice(0, 80) }, blocks: d.blocks.length, base: blocksF0 }))
})

async function main() {
  const only = ONLY_LIST.length ? loops.filter((l) => ONLY_LIST.some((o) => l.name.includes(o) || l.name.split(' ')[0] === o)) : loops
  if (!only.length) { console.error('no loops match --only ' + JSON.stringify(ONLY)); process.exit(2) }
  let server = null
  let chrome = null
  let ws = null
  const report = { startedAt: new Date().toISOString(), base: URL_ARG || '', loops: [], passed: 0, failed: 0, checks: 0, failedChecks: 0 }
  try {
    let base = URL_ARG
    if (!base) { const s = await startStaticServer(); server = s.server; base = s.base }
    report.base = base
    chrome = await launchChrome()
    ws = new WebSocket(chrome.target.webSocketDebuggerUrl)
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }) })
    const cdp = new CDP(ws)
    await cdp.send('Runtime.enable')
    await cdp.send('Page.enable')
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    const page = new Page(cdp, base)
    await page.navigate(base)
    for (const l of only) {
      const { check, checks, errors } = makeChecker()
      const t0 = Date.now()
      let fatal = ''
      try { await l.fn(page, { check }) } catch (e) { fatal = e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e) }
      const exCount = cdp.exceptions.length
      if (exCount) { check('no uncaught page exceptions', false, JSON.stringify(cdp.exceptions.slice(-3))); cdp.exceptions.length = 0 }
      const errCount = cdp.consoleErrors.length
      if (errCount) { check('no console errors', false, JSON.stringify(cdp.consoleErrors.slice(-3))); cdp.consoleErrors.length = 0 }
      const ok = !fatal && errors.length === 0
      const rec = { name: l.name, ok, ms: Date.now() - t0, checks: checks.length, failed: errors.length, errors, fatal: fatal || undefined }
      report.loops.push(rec)
      if (ok) report.passed += 1; else report.failed += 1
      report.checks += checks.length
      report.failedChecks += errors.length + (fatal ? 1 : 0)
      const mark = ok ? 'PASS' : 'FAIL'
      console.log(`[${mark}] ${l.name} — ${checks.length} checks, ${errors.length} failed${fatal ? ', FATAL: ' + fatal : ''} (${rec.ms}ms)`)
      if (!ok) {
        for (const e of errors) console.log('       ✗ ' + e)
        if (fatal) console.log('       FATAL ' + fatal)
      }
      if (VERBOSE && ok) for (const c of checks) console.log('       ✓ ' + c.name + (c.detail ? ' — ' + c.detail : ''))
    }
    report.finishedAt = new Date().toISOString()
    report.ok = report.failed === 0
    console.log(`\n${report.ok ? 'PASS' : 'FAIL'}: ${report.passed}/${only.length} loops, ${report.checks} checks, ${report.failedChecks} failed → ${base}`)
    if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2))
    if (JSON_OUT) console.log(JSON.stringify(report, null, 2))
    process.exitCode = report.ok ? 0 : 1
  } catch (e) {
    console.error('tool-loop-check harness error:', e && e.stack ? e.stack : e)
    process.exitCode = 2
  } finally {
    try { if (ws) ws.close() } catch { /* ignore */ }
    try { if (chrome && chrome.child) chrome.child.kill('SIGKILL') } catch { /* ignore */ }
    try { if (chrome && chrome.profile) rmSync(chrome.profile, { recursive: true, force: true }) } catch { /* ignore */ }
    try { if (server) server.close() } catch { /* ignore */ }
  }
}

main()
