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
    if (!info || info.missing) throw new Error('click: missing ' + sel)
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
  async tab(tool) {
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
  // 续十七 (17:35 user): 颜色对「选中」必须有蓝色高亮（浅蓝底+蓝字），不用等设起点/画网才亮；
  // 「已显示但未选中」是另一种次级状态（白底+蓝边+蓝字），不能和选中混。
  const pairStyle = () => p.eval(`(() => [...document.querySelectorAll('figure [data-sb-two-preset]')].map((b) => { const cs = getComputedStyle(b); return { id: b.getAttribute('data-sb-two-preset'), active: b.getAttribute('data-sb-two-active'), pressed: b.getAttribute('aria-pressed'), bg: cs.backgroundColor, color: cs.color, border: cs.borderColor }; }))()`)
  const SOFT = 'rgb(237, 242, 255)', COBALT = 'rgb(27, 70, 181)', WHITE = 'rgb(255, 255, 255)'
  let ps = await pairStyle()
  let navyP = ps.find((x) => x.id === 'navy-yellow'), pineP = ps.find((x) => x.id === 'pine-pink')
  check('双色 选中态: 进入双色页签，当前选中的 夜航蓝/亮黄 立即浅蓝底+蓝字（未设起点也高亮）；未选中的 深松绿/亮粉 白底', navyP.active === 'true' && navyP.pressed === 'false' && navyP.bg === SOFT && navyP.color === COBALT && pineP.bg === WHITE && pineP.color !== COBALT, JSON.stringify({ navy: navyP, pine: pineP }))
  await p.opt('two:pair:pine-pink'); await sleep(220)
  ps = await pairStyle(); navyP = ps.find((x) => x.id === 'navy-yellow'); pineP = ps.find((x) => x.id === 'pine-pink')
  check('双色 选中态: 点未设起点的 深松绿/亮粉 → 蓝色选中立即出现（浅蓝底+蓝字；不用等“用了这个颜色”）；原选中 夜航蓝 回到白底', pineP.active === 'true' && pineP.pressed === 'false' && pineP.bg === SOFT && pineP.color === COBALT && navyP.active === 'false' && navyP.bg === WHITE, JSON.stringify({ navy: navyP, pine: pineP }))
  await p.opt('two:pair:navy-yellow'); await sleep(160)
  await p.opt('two:pair:navy-yellow'); await sleep(120)
  await p.cand(startCell, startDigit); await sleep(260)
  let st = await p.dom(); let ex = (await p.exportState()).state
  await p.opt('two:pair:pine-pink'); await sleep(220)
  ps = await pairStyle(); navyP = ps.find((x) => x.id === 'navy-yellow'); pineP = ps.find((x) => x.id === 'pine-pink')
  check('双色 选中 vs 显示: 选 深松绿/亮粉（无起点）→ 它蓝色选中；已显示网但未选中的 夜航蓝/亮黄 → 白底+蓝边+蓝字（两种状态不混）', pineP.active === 'true' && pineP.pressed === 'false' && pineP.bg === SOFT && pineP.color === COBALT && navyP.active === 'false' && navyP.pressed === 'true' && navyP.bg === WHITE && navyP.color === COBALT && navyP.border.indexOf('27, 70, 181') >= 0, JSON.stringify({ navy: navyP, pine: pineP }))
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

loop('als ALS：构建器选组/生成/notation+legend+export/清除/撤销/刷新', async (p, { check }) => {
  await p.fresh()
  await p.choosePuzzle('Nx34') // 地狱练习 ⑤ — full candidates contain an ALS XY-Wing
  await p.tab('candidate'); await p.opt('candidate:fillAll'); await sleep(220)
  const base = (await p.exportState()).state
  const baseId = base.stateId
  const wing = S.findAlsXyWing(base)
  check('test setup: Nx34 + 全标; found an ALS XY-Wing (1–2 cell groups)', !!wing, wing ? JSON.stringify({ A: wing.groups.A.cells, B: wing.groups.B.cells, C: wing.groups.C.cells, x: wing.x, y: wing.y, z: wing.z, targets: wing.targets }) : 'none found')
  if (!wing) return
  await p.tab('als')
  for (const gid of ['A', 'B', 'C']) {
    await p.opt('als:group:' + gid); await sleep(90)
    for (const c of wing.groups[gid].cells) { await p.cell(c); await sleep(100) }
  }
  const draft = await p.dom()
  const genEnabled = await p.eval(`(() => { const b = document.querySelector('[data-sb-option="als:generate"]'); return !!b && !b.disabled })()`)
  check('ALS builder: draft groups registered; 生成 enabled', genEnabled === true, JSON.stringify({ genEnabled, groups: draft.als.groups }))
  await p.opt('als:generate'); await sleep(360)
  const st = await p.dom(); const ex = (await p.exportState()).state
  const als0 = Array.isArray(ex.als) && ex.als.length === 1 ? ex.als[0] : null
  const exTargets = als0 ? (als0.targets || []).map((t) => t.cell).sort() : []
  check('ALS 生成: notation + legend + target markers rendered; DOM targets == export targets', st.als.notation > 0 && st.als.legendRows > 0 && st.als.targets.length === exTargets.length && JSON.stringify(st.als.targets.slice().sort()) === JSON.stringify(exTargets), JSON.stringify({ notation: st.als.notation, legendRows: st.als.legendRows, dom: st.als.targets, exp: exTargets }))
  check('ALS 生成: export als[0] is als-xy-wing with the chosen groups, X/Y between A–C / B–C, Z, targets', !!als0 && als0.type === 'als-xy-wing' && JSON.stringify(als0.groups.A.cells) === JSON.stringify(wing.groups.A.cells) && JSON.stringify(als0.groups.B.cells) === JSON.stringify(wing.groups.B.cells) && JSON.stringify(als0.groups.C.cells) === JSON.stringify(wing.groups.C.cells) && Array.isArray(als0.rc) && als0.rc.length === 2 && als0.rc[0].between.join() === 'A,C' && als0.rc[1].between.join() === 'B,C' && Array.isArray(als0.z) && als0.z.length > 0 && exTargets.length > 0 && als0.targets.every((t) => Array.isArray(t.digits) && t.digits.length > 0), JSON.stringify(als0 && { type: als0.type, groups: als0.groups, rc: als0.rc, z: als0.z, targets: als0.targets }))
  check('ALS: stateId unchanged (annotation only); history label ALS', ex.stateId === baseId && st.history.blocks.some((b) => /ALS|als/.test(b.label)), JSON.stringify({ stateId: ex.stateId, blocks: st.history.blocks.map((b) => b.label) }))
  await p.quick('undo'); await sleep(240)
  const undoDom = await p.dom(); const undoEx = (await p.exportState()).state
  check('ALS 撤销: notation gone & export als empty', undoDom.als.notation === 0 && (undoEx.als || []).length === 0, JSON.stringify({ notation: undoDom.als.notation, als: undoEx.als }))
  for (const gid of ['A', 'B', 'C']) { await p.opt('als:group:' + gid); await sleep(80); for (const c of wing.groups[gid].cells) { await p.cell(c); await sleep(100) } }
  await p.opt('als:generate'); await sleep(340)
  const clearClicked = await p.opt('als:clear'); await sleep(260)
  const clearedDom = await p.dom(); const clearedEx = (await p.exportState()).state
  check('ALS 清除: notation gone, export als empty, stateId unchanged', clearClicked === true && clearedDom.als.notation === 0 && (clearedEx.als || []).length === 0 && clearedEx.stateId === baseId, JSON.stringify({ clicked: clearClicked, notation: clearedDom.als.notation, als: clearedEx.als, stateId: clearedEx.stateId }))
  for (const gid of ['A', 'B', 'C']) { await p.opt('als:group:' + gid); await sleep(80); for (const c of wing.groups[gid].cells) { await p.cell(c); await sleep(100) } }
  await p.opt('als:generate'); await sleep(340)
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

loop('toolkeys 工具快捷键 QWER + ASDF（经典）：Q 填数/W 候选/E 着色/R 高亮/A 链/S 候选色/D 双色/F ALS；旧 H/L/K/T 失效；角标/aria/提示同步', async (p, { check }) => {
  await p.fresh()
  const tabs = await p.eval(`[...document.querySelectorAll('[data-sb-tool]')].map((e) => ({ tool: e.getAttribute('data-sb-tool'), key: (e.querySelector('[data-sb-tool-key]') || { getAttribute: () => null }).getAttribute('data-sb-tool-key'), aria: e.getAttribute('aria-keyshortcuts') }))`)
  const tools = tabs.map((t) => t.tool)
  const keys = tabs.map((t) => t.key)
  check('经典 8 工具页签：填数/候选/着色/高亮/链/候选色/双色/ALS，角标 Q W E R A S D F', JSON.stringify(tools) === JSON.stringify(['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'als']) && JSON.stringify(keys) === JSON.stringify(['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F']), JSON.stringify({ tools, keys }))
  check('aria-keyshortcuts 与角标一致（Q/W/E/R/A/S/D/F）', tabs.every((t) => t.aria === t.key), JSON.stringify(tabs.map((t) => t.aria)))
  // 提示行：候选模式（无选中）时 note 行显示快捷键提示（高亮模式 note 行显示高亮说明）
  await p.tab('candidate'); await sleep(180)
  const hintText = (await p.dom()).note || ''
  check('工具条提示写「快捷键 Q/W/E/R/A/S/D/F 切工具」（无旧 H/L/K/T 键位）', /快捷键 Q\/W\/E\/R\/A\/S\/D\/F 切工具/.test(hintText) && !/Q\/W\/E\/H\/L\/K\/T|H 高亮|L 链|K 候选色|T 双色/.test(hintText), JSON.stringify(hintText.slice(0, 80)))
  const base = (await p.exportState()).state
  const seq = [['q', 'digit'], ['w', 'candidate'], ['e', 'color'], ['r', 'highlight'], ['a', 'link'], ['s', 'candcolor'], ['d', 'two'], ['f', 'als']]
  const got = []
  for (const [k, want] of seq) {
    await p.key(k); await sleep(150)
    const d = await p.dom()
    got.push([k, d.activeTab, want, d.selection.length, d.history.steps])
  }
  check('按 Q/W/E/R/A/S/D/F 依次切到 填数/候选/着色/高亮/链/候选色/双色/ALS（8/8）', got.every((g) => g[1] === g[2] && g[3] === 0 && g[4] === 0), JSON.stringify(got.map((g) => g[0] + '→' + g[1])))
  await p.key('q'); await sleep(130)
  const oldKeys = []
  for (const k of ['h', 'l', 'k', 't']) { await p.key(k); await sleep(130); oldKeys.push([k, (await p.dom()).activeTab]) }
  check('旧工具键 H/L/K/T 不再切工具（停在 填数；古典 T 边界隐藏）', oldKeys.every((o) => o[1] === 'digit'), JSON.stringify(oldKeys))
  await p.key('a'); await sleep(130)
  check('A = 链（不再是 ALS）；再按 F = ALS', (await p.dom()).activeTab === 'link' && (await p.key('f'), await sleep(140), (await p.dom()).activeTab === 'als'), JSON.stringify({ afterA: 'link', afterF: 'als' }))
  const ex = (await p.exportState()).state
  check('切工具不改盘面/不写时间轴（stateId 不变、steps=0）', ex.stateId === base.stateId && (await p.dom()).history.steps === 0, JSON.stringify({ same: ex.stateId === base.stateId }))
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
    const afterReload = await p.eval(`(() => { const d = document.querySelector('[data-web-update-done]'); const t = d ? d.textContent.replace(/\\s+/g, ' ').trim() : ''; return { search: location.search, updateToast: !!document.querySelector('[data-web-update-toast]'), done: !!d, doneText: t, doneVersion: d ? d.getAttribute('data-web-update-done-version') : null, splash: !!document.querySelector('#boot-splash'), flag: (() => { try { return sessionStorage.getItem('sudoku-board-web:update-reloading:v1') } catch (e) { return 'ERR' } })(), board: !!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]'), hits: 0 } })()`)
    check('立即刷新: URL 带 ?v=<新版本> 重新加载、棋盘恢复、旧通知消失、启动页移除、reloading 标记清除', afterReload.search.includes('v=' + newer2) && afterReload.board === true && afterReload.updateToast === false && afterReload.splash === false && afterReload.flag === null && hits >= hitsBeforeReload, JSON.stringify(afterReload))
    check('重载完成 → 弹「已更新到最新版本」确认条（已更新 + 已更新到最新版本 + 新版本已生效/进度已保留；带当前版本号）', afterReload.done === true && /已更新/.test(afterReload.doneText) && /已更新到最新版本/.test(afterReload.doneText) && /新版本已生效/.test(afterReload.doneText) && /做题进度已自动保留/.test(afterReload.doneText) && afterReload.doneVersion === local, JSON.stringify({ done: afterReload.done, text: afterReload.doneText, v: afterReload.doneVersion, local }))
    await sleep(3300)
    const doneGone = await p.eval(`(() => ({ done: !!document.querySelector('[data-web-update-done]'), updateToast: !!document.querySelector('[data-web-update-toast]') }))()`)
    // manual refresh of the same ?v= URL → no done toast, no splash (reloading flag was cleared)
    await p.cdp.send('Page.reload')
    await sleep(500)
    await p.waitFor(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`, 30000, 'board mounted after manual reload')
    await sleep(900)
    const manualReload = await p.eval(`(() => ({ done: !!document.querySelector('[data-web-update-done]'), updateToast: !!document.querySelector('[data-web-update-toast]'), splash: !!document.querySelector('#boot-splash'), board: !!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]'), search: location.search }))()`)
    check('确认条约 2.8s 自动消失；手动刷新同一 ?v= URL 不再弹确认/不显示启动页（reloading 标记已清）', doneGone.done === false && doneGone.updateToast === false && manualReload.done === false && manualReload.updateToast === false && manualReload.splash === false && manualReload.board === true && manualReload.search.includes('v=' + newer2), JSON.stringify({ doneGone, manualReload }))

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
    // ---- 320 header: short labels fit (no cramped 4-char labels in 48px buttons) ----
    await metrics(320, 568); await p.fresh(); await sleep(500)
    const hdr320 = await p.eval(`(() => { const bs = [...document.querySelectorAll('.controls .btn')].map((b) => { const r = b.getBoundingClientRect(); const s = getComputedStyle(b); return { text: b.innerText.replace(/\\s+/g, ''), w: Math.round(r.width), h: Math.round(r.height), sw: b.scrollWidth, cw: b.clientWidth, fs: parseFloat(s.fontSize) } }).filter((b) => b.w > 0); return { bs, sw: document.documentElement.scrollWidth, iw: innerWidth } })()`)
    check('320×568 顶栏: 4 个可见按钮用短标签（随机/记录/状态/导入）且每键文字不溢出', hdr320.bs.length === 4 && hdr320.bs.some((b) => /记录/.test(b.text)) && hdr320.bs.some((b) => /状态/.test(b.text)) && !hdr320.bs.some((b) => /导出记录|导出状态/.test(b.text)) && hdr320.bs.every((b) => b.sw <= b.cw + 1 && b.h >= 44) && hdr320.sw <= hdr320.iw + 1, JSON.stringify(hdr320))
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
  check('选关: picker opens with 40 builtin cards', cards === 40, JSON.stringify({ cards }))
  const extraIds = await p.eval(`[...document.querySelectorAll('[data-web-picker-card]')].map((c) => c.getAttribute('data-puzzle-id')).filter((id) => /^Nx(5[6-9]|6[0-5])$/.test(id))`)
  check('选关: 硬核第二弹 10 cards Nx56–Nx65 present', JSON.stringify(extraIds) === JSON.stringify(['Nx56', 'Nx57', 'Nx58', 'Nx59', 'Nx60', 'Nx61', 'Nx62', 'Nx63', 'Nx64', 'Nx65']), JSON.stringify(extraIds))
  // 先载入第二弹首题 Nx56：应只含 24 给定（题面/机制与原 30 题走同一条加载路径）
  await p.click('[data-puzzle-id="Nx56"]')
  await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed')
  await p.waitBoard(); await sleep(300)
  const nx56 = (await p.exportState()).state
  check('选关: Nx56 loads 24 givens (second batch)', nx56.puzzle === 'Nx56' && Object.keys(nx56.values).length === 24 && Object.keys(nx56.candidates || {}).length === 0, JSON.stringify({ puzzle: nx56.puzzle, values: Object.keys(nx56.values).length }))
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
  // random from the filtered view (pool excludes active Nx26) → picker closes, another puzzle loads
  await p.click('[data-web-picker-random]')
  await p.waitFor(`!document.querySelector('[data-web-picker-modal]')`, 5000, 'picker closed after random')
  await p.waitBoard(); await sleep(320)
  const rnd = (await p.exportState()).state
  check('随机一题: loads a different puzzle from the pool', rnd.puzzle !== 'Nx26' && rnd.puzzle !== cur.puzzle, JSON.stringify({ before: cur.puzzle, after: rnd.puzzle }))
  // refresh: active random puzzle + Nx26 progress persist
  await p.reload()
  const afterReload = (await p.exportState()).state
  const dom = await p.dom()
  check('refresh: active puzzle persists; Nx26 做过 progress kept', afterReload.puzzle === rnd.puzzle && afterReload.stateId === rnd.stateId && dom.progress['Nx26'] && dom.progress['Nx26'].edited === true, JSON.stringify({ puzzle: afterReload.puzzle, progress: dom.progress }))
})


loop('hlsw 高亮切换交互矩阵（真实鼠标）：各工具点已填格开/关/切换、点空无候选格（链/候选色/双色都=选中该格+高亮保持，续十七统一）、棋盘空白边距保持（三字符工具）、候选点击不误切、多选（选中/未选中两态统一蓝；点已填格也直接选中）/修饰键纯选择、不改盘面/时间轴', async (p, { check }) => {
  const HL_TOOLS = ['highlight', 'digit', 'candidate', 'color', 'link', 'two', 'candcolor', 'als']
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
    if (tool === 'als') check('[als] 构建器里点已填格：切换高亮而不是加组，并提示不能加入组', /不能加入组|只点空格/.test(t) && d.als.groups.length === 0, JSON.stringify(t.slice(0, 60)))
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
    } else if (tool === 'als') {
      check('[als] 点空格 r2c1 → 加入 A 组（工具动作），高亮保持 4（sticky）', hlIs(d, 4) && /加入 A 组 r2c1/.test(t), JSON.stringify({ hl: d.hl.values.slice(0, 2), fb: t.slice(0, 40) }))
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
  // 2026-12-27 晚（续六）user: 「选中就是选中，没选中就是没选中」「闪黑一下…深黑的状态」
  // — all selected cells share ONE blue fill (no primary/non-primary shade, no highlight tint
  // stacking under selection); empty multi-adds keep the same colour.
  await p.cell('r1c1'); await sleep(160)
  await p.cell('r1c2', { at: 'corner' }); await sleep(170)
  d = await p.dom()
  let selFills = await p.eval(`[...document.querySelectorAll('[data-sb-selection]')].map(e=>({cell:e.getAttribute('data-sb-selection-cell'),fill:e.getAttribute('fill')}))`)
  check('多选 ON 选两空格 r1c1+r1c2：选中 fill 完全一致 rgba(11,79,189,.24)（不再有主/非主深浅）；高亮保持 4', d.selection.includes('r1c1') && d.selection.includes('r1c2') && selFills.length === 2 && selFills.every((x) => x.fill === 'rgba(11,79,189,.24)') && hlIs(d, 4) && d.multi === true, JSON.stringify({ sel: d.selection, fills: selFills, hl: d.hl.values.slice(0, 2) }))
  await p.cell('r1c4'); await sleep(170)
  d = await p.dom()
  check('多选 ON + 点同高亮数字的已填格：仍算勾选（选区含 r1c4），高亮保持 4', hlIs(d, 4) && d.selection.includes('r1c4') && d.multi === true, JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection }))
  await p.cell('r3c3'); await sleep(170)
  d = await p.dom()
  selFills = await p.eval(`[...document.querySelectorAll('[data-sb-selection]')].map(e=>({cell:e.getAttribute('data-sb-selection-cell'),fill:e.getAttribute('fill')}))`)
  check('多选 ON + 点另一已填格 r3c3(5)：高亮切到 5，旧多选框按「切高亮取消多选」清空；**点中的 r3c3 直接选中（蓝 .24，不再只是浅高亮/未选格）**；高亮值格不叠色（fill 仍 .24）；多选按钮仍 ON', d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':5')) && JSON.stringify(d.selection) === JSON.stringify(['r3c3']) && selFills.length === 1 && selFills[0].cell === 'r3c3' && selFills[0].fill === 'rgba(11,79,189,.24)' && d.multi === true, JSON.stringify({ hl: d.hl.values.slice(0, 2), sel: d.selection, fills: selFills, multi: d.multi }))
  await p.cell('r1c1', { at: 'corner' }); await sleep(170)
  d = await p.dom()
  selFills = await p.eval(`[...document.querySelectorAll('[data-sb-selection]')].map(e=>({cell:e.getAttribute('data-sb-selection-cell'),fill:e.getAttribute('fill')}))`)
  check('多选 ON 再点空格 r1c1：加到选区且两格选中 fill 完全一致（r3c3 高亮值格 + r1c1 空格都是 .24，点别处颜色不变）', d.selection.includes('r3c3') && d.selection.includes('r1c1') && selFills.length === 2 && selFills.every((x) => x.fill === 'rgba(11,79,189,.24)') && d.hl.values.length > 0 && d.hl.values.every((x) => x.endsWith(':5')) && d.multi === true, JSON.stringify({ sel: d.selection, fills: selFills }))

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

loop('hlclick 高亮重复点同数字已填/预置格（真实鼠标 × 8 工具 + Pad/手机真触摸）：点另一同数字格保持高亮（不再忽亮忽灭）、再点同一格才取消；填数后的高亮锚点', async (p, { check }) => {
  const HL_TOOLS = ['highlight', 'digit', 'candidate', 'color', 'link', 'two', 'candcolor', 'als']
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


loop('testdev 测试开发页（/test/）：地址链路 Nx36/Nx34/Nx25 + 工具模块（候选多选 → 三剑鱼 / XY-Wing / X链 / W-Wing → 删数）+ 撤销/整盘/未在所选/复制/重载 + 手机真触摸；首页右上角 GitHub 仓库链接', async (p, { check }) => {
  const devUrl = (q = '') => new URL('test/' + (q ? '?' + q : ''), p.base).href
  const gotoDev = async (q = '') => {
    await p.cdp.send('Page.navigate', { url: devUrl(q) + (q ? '&' : '?') + 'loop=' + Date.now() })
    await p.waitFor(`!!document.querySelector('[data-dev-board] [data-dev-cell="r1c1"]')`, 20000, 'dev page mounted')
    await sleep(360)
  }
  const dev = () => p.eval(`(() => {
    const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)]
    const res = q('[data-dev-result]')
    const gh = q('[data-dev-github]')
    return {
      title: document.title,
      addrs: qa('[data-dev-addr]').map((e) => ({ id: e.getAttribute('data-dev-addr'), active: e.getAttribute('aria-selected') === 'true', meta: e.querySelector('.addr-meta').textContent })),
      boardAddr: q('[data-dev-board-addr]') ? q('[data-dev-board-addr]').textContent : '',
      cells: qa('[data-dev-cell]').length,
      cands: qa('[data-dev-cand]').length,
      candCount: q('[data-dev-cand-count]') ? Number(q('[data-dev-cand-count]').textContent) : -1,
      givenCount: q('[data-dev-given-count]') ? Number(q('[data-dev-given-count]').textContent) : -1,
      selCount: q('[data-dev-sel-count]') ? Number(q('[data-dev-sel-count]').textContent) : -1,
      selChips: qa('[data-dev-sel]').map((e) => e.getAttribute('data-dev-sel')),
      selected: qa('.dev-cand.is-selected').map((e) => e.getAttribute('data-dev-cand')),
      resultHidden: res ? res.hidden : true,
      resultStatus: res ? res.getAttribute('data-dev-result-status') : null,
      resultTech: res ? res.getAttribute('data-dev-result-tech') : null,
      resultKind: res ? res.getAttribute('data-dev-result-kind') : null,
      resultMatched: res ? res.getAttribute('data-dev-result-matched') : null,
      resultHeadline: res ? res.getAttribute('data-dev-result-headline') : null,
      resultChips: qa('[data-dev-result-matched-tech]').map((e) => e.textContent),
      resultWhys: qa('[data-dev-result-why]').map((e) => e.getAttribute('data-dev-result-why')),
      resultWhysText: qa('[data-dev-result-why]').map((e) => e.textContent).join('；'),
      resultText: q('[data-dev-result-text]') ? q('[data-dev-result-text]').textContent : (res ? res.textContent : ''),
      ghostText: res ? res.textContent : '',
      ghosts: qa('[data-dev-ghost]').map((e) => e.getAttribute('data-dev-ghost')),
      placed: qa('[data-dev-placed]').map((e) => e.getAttribute('data-dev-value')),
      pattern: qa('.dev-cell.is-pattern').length,
      log: qa('[data-dev-log-entry]').map((e) => ({ status: e.getAttribute('data-dev-log-status'), addr: e.getAttribute('data-dev-log-addr'), tech: e.getAttribute('data-dev-log-tech'), label: e.getAttribute('data-dev-log-label'), matched: e.getAttribute('data-dev-log-matched'), kind: e.getAttribute('data-dev-log-kind'), undone: e.classList.contains('is-undone'), text: e.textContent })),
      logEmpty: !!q('[data-dev-log-empty]'),
      logCount: (q('[data-dev-log-count]') || {}).textContent || '',
      notice: q('[data-dev-notice]') && !q('[data-dev-notice]').hidden ? q('[data-dev-notice]').textContent : '',
      undoDisabled: q('[data-dev-undo]') ? q('[data-dev-undo]').disabled : null,
      prevDisabled: q('[data-dev-prev]') ? q('[data-dev-prev]').disabled : null,
      nextDisabled: q('[data-dev-next]') ? q('[data-dev-next]').disabled : null,
      reportVisible: q('[data-dev-report-box]') ? !q('[data-dev-report-box]').hidden : false,
      reportText: q('[data-dev-report-text]') ? q('[data-dev-report-text]').value : '',
      gh: gh ? { href: gh.getAttribute('href'), target: gh.getAttribute('target'), rel: gh.getAttribute('rel'), label: gh.getAttribute('aria-label') } : null,
      techCount: qa('[data-dev-tech]').length,
      groupCount: qa('.tech-group[data-dev-tech-group]').length,
      groupTitles: qa('.tech-group .tech-group-title').map((e) => e.textContent),
      aggCount: qa('[data-dev-tech-kind="aggregate"]').length,
      singleCount: qa('[data-dev-tech-kind="single"]').length,
      techLabels: qa('[data-dev-tech]').map((e) => e.getAttribute('data-dev-tech-label')),
      pill: (q('[data-dev-mode-pill]') || {}).textContent || '',
      mainBoard: !!q('figure svg[data-sb-svg]'),
      search: location.search,
      scrollW: document.documentElement.scrollWidth, vw: innerWidth,
    }
  })()`)
  const ghMain = () => p.eval(`(() => { const a = document.querySelector('[data-web-github-link]'); if (!a) return null; const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'), label: a.getAttribute('aria-label'), right: Math.round(r.right), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, svg: !!a.querySelector('svg path') } })()`)
  const selCands = async (keys) => { for (const k of keys) { await p.click(`[data-dev-cand="${k}"]`); await sleep(90) } await sleep(160) }

  // ---------- main page: GitHub repo icon top-right ----------
  await p.fresh(); await sleep(300)
  const gh = await ghMain()
  check('首页顶栏右上角有标准 GitHub 仓库图标：octocat SVG 链到 github.com/penglingwei/sudoku-board-dsh（新标签 noopener；x 在视口右缘 60px 内、y<40）', !!gh && gh.href === 'https://github.com/penglingwei/sudoku-board-dsh' && gh.target === '_blank' && String(gh.rel).includes('noopener') && /GitHub/.test(gh.label) && gh.svg && gh.vw - gh.right <= 60 && gh.top < 40 && gh.w >= 36 && gh.h >= 36 && String(gh.label).includes('penglingwei/sudoku-board-dsh'), JSON.stringify(gh))

  // ---------- dev page: chain load ----------
  await gotoDev('addresses=' + encodeURIComponent('Nx36/Nx34/Nx25'))
  let d = await dev()
  const techIds = await p.eval(`[...document.querySelectorAll('[data-dev-tech]')].map(e=>e.getAttribute('data-dev-tech'))`)
  check('测试开发页 /test/?addresses=Nx36/Nx34/Nx25：标题含「测试开发页」；链路 3 节点（Nx36 当前）；盘面 81 格 / 给定 24 / 候选 223；简化聚合工具 18 个 / 9 组（6 聚合：单数链 single-chain / 数对 pair / 带鳍鱼 finned / 三剑鱼 swordfish / XY-Wing y-wing / 唯一矩形 unique-rectangle；旧 x-chain / skyscraper / naked-pair 不再是独立按钮）；「候选多选 · 开」；页内 GitHub 图标；无横向溢出', /测试开发页/.test(d.title) && d.addrs.length === 3 && d.addrs[0].id === 'Nx36' && d.addrs[0].active && d.addrs[1].id === 'Nx34' && d.addrs[2].id === 'Nx25' && d.boardAddr === 'Nx36' && d.cells === 81 && d.givenCount === 24 && d.candCount === 223 && d.cands === 223 && d.techCount === 18 && d.groupCount === 9 && d.aggCount === 6 && d.singleCount === 12 && d.groupTitles.join('/') === '单数/数对/区块/鱼/带鳍鱼/翼/链/染色/唯一性' && ['swordfish', 'y-wing', 'single-chain', 'pair', 'finned', 'unique-rectangle'].every((t) => techIds.includes(t)) && ['x-chain', 'skyscraper', 'naked-pair', 'finned-x-wing', 'unique-rectangle-1'].every((t) => !techIds.includes(t)) && /候选多选/.test(d.pill) && !!d.gh && d.gh.href === 'https://github.com/penglingwei/sudoku-board-dsh' && d.gh.target === '_blank' && !d.mainBoard && d.scrollW <= d.vw, JSON.stringify({ title: d.title, addrs: d.addrs, board: d.boardAddr, cells: d.cells, given: d.givenCount, cand: d.candCount, techs: d.techCount, groups: d.groupTitles, agg: d.aggCount, pill: d.pill, scrollW: d.scrollW, vw: d.vw }))

  // ---------- Nx36: multi-select 7 candidate boxes (default multi-select in the tool module) → 三剑鱼 → 删 r9c4:4 ----------
  await selCands(['r1c1:4', 'r1c2:4', 'r1c5:4', 'r2c2:4', 'r2c5:4', 'r9c1:4', 'r9c2:4'])
  d = await dev()
  check('工具模块默认候选多选：点 7 个候选框 → 已选 7（chips 7 / 高亮 7），盘面未变（候选 223），未删数、无结果、撤销禁用', d.selCount === 7 && d.selChips.length === 7 && d.selected.length === 7 && d.candCount === 223 && d.ghosts.length === 0 && d.resultHidden && d.undoDisabled === true && d.logEmpty, JSON.stringify({ sel: d.selCount, chips: d.selChips, selected: d.selected, cand: d.candCount, ghosts: d.ghosts, undo: d.undoDisabled }))

  await p.click('[data-dev-tech="swordfish"]'); await sleep(420)
  d = await dev()
  check('点「三剑鱼」→ 命中并触发删数：删 r9c4:4（ghost 红线 + 候选 222 + 候选框 r9c4:4 消失）；结果 命中 + 已应用 + 命中说明 1 条（剑鱼（三阶鱼）…）；单技巧 kind=single；模式 7 格高亮；选择清空；记录 #1 Nx36 三剑鱼 · 删 r9c4:4（matched=swordfish）；链路 Nx36「已测 1 · 删 1」；撤销可用', d.resultHidden === false && d.resultStatus === 'hit' && d.resultTech === 'swordfish' && d.resultKind === 'single' && d.resultMatched === 'swordfish' && d.resultHeadline === '三剑鱼' && /命中/.test(d.resultText) && /已应用/.test(d.resultText) && d.resultText.includes('r9c4:4') && d.resultWhys.length === 1 && d.resultWhys[0] === 'swordfish' && /剑鱼（三阶鱼）/.test(d.resultWhysText) && d.ghosts.length === 1 && d.ghosts[0] === 'r9c4:4' && d.candCount === 222 && d.cands === 222 && (await p.eval(`!document.querySelector('[data-dev-cand="r9c4:4"]')`)) && d.pattern === 7 && d.selCount === 0 && d.log.length === 1 && d.log[0].status === 'hit' && d.log[0].addr === 'Nx36' && d.log[0].tech === 'swordfish' && d.log[0].label === '三剑鱼' && d.log[0].matched === 'swordfish' && d.log[0].text.includes('r9c4:4') && d.addrs[0].meta.includes('已测 1') && d.addrs[0].meta.includes('删 1') && d.undoDisabled === false, JSON.stringify({ status: d.resultStatus, tech: d.resultTech, kind: d.resultKind, matched: d.resultMatched, headline: d.resultHeadline, text: d.resultText.slice(0, 150), whys: d.resultWhys, ghosts: d.ghosts, cand: d.candCount, pattern: d.pattern, sel: d.selCount, log: d.log, meta: d.addrs[0].meta, undo: d.undoDisabled }))

  // ---------- undo ----------
  await p.click('[data-dev-undo]'); await sleep(360)
  d = await dev()
  check('撤销：ghost 消失、候选 r9c4:4 回来（候选 223）、模式高亮清除；记录保留并标「已撤销」；结果 已撤销；撤销禁用；链路不再显示删 1', d.ghosts.length === 0 && d.candCount === 223 && (await p.eval(`!!document.querySelector('[data-dev-cand="r9c4:4"]')`)) && d.pattern === 0 && d.resultStatus === 'undo' && /已撤销/.test(d.resultText) && d.log.length === 1 && d.log[0].undone === true && d.log[0].text.includes('已撤销') && d.undoDisabled === true && d.addrs[0].meta.includes('已测 1') && !/删 \d/.test(d.addrs[0].meta), JSON.stringify({ ghosts: d.ghosts, cand: d.candCount, status: d.resultStatus, text: d.resultText.slice(0, 90), log: d.log, meta: d.addrs[0].meta, undo: d.undoDisabled }))

  // ---------- no selection → whole-board lookup ----------
  await p.click('[data-dev-tech="swordfish"]'); await sleep(420)
  d = await dev()
  check('未选候选框直接点「三剑鱼」＝整盘查找：整盘查找命中（未选候选框）→ 删 r9c4:4（候选 222 / ghost）；记录 #2 整盘；选择仍 0', d.resultStatus === 'hit' && /整盘查找命中/.test(d.resultText) && /未选候选框/.test(d.resultText) && d.resultText.includes('r9c4:4') && d.candCount === 222 && d.ghosts.length === 1 && d.selCount === 0 && d.log.length === 2 && d.log[1].status === 'hit' && d.log[1].text.includes('整盘') && d.log[1].text.includes('r9c4:4') && d.addrs[0].meta.includes('删 1'), JSON.stringify({ status: d.resultStatus, text: d.resultText.slice(0, 130), cand: d.candCount, ghosts: d.ghosts, log: d.log.map((x) => ({ status: x.status, text: x.text.slice(0, 60), undone: x.undone })), meta: d.addrs[0].meta }))
  await p.click('[data-dev-undo]'); await sleep(320)

  // ---------- chain → Nx34: XY-Wing ----------
  await p.click('[data-dev-addr="Nx34"]'); await sleep(360)
  d = await dev()
  check('点链路节点 Nx34：盘面切到 Nx34（82 格候选 232 / 给定 23）；Nx34 当前、Nx36 仍保留之前记录；无残留 selection/ghost', d.boardAddr === 'Nx34' && d.cells === 81 && d.candCount === 232 && d.cands === 232 && d.givenCount === 23 && d.addrs[1].active && d.selCount === 0 && d.ghosts.length === 0 && d.resultHidden === true && d.addrs[0].meta.includes('已测 2'), JSON.stringify({ addr: d.boardAddr, cand: d.candCount, given: d.givenCount, addrs: d.addrs }))
  await selCands(['r2c5:9', 'r2c2:8', 'r3c4:8'])
  await p.click('[data-dev-tech="y-wing"]'); await sleep(420)
  d = await dev()
  check('Nx34 多选 3 个候选框（枢轴 r2c5:9 + 两翼 r2c2:8 / r3c4:8）→ 点「XY-Wing」→ 命中：删 r3c2:8、r3c3:8（2 ghost；候选 230）；结果 命中：XY-Wing + 已应用 + 说明（Y翼（XY-Wing）…）；kind=single / matched=y-wing；记录 Nx34 y-wing；Nx34「已测 1 · 删 2」；Nx36 记录不变', d.resultStatus === 'hit' && d.resultTech === 'y-wing' && d.resultKind === 'single' && d.resultMatched === 'y-wing' && d.resultHeadline === 'XY-Wing' && /命中/.test(d.resultText) && /XY-Wing/.test(d.resultText) && /已应用/.test(d.resultText) && d.resultText.includes('r3c2:8') && d.resultText.includes('r3c3:8') && d.resultWhys.join() === 'y-wing' && /Y翼（XY-Wing）/.test(d.resultWhysText) && d.ghosts.length === 2 && d.ghosts.includes('r3c2:8') && d.ghosts.includes('r3c3:8') && d.candCount === 230 && d.log.length === 3 && d.log[2].addr === 'Nx34' && d.log[2].tech === 'y-wing' && d.log[2].matched === 'y-wing' && d.log[2].status === 'hit' && d.addrs[1].meta.includes('已测 1') && d.addrs[1].meta.includes('删 2') && d.addrs[0].meta.includes('已测 2'), JSON.stringify({ status: d.resultStatus, tech: d.resultTech, kind: d.resultKind, matched: d.resultMatched, text: d.resultText.slice(0, 150), whys: d.resultWhys, ghosts: d.ghosts, cand: d.candCount, log: d.log.slice(-2), addrs: d.addrs }))

  // ---------- chain → Nx25: X-Chain ----------
  await p.click('[data-dev-addr="Nx25"]'); await sleep(360)
  await selCands(['r3c1:9', 'r3c2:9', 'r6c2:9', 'r6c3:9'])
  await p.click('[data-dev-tech="single-chain"]'); await sleep(420)
  d = await dev()
  check('Nx25 多选 4 个候选框（数字 9 链 r3c1→r3c2→r6c2→r6c3）→ 点「单数链」→ 聚合自动判断命中 X链+摩天楼：删 r1c3:9、r4c1:9（2 ghost；候选 229）；结果 kind=aggregate / headline=单数链 → X链、摩天楼 / 匹配 chips X链+摩天楼 / 命中说明 2 条；记录 matched=x-chain,skyscraper；Nx25「已测 1 · 删 2」', d.boardAddr === 'Nx25' && d.resultStatus === 'hit' && d.resultTech === 'single-chain' && d.resultKind === 'aggregate' && d.resultMatched === 'x-chain,skyscraper' && d.resultHeadline === '单数链 → X链、摩天楼' && d.resultChips.join('/') === 'X链/摩天楼' && /命中：单数链 → X链、摩天楼/.test(d.resultText) && /已应用/.test(d.resultText) && d.resultText.includes('r1c3:9') && d.resultText.includes('r4c1:9') && d.resultWhys.join() === 'x-chain,skyscraper' && /摩天楼/.test(d.resultWhysText) && d.ghosts.includes('r1c3:9') && d.ghosts.includes('r4c1:9') && d.candCount === 229 && d.log.length === 4 && d.log[3].addr === 'Nx25' && d.log[3].tech === 'single-chain' && d.log[3].label === '单数链' && d.log[3].matched === 'x-chain,skyscraper' && d.log[3].text.includes('单数链 → X链、摩天楼') && d.addrs[2].meta.includes('已测 1') && d.addrs[2].meta.includes('删 2'), JSON.stringify({ status: d.resultStatus, tech: d.resultTech, kind: d.resultKind, matched: d.resultMatched, headline: d.resultHeadline, chips: d.resultChips, text: d.resultText.slice(0, 170), whys: d.resultWhys, ghosts: d.ghosts, cand: d.candCount, log: d.log.slice(-1), meta: d.addrs[2].meta }))

  // ---------- selection-authoritative: wrong selection → 未在所选 (no change, found elsewhere) ----------
  await p.click('[data-dev-addr="Nx36"]'); await sleep(360)
  await selCands(['r5c5:1'])
  await p.click('[data-dev-tech="swordfish"]'); await sleep(420)
  d = await dev()
  check('所选不构成模式（Nx36 只选 r5c5:1）→ 点「三剑鱼」：未在所选（该技巧在别处存在），盘面不变（候选 223、无 ghost、不新增删数）；结果 kind=single / matched 空；记录 elsewhere；选择保留 1 个', d.resultStatus === 'elsewhere' && d.resultKind === 'single' && d.resultMatched === '' && /未在所选/.test(d.resultText) && /别处/.test(d.resultText) && /清空选择/.test(d.resultText) && d.resultText.includes('r9c4:4') && d.candCount === 223 && d.ghosts.length === 0 && d.selCount === 1 && d.log.length === 5 && d.log[4].status === 'elsewhere' && d.log[4].addr === 'Nx36' && d.undoDisabled === true, JSON.stringify({ status: d.resultStatus, kind: d.resultKind, text: d.resultText.slice(0, 160), cand: d.candCount, ghosts: d.ghosts, sel: d.selCount, log: d.log.slice(-1), undo: d.undoDisabled }))
  await p.click('[data-dev-sel-clear]'); await sleep(240)
  d = await dev()
  check('「清空选择」：已选 0、chips 0、结果收起；enough（随后可整盘查找）', d.selCount === 0 && d.selChips.length === 0 && d.resultHidden === true && d.candCount === 223, JSON.stringify({ sel: d.selCount, chips: d.selChips, resultHidden: d.resultHidden }))

  // ---------- copy test log ----------
  await p.click('[data-dev-copy]'); await sleep(360)
  d = await dev()
  check('「复制测试记录」：生成可复制文本（含 链路 Nx36 / Nx34 / Nx25、三剑鱼（Swordfish）、r9c4:4、XY-Wing、r3c2:8、单数链 → X链、摩天楼、r1c3:9、已撤销、未在所选）；提示已生成/已复制', d.reportVisible === true && /测试链路记录/.test(d.reportText) && d.reportText.includes('Nx36 / Nx34 / Nx25') && d.reportText.includes('三剑鱼（Swordfish）') && d.reportText.includes('r9c4:4') && d.reportText.includes('XY-Wing') && d.reportText.includes('r3c2:8') && d.reportText.includes('单数链 → X链、摩天楼') && d.reportText.includes('r1c3:9') && d.reportText.includes('已撤销') && d.reportText.includes('未在所选') && /已生成测试记录/.test(d.notice), JSON.stringify({ visible: d.reportVisible, notice: d.notice, head: d.reportText.split('\n').slice(0, 9) }))

  // ---------- address input: /Nx49/Nx53 → W-Wing → reset ----------
  await p.setInputValue('[data-dev-address-input]', '/Nx49/Nx53'); await sleep(120)
  await p.click('[data-dev-go]'); await sleep(460)
  d = await dev()
  check('地址输入 `/Nx49/Nx53` → 载入链路：2 节点（Nx49 当前 / Nx53 待测）；盘面 Nx49（给定 24 / 候选 223）；URL 同步 ?addresses=Nx49%2FNx53；之前链路记录保留', d.addrs.length === 2 && d.addrs[0].id === 'Nx49' && d.addrs[0].active && d.addrs[1].id === 'Nx53' && d.boardAddr === 'Nx49' && d.candCount === 223 && d.givenCount === 24 && d.search.includes('addresses=Nx49%2FNx53') && d.log.length === 5, JSON.stringify({ addrs: d.addrs, addr: d.boardAddr, cand: d.candCount, search: d.search, logLen: d.log.length }))
  await selCands(['r1c2:7', 'r9c1:7', 'r6c1:7', 'r6c2:7'])
  await p.click('[data-dev-tech="w-wing"]'); await sleep(420)
  d = await dev()
  check('Nx49 多选 4 个候选框（两双值格 7 + 数字 7 强链）→ 点「W-Wing」→ 命中：删 r1c1:4、r3c1:4、r7c2:4、r9c2:4（4 ghost；候选 219）；记录 Nx49 w-wing；Nx49「已测 1 · 删 4」', d.resultStatus === 'hit' && d.resultTech === 'w-wing' && /命中/.test(d.resultText) && /W翼|W-Wing/.test(d.resultText) && ['r1c1:4', 'r3c1:4', 'r7c2:4', 'r9c2:4'].every((k) => d.ghosts.includes(k)) && d.candCount === 219 && d.log.length === 6 && d.log[5].addr === 'Nx49' && d.log[5].tech === 'w-wing' && d.log[5].status === 'hit' && d.addrs[0].meta.includes('已测 1') && d.addrs[0].meta.includes('删 4'), JSON.stringify({ status: d.resultStatus, tech: d.resultTech, text: d.resultText.slice(0, 150), ghosts: d.ghosts, cand: d.candCount, meta: d.addrs[0].meta }))
  await p.click('[data-dev-reset]'); await sleep(400)
  d = await dev()
  check('「重载本题」：Nx49 回到题目最初（候选 223、无 ghost/模式/选择/结果）；本题记录清空（全局记录回到 6 步）；链路 Nx49 回到「当前」；提示已重载', d.candCount === 223 && d.ghosts.length === 0 && d.pattern === 0 && d.selCount === 0 && d.resultHidden === true && d.log.length === 5 && !d.log.some((x) => x.addr === 'Nx49') && d.addrs[0].active && !d.addrs[0].meta.includes('已测') && d.addrs[0].meta.includes('当前') && /已重载 Nx49/.test(d.notice), JSON.stringify({ cand: d.candCount, ghosts: d.ghosts, logLen: d.log.length, meta: d.addrs[0].meta, notice: d.notice }))

  // ---------- unknown address feedback ----------
  await p.setInputValue('[data-dev-address-input]', 'Nx99/foo'); await sleep(120)
  await p.click('[data-dev-go]'); await sleep(360)
  d = await dev()
  check('未知地址 `Nx99/foo`：提示未识别（Nx99、foo；仅支持内置题号 Nx25–Nx55），链路/盘面保持 Nx49/Nx53 不变', /未识别地址/.test(d.notice) && d.notice.includes('Nx99') && d.notice.includes('foo') && d.addrs.length === 2 && d.boardAddr === 'Nx49' && d.candCount === 223, JSON.stringify({ notice: d.notice, addrs: d.addrs.map((x) => x.id), addr: d.boardAddr }))

  // ---------- chain nav prev/next ----------
  await p.click('[data-dev-next]'); await sleep(360)
  let n1 = await dev()
  await p.click('[data-dev-prev]'); await sleep(360)
  let n2 = await dev()
  check('链路「下一题/上一题」：Nx49 → Nx53（给定 24 / 候选 230）→ 回 Nx49；边界按钮禁用状态正确', n1.boardAddr === 'Nx53' && n1.candCount === 230 && n1.addrs[1].active && n2.boardAddr === 'Nx49' && n2.addrs[0].active && n2.prevDisabled === true && n2.nextDisabled === false, JSON.stringify({ next: { addr: n1.boardAddr, cand: n1.candCount }, prev: { addr: n2.boardAddr, prevDisabled: n2.prevDisabled, nextDisabled: n2.nextDisabled } }))

  // ---------- 续十二: 简化聚合工具组（新链路）— 9 组 18 工具 / 聚合自动判断命中技巧 / 整盘 + 未在所选 / 排除法填数 ----------
  await sleep(200)
  await gotoDev('addresses=' + encodeURIComponent('Nx36/Nx34/Nx25'))
  d = await dev()
  const techIds2 = await p.eval(`[...document.querySelectorAll('[data-dev-tech]')].map(e=>e.getAttribute('data-dev-tech'))`)
  check('续十二 简化聚合工具组：9 组 18 个工具（12 单技巧 + 6 聚合）；组名 单数/数对/区块/鱼/带鳍鱼/翼/链/染色/唯一性；聚合按钮 单数链/数对/三数对/四数对/带鳍鱼/唯一矩形（旧 x-chain、skyscraper、naked-pair、finned-x-wing、unique-rectangle-1 不再单独出现）；按钮带「聚合」小标签', d.techCount === 18 && d.groupCount === 9 && d.aggCount === 6 && d.singleCount === 12 && d.groupTitles.join('/') === '单数/数对/区块/鱼/带鳍鱼/翼/链/染色/唯一性' && ['swordfish', 'y-wing', 'single-chain', 'pair', 'finned', 'unique-rectangle'].every((t) => techIds2.includes(t)) && ['x-chain', 'skyscraper', 'naked-pair', 'finned-x-wing', 'unique-rectangle-1'].every((t) => !techIds2.includes(t)) && (await p.eval(`[...document.querySelectorAll('[data-dev-tech-kind="aggregate"]')].every((b) => !!b.querySelector('.tech-agg-tag'))`)), JSON.stringify({ tech: d.techCount, groups: d.groupTitles, agg: d.aggCount, single: d.singleCount }))

  // 数对 (Nx36 whole-board): only hidden pair exists → tool auto-picks 隐性数对, applies 11 eliminations.
  await p.click('[data-dev-tech="pair"]'); await sleep(420)
  d = await dev()
  const pairElims = ['r3c8:7', 'r9c8:6', 'r9c8:7', 'r3c1:3', 'r3c1:7', 'r3c1:8', 'r3c1:9', 'r3c3:3', 'r3c3:7', 'r3c3:8', 'r3c3:9']
  check('Nx36 未选候选框点「数对」＝整盘：工具自动判断命中「隐性数对」；删 11 个（r3c8:7、r9c8:6…）；结果 kind=aggregate / headline=数对 → 隐性数对 / 匹配 chip 隐性数对 / 命中说明 1 条；ghost 11 / 候选 212 / 模式 4 格；记录 matched=hidden-pair；Nx36「已测 1 · 删 11」', d.resultStatus === 'hit' && d.resultKind === 'aggregate' && d.resultTech === 'pair' && d.resultMatched === 'hidden-pair' && d.resultHeadline === '数对 → 隐性数对' && d.resultChips.join('/') === '隐性数对' && /整盘查找命中/.test(d.resultText) && /整盘查找命中（未选候选框）：数对 → 隐性数对/.test(d.resultText) && pairElims.every((k) => d.resultText.includes(k)) && /已应用/.test(d.resultText) && d.resultWhys.join() === 'hidden-pair' && /隐性数对/.test(d.resultWhysText) && d.ghosts.length === 11 && pairElims.every((k) => d.ghosts.includes(k)) && d.candCount === 212 && d.pattern === 4 && d.selCount === 0 && d.log.length === 1 && d.log[0].tech === 'pair' && d.log[0].label === '数对' && d.log[0].matched === 'hidden-pair' && d.log[0].kind === 'aggregate' && d.log[0].text.includes('数对 → 隐性数对') && d.addrs[0].meta.includes('已测 1') && d.addrs[0].meta.includes('删 11'), JSON.stringify({ status: d.resultStatus, kind: d.resultKind, matched: d.resultMatched, headline: d.resultHeadline, chips: d.resultChips, text: d.resultText.slice(0, 150), whys: d.resultWhys, ghosts: d.ghosts.length, cand: d.candCount, pattern: d.pattern, log: d.log.slice(-1), meta: d.addrs[0].meta }))
  await p.click('[data-dev-undo]'); await sleep(360)
  d = await dev()
  check('数对命中后撤销：ghost 清空、候选回 223、模式清空；结果 已撤销（含 数对 → 隐性数对）；记录保留并标「已撤销」；撤销禁用', d.ghosts.length === 0 && d.candCount === 223 && d.pattern === 0 && d.resultStatus === 'undo' && /已撤销：数对 → 隐性数对/.test(d.resultText) && d.log.length === 1 && d.log[0].undone === true && d.undoDisabled === true, JSON.stringify({ ghosts: d.ghosts, cand: d.candCount, pattern: d.pattern, status: d.resultStatus, text: d.resultText.slice(0, 80), log: d.log }))

  // 三数对 (Nx36 whole-board): both naked triple and hidden triple hold → both named, elims unioned.
  await p.click('[data-dev-tech="triple"]'); await sleep(420)
  d = await dev()
  const tripleElims = ['r5c7:7', 'r5c7:8', 'r2c6:3', 'r3c8:7', 'r9c8:7', 'r4c8:7', 'r3c8:3', 'r3c7:2', 'r3c7:3']
  check('Nx36 整盘点「三数对」：显性三数组 + 隐性三数组都命中 → headline=三数对 → 显性三数组、隐性三数组 / chips 显性三数组+隐性三数组 / 删 9 个（r5c7:7、r2c6:3…）/ ghost 9 / 候选 214 / 模式 10 格 / 命中说明 2 条；记录 matched=naked-triple,hidden-triple', d.resultStatus === 'hit' && d.resultKind === 'aggregate' && d.resultTech === 'triple' && d.resultMatched === 'naked-triple,hidden-triple' && d.resultHeadline === '三数对 → 显性三数组、隐性三数组' && d.resultChips.join('/') === '显性三数组/隐性三数组' && d.resultText.includes('三数对 → 显性三数组、隐性三数组') && tripleElims.every((k) => d.resultText.includes(k)) && d.resultWhys.join('/') === 'naked-triple/hidden-triple' && d.ghosts.length === 9 && tripleElims.every((k) => d.ghosts.includes(k)) && d.candCount === 214 && d.pattern === 10 && d.log.length === 2 && d.log[1].tech === 'triple' && d.log[1].matched === 'naked-triple,hidden-triple' && d.addrs[0].meta.includes('已测 2') && d.addrs[0].meta.includes('删 9'), JSON.stringify({ status: d.resultStatus, matched: d.resultMatched, headline: d.resultHeadline, chips: d.resultChips, text: d.resultText.slice(0, 150), whys: d.resultWhys, ghosts: d.ghosts.length, cand: d.candCount, pattern: d.pattern, meta: d.addrs[0].meta }))
  await p.click('[data-dev-undo]'); await sleep(320)

  // 带鳍鱼 (Nx36 whole-board): finned X-Wing + finned Swordfish → one button, names listed, elims unioned.
  await p.click('[data-dev-tech="finned"]'); await sleep(420)
  d = await dev()
  check('Nx36 整盘点「带鳍鱼」：带鳍 X翼 + 带鳍三剑鱼都命中 → headline=带鳍鱼 → 带鳍 X翼、带鳍三剑鱼 / chips 2 个 / 删 r6c5:1、r4c1:2（2 ghost；候选 221）/ 模式 12 格 / 命中说明 2 条；记录 matched=finned-x-wing,finned-swordfish', d.resultStatus === 'hit' && d.resultKind === 'aggregate' && d.resultTech === 'finned' && d.resultMatched === 'finned-x-wing,finned-swordfish' && d.resultHeadline === '带鳍鱼 → 带鳍 X翼、带鳍三剑鱼' && d.resultChips.join('/') === '带鳍 X翼/带鳍三剑鱼' && d.resultText.includes('带鳍鱼 → 带鳍 X翼、带鳍三剑鱼') && d.resultText.includes('r6c5:1') && d.resultText.includes('r4c1:2') && d.resultWhys.join('/') === 'finned-x-wing/finned-swordfish' && d.ghosts.length === 2 && d.ghosts.includes('r6c5:1') && d.ghosts.includes('r4c1:2') && d.candCount === 221 && d.pattern === 12 && d.log.length === 3 && d.log[2].tech === 'finned' && d.log[2].matched === 'finned-x-wing,finned-swordfish' && d.addrs[0].meta.includes('已测 3') && d.addrs[0].meta.includes('删 2'), JSON.stringify({ status: d.resultStatus, matched: d.resultMatched, headline: d.resultHeadline, chips: d.resultChips, text: d.resultText.slice(0, 150), whys: d.resultWhys, ghosts: d.ghosts, cand: d.candCount, pattern: d.pattern, meta: d.addrs[0].meta }))
  await p.click('[data-dev-undo]'); await sleep(320)

  // 单数链 aggregate 未在所选: only r5c5:1 selected → names the aggregate + found-elsewhere patterns, no change.
  await selCands(['r5c5:1'])
  await p.click('[data-dev-tech="single-chain"]'); await sleep(420)
  d = await dev()
  check('Nx36 只选 r5c5:1 → 点「单数链」：未在所选（聚合名称 单数链（X链、起重机）+ 别处位置/删数），盘面不变（候选 223、无 ghost）；结果 kind=aggregate / matched 空 / headline=单数链；记录 elsewhere；选择保留 1', d.resultStatus === 'elsewhere' && d.resultKind === 'aggregate' && d.resultTech === 'single-chain' && d.resultMatched === '' && d.resultHeadline === '单数链' && /未在所选/.test(d.resultText) && /单数链（X链、起重机）/.test(d.resultText) && /别处/.test(d.resultText) && /清空选择/.test(d.resultText) && /r3c7:2/.test(d.resultText) && d.candCount === 223 && d.ghosts.length === 0 && d.selCount === 1 && d.resultWhys.length === 0 && d.log.length === 4 && d.log[3].status === 'elsewhere' && d.log[3].tech === 'single-chain' && d.log[3].matched === '' && d.addrs[0].meta.includes('已测 4'), JSON.stringify({ status: d.resultStatus, kind: d.resultKind, matched: d.resultMatched, headline: d.resultHeadline, text: d.resultText.slice(0, 200), cand: d.candCount, ghosts: d.ghosts, sel: d.selCount, log: d.log.slice(-1) }))
  await p.click('[data-dev-sel-clear]'); await sleep(260)
  d = await dev()
  check('聚合未在所选后「清空选择」：已选 0、chips 0、结果收起；随后整盘点「单数链」→ 命中 X链+起重机', d.selCount === 0 && d.selChips.length === 0 && d.resultHidden === true && d.candCount === 223, JSON.stringify({ sel: d.selCount, resultHidden: d.resultHidden }))

  // 单数链 whole-board on Nx36: X链 + 起重机 (auto-detected; each named in result + log).
  await p.click('[data-dev-tech="single-chain"]'); await sleep(420)
  d = await dev()
  check('Nx36 整盘点「单数链」：自动判断命中 X链 + 起重机 → headline=单数链 → X链、起重机 / chips 2 个 / 删 r3c7:2、r4c1:2（2 ghost；候选 221）/ 模式 8 格 / 命中说明 2 条；记录 matched=x-chain,crane、label=单数链；Nx36「已测 5 · 删 2」', d.resultStatus === 'hit' && d.resultKind === 'aggregate' && d.resultTech === 'single-chain' && d.resultMatched === 'x-chain,crane' && d.resultHeadline === '单数链 → X链、起重机' && d.resultChips.join('/') === 'X链/起重机' && /整盘查找命中/.test(d.resultText) && /整盘查找命中（未选候选框）：单数链 → X链、起重机/.test(d.resultText) && d.resultText.includes('r3c7:2') && d.resultText.includes('r4c1:2') && d.resultWhys.join('/') === 'x-chain/crane' && d.ghosts.length === 2 && d.ghosts.includes('r3c7:2') && d.ghosts.includes('r4c1:2') && d.candCount === 221 && d.pattern === 8 && d.log.length === 5 && d.log[4].tech === 'single-chain' && d.log[4].label === '单数链' && d.log[4].matched === 'x-chain,crane' && d.log[4].text.includes('单数链 → X链、起重机') && d.addrs[0].meta.includes('已测 5') && d.addrs[0].meta.includes('删 2'), JSON.stringify({ status: d.resultStatus, matched: d.resultMatched, headline: d.resultHeadline, chips: d.resultChips, text: d.resultText.slice(0, 170), whys: d.resultWhys, ghosts: d.ghosts, cand: d.candCount, pattern: d.pattern, meta: d.addrs[0].meta }))
  await p.click('[data-dev-undo]'); await sleep(340)

  // 排除法 (hidden single) whole-board: fills 5 cells on Nx36 in one node (placements path + auto clean peers).
  await p.click('[data-dev-tech="hidden-single"]'); await sleep(460)
  d = await dev()
  const placedWanted = ['r4c2=5', 'r4c6=2', 'r5c7=4', 'r6c2=1', 'r7c4=4']
  const candAfterHS = d.candCount
  check('Nx36 整盘点「排除法」：自动填 5 格（r5c7=4、r7c4=4、r6c2=1、r4c2=5、r4c6=2）→ 填数路径 + 自动清同行/列/宫候选（候选数减少）；结果 命中：排除法，填 … / 无 ghost / 模式含 5 格；记录 tech=hidden-single（single）含 填 r5c7=4；撤销可用', d.resultStatus === 'hit' && d.resultKind === 'single' && d.resultTech === 'hidden-single' && d.resultMatched === 'hidden-single' && d.resultHeadline === '排除法' && d.resultChips.length === 0 && /整盘查找命中/.test(d.resultText) && /整盘查找命中（未选候选框）：排除法/.test(d.resultText) && /填 r5c7=4、r7c4=4、r6c2=1、r4c2=5、r4c6=2（已应用）/.test(d.resultText) && d.resultWhys.join() === 'hidden-single' && d.resultWhysText.includes('排除法') && d.ghosts.length === 0 && d.placed.length === 5 && placedWanted.every((p) => d.placed.includes(p.split('=')[0])) && d.candCount < 223 && d.candCount === candAfterHS && d.pattern === 5 && d.log.length === 6 && d.log[5].tech === 'hidden-single' && d.log[5].kind === 'single' && d.log[5].text.includes('填 r5c7=4') && d.undoDisabled === false, JSON.stringify({ status: d.resultStatus, kind: d.resultKind, text: d.resultText.slice(0, 160), whys: d.resultWhys, placed: d.placed, cand: d.candCount, pattern: d.pattern, log: d.log.slice(-1) }))
  await p.click('[data-dev-undo]'); await sleep(360)
  d = await dev()
  check('排除法填数后撤销：5 格填数清空、候选回 223、ghost/模式清空；记录保留并标「已撤销」；结果 已撤销：排除法（填 …）', d.placed.length === 0 && d.candCount === 223 && d.ghosts.length === 0 && d.pattern === 0 && d.resultStatus === 'undo' && /已撤销：排除法（填 r5c7=4/.test(d.resultText) && d.log.length === 6 && d.log[5].undone === true, JSON.stringify({ placed: d.placed, cand: d.candCount, text: d.resultText.slice(0, 90), log: d.log.slice(-1) }))

  // 单数链 whole-board on Nx34: all four single-digit chain detectors hit → 4 names, 5 elims.
  await p.click('[data-dev-addr="Nx34"]'); await sleep(360)
  await p.click('[data-dev-tech="single-chain"]'); await sleep(460)
  d = await dev()
  check('Nx34 整盘点「单数链」：X链 + 摩天楼 + 双线风筝 + 起重机 4 个都命中 → headline=单数链 → X链、摩天楼、双线风筝、起重机 / chips 4 个 / 删 r8c2:3、r4c6:4、r5c6:4、r6c6:4、r5c2:5（5 ghost；候选 227）/ 命中说明 4 条；Nx34「已测 1 · 删 5」', d.boardAddr === 'Nx34' && d.resultStatus === 'hit' && d.resultKind === 'aggregate' && d.resultTech === 'single-chain' && d.resultMatched === 'x-chain,skyscraper,two-string-kite,crane' && d.resultHeadline === '单数链 → X链、摩天楼、双线风筝、起重机' && d.resultChips.join('/') === 'X链/摩天楼/双线风筝/起重机' && d.resultText.includes('单数链 → X链、摩天楼、双线风筝、起重机') && ['r8c2:3', 'r4c6:4', 'r5c6:4', 'r6c6:4', 'r5c2:5'].every((k) => d.resultText.includes(k)) && d.resultWhys.length === 4 && d.ghosts.length === 5 && d.candCount === 227 && d.pattern === 18 && d.log[d.log.length - 1].tech === 'single-chain' && d.log[d.log.length - 1].matched === 'x-chain,skyscraper,two-string-kite,crane' && d.addrs[1].meta.includes('已测 1') && d.addrs[1].meta.includes('删 5'), JSON.stringify({ status: d.resultStatus, matched: d.resultMatched, headline: d.resultHeadline, chips: d.resultChips, text: d.resultText.slice(0, 190), whys: d.resultWhys, ghosts: d.ghosts.length, cand: d.candCount, pattern: d.pattern, meta: d.addrs[1].meta }))

  // 单数链 whole-board on Nx25: X链 + 摩天楼 (2 names, same 2 elims) — no selection needed for the aggregate.
  await p.click('[data-dev-addr="Nx25"]'); await sleep(360)
  await p.click('[data-dev-tech="single-chain"]'); await sleep(460)
  d = await dev()
  check('Nx25 整盘点「单数链」：自动判断命中 X链 + 摩天楼 → headline=单数链 → X链、摩天楼 / chips 2 个 / 删 r1c3:9、r4c1:9（2 ghost；候选 229）/ 命中说明 2 条；Nx25「已测 1 · 删 2」', d.boardAddr === 'Nx25' && d.resultStatus === 'hit' && d.resultKind === 'aggregate' && d.resultMatched === 'x-chain,skyscraper' && d.resultHeadline === '单数链 → X链、摩天楼' && d.resultChips.join('/') === 'X链/摩天楼' && d.resultText.includes('单数链 → X链、摩天楼') && d.resultText.includes('r1c3:9') && d.resultText.includes('r4c1:9') && d.resultWhys.join('/') === 'x-chain/skyscraper' && d.ghosts.length === 2 && d.candCount === 229 && d.pattern === 4 && d.log[d.log.length - 1].matched === 'x-chain,skyscraper' && d.addrs[2].meta.includes('已测 1') && d.addrs[2].meta.includes('删 2'), JSON.stringify({ status: d.resultStatus, matched: d.resultMatched, headline: d.resultHeadline, chips: d.resultChips, text: d.resultText.slice(0, 160), whys: d.resultWhys, ghosts: d.ghosts, cand: d.candCount, pattern: d.pattern, meta: d.addrs[2].meta }))

  // ---------- phone 390×844 real touch: Nx34 XY-Wing ----------
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await p.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await gotoDev('addresses=Nx34'); await sleep(320)
  const touchTap = async (sel, radius = 26) => {
    const r = await p.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
    if (!r) throw new Error('touchTap missing ' + sel)
    const pt = { x: r.x, y: r.y, radiusX: radius, radiusY: radius, force: 1, id: 1 }
    await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] }); await sleep(55)
    await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(300)
  }
  await sleep(400)
  d = await dev()
  const mobileBefore = { addr: d.boardAddr, cells: d.cells, cand: d.candCount, cands: d.cands, scrollW: d.scrollW, vw: d.vw }
  await touchTap('[data-dev-cand="r2c5:9"]'); await touchTap('[data-dev-cand="r2c2:8"]'); await touchTap('[data-dev-cand="r3c4:8"]')
  d = await dev()
  const mobileSel = { sel: d.selCount, selected: d.selected.length, chips: d.selChips.length }
  await touchTap('[data-dev-tech="y-wing"]'); await sleep(260)
  d = await dev()
  check('手机 390×844 真触摸：/test/?addresses=Nx34 无横向溢出（scrollW≤vw）；点 3 个候选框 → 已选 3；点「XY-Wing」→ 命中删 r3c2:8、r3c3:8（2 ghost；候选 230）；记录 Nx34 y-wing', d.scrollW <= d.vw && mobileBefore.addr === 'Nx34' && mobileBefore.cells === 81 && mobileBefore.cand === 232 && mobileSel.sel === 3 && mobileSel.selected === 3 && mobileSel.chips === 3 && d.resultStatus === 'hit' && d.resultTech === 'y-wing' && d.ghosts.includes('r3c2:8') && d.ghosts.includes('r3c3:8') && d.candCount === 230 && d.log.some((x) => x.addr === 'Nx34' && x.tech === 'y-wing' && x.status === 'hit' && !x.undone), JSON.stringify({ before: mobileBefore, sel: mobileSel, status: d.resultStatus, ghosts: d.ghosts, cand: d.candCount, scrollW: d.scrollW, vw: d.vw }))
  await p.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await p.navigate(p.base)
})

/* ------------------------------------------------------------------ main */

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
