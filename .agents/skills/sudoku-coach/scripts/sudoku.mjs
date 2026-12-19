#!/usr/bin/env node
// sudoku-coach command driver: compact UI automation for sudoku.coach play pages.
// Commands: init, read, clear, fill, cand, color, border.
// Requires Node >= 22 (global WebSocket). Attaches to Chrome/CDP on SUDOKU_CDP_PORT (default 9333);
// auto-starts a headless Chromium if no CDP endpoint is listening.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const DEFAULT_URL = process.env.SUDOKU_URL || 'https://sudoku.coach/zh-cn/s/MaEw';
const PORT = Number(process.env.SUDOKU_CDP_PORT || 9333);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastClearClick = 0;
let lastCellDown = { key: null, t: 0 };

// ---------- CDP ----------
class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(`${msg.error.code}: ${msg.error.message}`));
          else p.resolve(msg.result);
        }
      } else {
        this.events.push(msg);
        for (const w of [...this.waiters]) {
          if (w.method === msg.method) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            w.resolve(msg.params);
          }
        }
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  waitEvent(method, timeout = 30000) {
    const hit = this.events.find((e) => e.method === method);
    if (hit) {
      this.events.splice(this.events.indexOf(hit), 1);
      return Promise.resolve(hit.params);
    }
    return new Promise((resolve, reject) => {
      const w = { method, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error(`timeout waiting for ${method}`));
      }, timeout);
    });
  }
}

async function versionOk() {
  try {
    const r = await fetch(`${BASE}/json/version`);
    return r.ok;
  } catch {
    return false;
  }
}

function findChrome() {
  const explicit = process.env.SUDOKU_CHROME_BIN || process.env.CHROME_BIN;
  if (explicit && fs.existsSync(explicit)) return { bin: explicit, shell: /headless-shell/.test(explicit) };
  const candidates = [];
  if (process.platform === 'darwin') {
    const pw = path.join(os.homedir(), '.cache', 'ms-playwright');
    if (fs.existsSync(pw)) {
      for (const d of fs.readdirSync(pw).filter((x) => x.startsWith('chromium_headless_shell-'))) {
        candidates.push({ bin: path.join(pw, d, 'chrome-headless-shell'), shell: true });
      }
      for (const d of fs.readdirSync(pw).filter((x) => x.startsWith('chromium-'))) {
        candidates.push({ bin: path.join(pw, d, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'), shell: false });
      }
    }
    candidates.push({ bin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', shell: false });
  } else if (process.platform === 'linux') {
    for (const b of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
      candidates.push({ bin: b, shell: false });
    }
  }
  for (const c of candidates) if (fs.existsSync(c.bin)) return c;
  return null;
}

async function ensureBrowser() {
  if (await versionOk()) return;
  const chrome = findChrome();
  if (!chrome) throw new Error('no Chrome/Chromium found; set SUDOKU_CHROME_BIN');
  const profile = process.env.SUDOKU_PROFILE || path.join(process.cwd(), '.browser', 'sudoku-profile');
  fs.mkdirSync(profile, { recursive: true });
  const args = [
    chrome.shell ? '--headless' : '--headless=new',
    '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1440,1200', '--no-first-run', 'about:blank',
  ];
  const child = spawn(chrome.bin, args, { detached: true, stdio: 'ignore' });
  child.unref();
  for (let i = 0; i < 100; i++) {
    await sleep(200);
    if (await versionOk()) return;
  }
  throw new Error(`browser did not expose CDP on ${PORT}`);
}

async function attach() {
  await ensureBrowser();
  let list = await (await fetch(`${BASE}/json/list`)).json();
  let target = list.find((t) => t.type === 'page' && /sudoku\.coach/.test(t.url))
    || list.find((t) => t.type === 'page');
  if (!target) {
    target = await (await fetch(`${BASE}/json/new?about:blank`, { method: 'PUT' })).json();
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  return cdp;
}

async function evalPage(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (res.exceptionDetails) {
    throw new Error(`page eval failed: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
  }
  return res.result.value;
}

async function waitFor(cdp, jsPredicate, timeout = 15000, interval = 150) {
  const t0 = Date.now();
  last: while (Date.now() - t0 < timeout) {
    try {
      if (await evalPage(cdp, jsPredicate)) return true;
    } catch {}
    await sleep(interval);
  }
  return false;
}

async function mouseClick(cdp, x, y, opts = {}) {
  const { modifiers = 0, count = 1 } = opts;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await sleep(35);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: count, modifiers });
  await sleep(25);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: count, modifiers });
  await sleep(30);
}

async function pressKey(cdp, key) {
  const vk = { Escape: 27, Backspace: 8, Delete: 46, Enter: 13 }[key] || 0;
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(40);
}

async function mouseDrag(cdp, x1, y1, x2, y2) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
  await sleep(25);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: x1 + ((x2 - x1) * i) / steps,
      y: y1 + ((y2 - y1) * i) / steps,
      button: 'left', buttons: 1,
    });
    await sleep(12);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(45);
}

async function clickCell(cdp, geo, r, c, modifiers = 0) {
  const key = `${r},${c}`;
  const dt = Date.now() - lastCellDown.t;
  if (lastCellDown.key === key && dt < 340) await sleep(340 - dt);
  await mouseClick(cdp, geo.x0 + (c + 0.5) * geo.cs, geo.y0 + (r + 0.5) * geo.cs, { modifiers });
  lastCellDown = { key, t: Date.now() };
}

// ---------- DOM helpers ----------
async function clickText(cdp, texts) {
  const arr = JSON.stringify(texts);
  const out = await evalPage(cdp, `(() => {
    const texts = ${arr};
    const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
    const all = [...document.querySelectorAll('*')];
    const cand = all.filter((e) => {
      const r = e.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return false;
      const t = norm(e.innerText);
      return t && texts.includes(t);
    });
    if (!cand.length) return 'not found';
    cand.sort((a, b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length);
    cand[0].click();
    return 'ok';
  })()`);
  if (out !== 'ok') throw new Error(`menu item not found: ${texts.join('/')}`);
  await sleep(300);
}

async function openOptions(cdp) {
  const ok = await evalPage(cdp, `(() => {
    let b = document.querySelector('[role="button"].jX503');
    if (!b) {
      // fallback: toolbar button whose hover tooltip is Options; currently first button in toolbar row.
      b = [...document.querySelectorAll('[role="button"]')].find((e) => {
        const r = e.getBoundingClientRect();
        return r.y > 150 && r.y < 215 && r.x > 850 && r.width === 40 && e.querySelector('.material-icons');
      });
    }
    if (!b) return false;
    b.click();
    return true;
  })()`);
  if (!ok) throw new Error('options button not found');
  await sleep(350);
}

async function isMultiPad(cdp) {
  return evalPage(cdp, `(() => {
    const vis = (id) => { const e = document.getElementById(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; };
    return vis('jX2sb') && vis('jX1cz') && vis('jX14q') && vis('jX11o');
  })()`);
}

async function ensureMultiPad(cdp) {
  if (await isMultiPad(cdp)) return;
  await pressKey(cdp, 'Escape');
  // "More panel layout" (multi-pad) is what exposes all pads at once; try it first.
  for (const labels of [
    ['切换到更多面板布局', 'Switch to Multi Pad Layout'],
    ['切换到更多控制面板', 'Toggle Additional Control Buttons'],
  ]) {
    try {
      await openOptions(cdp);
      await clickText(cdp, labels);
    } catch {}
    await sleep(800);
    if (await isMultiPad(cdp)) break;
    await pressKey(cdp, 'Escape');
    await sleep(150);
  }
  if (!(await isMultiPad(cdp))) throw new Error('could not switch to multi-pad layout');
  await evalPage(cdp, 'window.scrollTo(0, 0); true');
}

// ---------- page state ----------
async function readRaw(cdp) {
  return evalPage(cdp, `(() => {
    const b = window.jX3?.jXs?.jX4?.jX4p;
    if (!b || !b.jXf) return null;
    const name = (i) => 'r' + (Math.floor(i / 9) + 1) + 'c' + (i % 9 + 1);
    const values = b.jXf.map((c) => (c.jX8k > 0 ? c.jX8k : 0)).join('');
    const cands = {};
    const colors = {};
    b.jXf.forEach((c, i) => {
      const ds = [];
      c.jX4z.forEach((v, d) => { if (v && d >= 1 && d <= 9) ds.push(d); });
      if (ds.length) cands[name(i)] = ds;
      if (c.jX63 && c.jX63.length) colors[name(i)] = c.jX63.slice().sort();
    });
    return { values, cands, colors, lines: Object.keys(b.jXu4 || {}), lineColors: Object.fromEntries(Object.entries(b.jXu4 || {}).map(([k, v]) => [k, v.colour || ''])) };
  })()`);
}

async function getGeo(cdp) {
  return evalPage(cdp, `(() => {
    const b = window.jX3?.jXs?.jX4;
    if (!b || !b.jX8c || !b.jXs5 || !b.jXkh) return null;
    const r = b.jXs5.getBoundingClientRect();
    return { x0: r.x + b.jX8c.x, y0: r.y + b.jX8c.y, cs: b.jXkh };
  })()`);
}

function cellIndex(cell) {
  return cell.r * 9 + cell.c;
}

async function selectionCoords(cdp) {
  return evalPage(cdp, `(() => {
    const im = window.jX3?.jXs?.jX4?.jX2n;
    if (!im) return [];
    return Object.keys(im.jXji || {}).map((k) => { const p = im.jX4.jX2gg(+k); return [p.y, p.x]; });
  })()`);
}

async function selectCells(cdp, cells) {
  const uniq = [];
  const seen = new Set();
  for (const [r, c] of cells) {
    const k = `${r},${c}`;
    if (!seen.has(k)) { seen.add(k); uniq.push([r, c]); }
  }
  if (!uniq.length) return;
  const want = new Set(uniq.map(([r, c]) => `${r},${c}`));
  const isWanted = (sel) => {
    const got = new Set(sel.map(([r, c]) => `${r},${c}`));
    return got.size === want.size && [...want].every((x) => got.has(x));
  };
  // Short-circuit: already selected (e.g. consecutive ops on the same cells).
  if (isWanted(await selectionCoords(cdp))) return;
  let lastSel = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) {
      await pressKey(cdp, 'Escape');
      await sleep(140);
    }
    const geo = await getGeo(cdp);
    if (!geo) throw new Error('board geometry unavailable');
    await clickCell(cdp, geo, uniq[0][0], uniq[0][1], 0);
    for (const [r, c] of uniq.slice(1)) {
      await clickCell(cdp, geo, r, c, 8);
    }
    await sleep(45);
    const sel = await selectionCoords(cdp);
    lastSel = sel;
    if (isWanted(sel)) return;
    await sleep(100);
  }
  throw new Error(`selection mismatch for ${uniq.map(([r, c]) => `r${r + 1}c${c + 1}`).join(',')} (got ${lastSel.map(([r, c]) => `r${r + 1}c${c + 1}`).join(',') || 'none'})`);
}

async function clickPadDigit(cdp, padId, digit) {
  const out = await evalPage(cdp, `(() => {
    const root = document.getElementById(${JSON.stringify(padId)});
    if (!root) return 'no pad';
    const btn = [...root.querySelectorAll('.jXae')].find((e) => (e.innerText || '').trim() === ${JSON.stringify(String(digit))});
    if (!btn) return 'no button';
    btn.click();
    return 'ok';
  })()`);
  if (out !== 'ok') throw new Error(`solution pad click failed: ${out}`);
  await sleep(55);
}

async function clickColor(cdp, idx) {
  const out = await evalPage(cdp, `(() => {
    const root = document.getElementById('jX1cz');
    if (!root) return 'no pad';
    const btns = [...root.querySelectorAll('.jXae')];
    if (${idx} < 0 || ${idx} >= btns.length) return 'bad index';
    btns[${idx}].click();
    return 'ok';
  })()`);
  if (out !== 'ok') throw new Error(`color click failed: ${out}`);
  await sleep(55);
}

async function clearSelectedColors(cdp) {
  // The color-pad backspace has a <300ms double-click handler that clears colors on the whole board.
  // Call it at most once per group, only when the selection actually has colors, and guard the interval.
  const dt = Date.now() - lastClearClick;
  if (dt < 360) await sleep(360 - dt);
  await clickColor(cdp, 11);
  lastClearClick = Date.now();
}

async function clickQuickDrawMore(cdp) {
  const out = await evalPage(cdp, `(() => {
    const root = document.getElementById('jX2sb');
    if (!root) return 'no pad';
    const btns = [...root.querySelectorAll('.jXae')];
    if (btns.length < 7) return 'no more button';
    btns[6].click();
    return 'ok';
  })()`);
  if (out !== 'ok') throw new Error(`quick draw more click failed: ${out}`);
  await sleep(300);
}

async function clearAllLines(cdp) {
  const before = await readRaw(cdp);
  if (!before.lines.length) return;
  await ensureMultiPad(cdp);
  await pressKey(cdp, 'Escape');
  await clickQuickDrawMore(cdp);
  try {
    await clickText(cdp, ['清空所有线', 'Delete All Lines']);
  } catch {
    await pressKey(cdp, 'Escape');
    throw new Error('Delete All Lines menu item not found');
  }
  await pressKey(cdp, 'Escape');
  await sleep(150);
  const after = await readRaw(cdp);
  if (after.lines.length) throw new Error(`lines not cleared: ${after.lines.length} left`);
}

// ---------- coordinate parsing ----------
const COLORS = ['blue', 'purple', 'magenta', 'green', 'grey', 'red', 'lime', 'yellow', 'orange', 'white'];
const COLOR_MAP = new Map([
  ['blue', 0], ['purple', 1], ['magenta', 2], ['green', 3], ['grey', 4], ['gray', 4],
  ['red', 5], ['lime', 6], ['yellow', 7], ['orange', 8], ['white', 9],
]);
const REGION_COLOR = new Map([...'ABCDEFGHI'].map((ch, i) => [ch.toLowerCase(), i]));

function resolveColorToken(tok) {
  const t = tok.trim().toLowerCase();
  if (COLOR_MAP.has(t)) return COLOR_MAP.get(t);
  if (REGION_COLOR.has(t)) return REGION_COLOR.get(t);
  if (['none', 'clear', 'off', '-'].includes(t)) return null;
  return undefined;
}

function parseCell(ref) {
  let m = /^r([1-9])c([1-9])$/i.exec(ref);
  if (m) return { r: +m[1] - 1, c: +m[2] - 1 };
  m = /^([a-i])([1-9])$/i.exec(ref);
  if (m) return { r: +m[2] - 1, c: m[1].toLowerCase().charCodeAt(0) - 97 };
  throw new Error(`bad cell: ${ref}`);
}
function cellRef(r, c) { return `r${r + 1}c${c + 1}`; }

function parseGridText(args) {
  let s = args.join(' ').trim();
  s = s.replace(/\r/g, '');
  if (!s) throw new Error('empty grid');
  let rows;
  if (s.includes('/')) rows = s.split('/').map((x) => x.replace(/\s+/g, ''));
  else if (s.includes('\n')) rows = s.split('\n').map((x) => x.replace(/\s+/g, '')).filter(Boolean);
  else {
    const t = s.replace(/\s+/g, '');
    if (t.length === 81) rows = t.match(/.{9}/g);
    else throw new Error(`grid must have 9x9 cells (got ${t.length})`);
  }
  if (rows.length !== 9 || rows.some((r) => r.length !== 9)) throw new Error('grid must be 9 rows x 9 columns');
  return rows.map((r) => r.split(''));
}

function isGridSpec(args, extra) {
  const s = args.join(' ').trim();
  if (s.includes('=')) return false;
  if (s.includes('/') || s.includes('\n')) return true;
  return s.replace(/\s+/g, '').length === 81;
}

function parseFill(args) {
  const target = new Map();
  if (isGridSpec(args)) {
    const rows = parseGridText(args);
    rows.forEach((row, r) => row.forEach((ch, c) => {
      if (!/[0-9.\-]/.test(ch)) throw new Error(`bad fill char: ${ch}`);
      const d = /[1-9]/.test(ch) ? +ch : 0;
      target.set(cellRef(r, c), d);
    }));
    return target;
  }
  for (const tok of args.join(' ').split(/[\s,]+/).filter(Boolean)) {
    const m = /^([^=]+)=([^=]*)$/.exec(tok);
    if (!m) throw new Error(`bad fill assignment: ${tok}`);
    const cell = parseCell(m[1]);
    const v = m[2];
    if (v === '' || v === '.' || v === '-' || v === '0') target.set(cellRef(cell.r, cell.c), 0);
    else if (/^[1-9]$/.test(v)) target.set(cellRef(cell.r, cell.c), +v);
    else throw new Error(`bad fill digit: ${tok}`);
  }
  return target;
}

function parseCand(args) {
  const target = new Map();
  for (const tok of args.join(' ').split(/[\s,]+/).filter(Boolean)) {
    const m = /^([^=]+)=([^=]*)$/.exec(tok);
    if (!m) throw new Error(`bad cand assignment: ${tok}`);
    const cell = parseCell(m[1]);
    let ds = m[2].trim();
    if (ds === '' || ds === '.' || ds === '-' || ds === '0') ds = '';
    if (ds && !/^[1-9]+$/.test(ds)) throw new Error(`bad candidate digits: ${tok}`);
    const set = [...new Set(ds.split('').map(Number))].sort((a, b) => a - b);
    target.set(cellRef(cell.r, cell.c), set);
  }
  return target;
}

function parseColorArgs(args) {
  const s = args.join(' ').trim();
  if (!s) throw new Error('empty color spec');
  const gridLike = isGridSpec(args);
  if (gridLike) {
    const rows = parseGridText(args);
    const target = new Map();
    rows.forEach((row, r) => row.forEach((ch, c) => {
      let idx = null;
      if (/[A-Ia-i]/.test(ch)) idx = ch.toUpperCase().charCodeAt(0) - 65;
      else if (/[1-9]/.test(ch)) idx = +ch - 1;
      else if (/[0.\-]/.test(ch)) idx = null;
      else throw new Error(`bad color map char: ${ch}`);
      target.set(cellRef(r, c), idx);
    }));
    return { target, map: true };
  }
  const target = new Map();
  for (const tok of args.join(' ').split(/\s+/).filter(Boolean)) {
    const m = /^([^=]+)=([^=]*)$/.exec(tok);
    if (!m) throw new Error(`bad color assignment: ${tok}`);
    const left = m[1].trim().toLowerCase();
    const right = m[2].trim().toLowerCase();
    let colorTok, cellList;
    if (resolveColorToken(left) !== undefined) { colorTok = left; cellList = right; }
    else if (resolveColorToken(right) !== undefined) { colorTok = right; cellList = left; }
    else throw new Error(`color name missing in: ${tok}`);
    const idx = resolveColorToken(colorTok);
    for (const cr of cellList.split(',').map((x) => x.trim()).filter(Boolean)) {
      const cell = parseCell(cr);
      target.set(cellRef(cell.r, cell.c), idx);
    }
  }
  return { target, map: false };
}

function edgeFromCells(aRef, bRef) {
  const a = parseCell(aRef), b = parseCell(bRef);
  const d = Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
  if (d !== 1) throw new Error(`not adjacent: ${aRef}|${bRef}`);
  if (a.r === b.r) {
    const r = a.r, x = Math.max(a.c, b.c);
    return { cells: [a, b], key: `${x}/${r}=>${x}/${r + 1}`, corner: [x, r, x, r + 1] };
  }
  const c = a.c, y = Math.max(a.r, b.r);
  return { cells: [a, b], key: `${c}/${y}=>${c + 1}/${y}`, corner: [c, y, c + 1, y] };
}

function mapEdges(rows) {
  const edges = [];
  const seen = new Set();
  const add = (r1, c1, r2, c2) => {
    const a = cellRef(r1, c1), b = cellRef(r2, c2);
    const e = edgeFromCells(a, b);
    if (!seen.has(e.key)) { seen.add(e.key); edges.push(e); }
  };
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (c + 1 < 9 && rows[r][c] !== rows[r][c + 1]) add(r, c, r, c + 1);
      if (r + 1 < 9 && rows[r][c] !== rows[r + 1][c]) add(r, c, r + 1, c);
    }
  }
  return edges;
}

function parseBorder(args) {
  const s = args.join(' ').trim();
  if (!s) throw new Error('empty border spec');
  if (/^(clear|清空)$/i.test(s)) return { clear: true, edges: [], map: false };
  if (isGridSpec(args)) {
    const rows = parseGridText(args);
    return { clear: false, edges: mapEdges(rows), map: true };
  }
  const edges = [];
  const seen = new Set();
  for (const tok of s.split(/[\s,]+/).filter(Boolean)) {
    if (!tok.includes('|')) throw new Error(`bad edge (want cell|cell): ${tok}`);
    const [a, b] = tok.split('|');
    const e = edgeFromCells(a, b);
    if (!seen.has(e.key)) { seen.add(e.key); edges.push(e); }
  }
  return { clear: false, edges, map: false };
}

// ---------- commands ----------
async function cmdInit(cdp, args) {
  const explicitUrl = args.find((a) => /^https?:\/\//.test(a));
  let url = await evalPage(cdp, 'location.href');
  if (explicitUrl && !url.startsWith(explicitUrl)) {
    url = explicitUrl;
  } else if (!explicitUrl && !/sudoku\.coach/.test(url)) {
    url = DEFAULT_URL;
  }
  if (!url.startsWith('http') || !/sudoku\.coach/.test(url) || !(await evalPage(cdp, `location.href === ${JSON.stringify(url)}`))) {
    const loaded = cdp.waitEvent('Page.loadEventFired', 60000).catch(() => null);
    await cdp.send('Page.navigate', { url });
    await loaded;
  }
  // Wait for the app shell.
  await waitFor(cdp, `(() => { const t = document.body.innerText || ''; return /开始游戏|继续|出数|Start|Continue|Double-Stuffed/.test(t) || !!window.jX3; })()`, 30000);
  await sleep(500);
  // Dismiss cookie / welcome tip, and start the game. Retry until the modal is gone.
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    const st = await evalPage(cdp, `(() => {
      const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
      const cookie = document.querySelector('#jX2ks');
      const cookieVis = !!cookie && cookie.getBoundingClientRect().width > 0 && getComputedStyle(cookie).display !== 'none';
      const startBtn = [...document.querySelectorAll('[role="button"],button')].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && /^(开始游戏|继续|Start|Continue)/.test(norm(e.innerText));
      });
      return { cookieVis, start: !!startBtn };
    })()`);
    if (st.cookieVis) {
      await evalPage(cdp, `(() => { const b = document.querySelector('#jX2ks input[type="button"]'); if (b) { b.click(); return true; } return false; })()`);
      await sleep(300);
      continue;
    }
    // Welcome tip (may show after cookie).
    await evalPage(cdp, `(() => {
      const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
      const el = [...document.querySelectorAll('div')].find((e) => e.childElementCount === 0 && ['好的！', 'Got it!'].includes(norm(e.innerText)));
      if (el) { el.click(); return true; }
      return false;
    })()`);
    if (st.start) {
      await evalPage(cdp, `(() => {
        const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
        const b = [...document.querySelectorAll('[role="button"],button')].find((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && /^(开始游戏|继续|Start|Continue)/.test(norm(e.innerText));
        });
        if (b) { b.click(); return true; }
        return false;
      })()`);
      await sleep(700);
      continue;
    }
    const game = await evalPage(cdp, `!!window.jX3?.jXs?.jX4?.jX4p && (document.body.innerText || '').includes('出数')`);
    if (game) { ready = true; break; }
    await sleep(250);
  }
  if (!ready) throw new Error('could not enter game board (modal still open?)');
  // Close any leftover popup (e.g. welcome / start modal) and go to top.
  await pressKey(cdp, 'Escape');
  await sleep(200);
  await ensureMultiPad(cdp);
  await sleep(300);
  // A late welcome overlay can swallow the first board click; remove it if it appeared after the loop.
  await evalPage(cdp, `(() => { const w = document.querySelector('.jX658'); if (w) { w.click(); return true; } return false; })()`);
  await sleep(150);
  const raw = await readRaw(cdp);
  if (!raw) throw new Error('board not ready after init');
  console.log(`ok init ${await evalPage(cdp, 'location.pathname')} multi=1`);
}

async function cmdRead(cdp, args) {
  const raw = await readRaw(cdp);
  if (!raw) throw new Error('board not ready; run init');
  if (args.includes('--json')) {
    console.log(JSON.stringify(raw, null, 2));
    return;
  }
  const count = raw.values.split('').filter((x) => x !== '0').length;
  if (count === 0) console.log('D: 0/81');
  else {
    console.log('D:');
    for (let r = 0; r < 9; r++) console.log(raw.values.slice(r * 9, r * 9 + 9).replace(/0/g, '.'));
  }
  const cparts = Object.entries(raw.cands).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([k, ds]) => `${k}=${ds.join('')}`);
  console.log(`C: ${cparts.length ? cparts.join(' ') : '-'}`);
  const groups = new Map();
  for (const [cell, names] of Object.entries(raw.colors)) {
    for (const n of names) {
      if (!groups.has(n)) groups.set(n, []);
      groups.get(n).push(cell);
    }
  }
  const totalColored = Object.keys(raw.colors).length;
  if (!totalColored) console.log('K: -');
  else if (totalColored > 18 && !args.includes('--full')) {
    const counts = [...groups.entries()].map(([n, cells]) => `${n}:${cells.length}`).join(' ');
    console.log(`K: ${totalColored} cells (${counts})`);
  } else {
    const kparts = [...groups.entries()].map(([n, cells]) => `${n}=${cells.join(',')}`);
    console.log(`K: ${kparts.join(' ')}`);
  }
  console.log(`B: ${raw.lines.length}`);
  if (args.includes('--estate')) {
    const est = await readRaw(cdp);
    console.log(JSON.stringify(est));
  }
}

async function cmdClear(cdp) {
  await ensureMultiPad(cdp);
  await pressKey(cdp, 'Escape');
  await openOptions(cdp);
  await clickText(cdp, ['清空所有单元格', 'Delete All Cells']);
  await sleep(500);
  await pressKey(cdp, 'Escape');
  await sleep(150);
  const raw = await readRaw(cdp);
  if (!raw) throw new Error('board not ready');
  if (raw.values.replace(/0/g, '') || Object.keys(raw.cands).length || Object.keys(raw.colors).length || raw.lines.length) {
    throw new Error('clear did not empty board');
  }
  console.log('ok clear');
}

async function cmdFill(cdp, args) {
  const target = parseFill(args);
  if (!target.size) throw new Error('nothing to fill');
  await ensureMultiPad(cdp);
  await pressKey(cdp, 'Escape');
  await sleep(100);
  const raw0 = await readRaw(cdp);
  const idx = (cell) => { const { r, c } = parseCell(cell); return r * 9 + c; };
  const changes = new Map();
  for (const [cell, digit] of target) {
    if (+raw0.values[idx(cell)] !== digit) changes.set(cell, digit);
  }
  if (!changes.size) { console.log(`ok fill ${target.size} (0 changed)`); return; }
  // digits 1..9: select cells whose current value differs and click the target digit once
  for (let d = 1; d <= 9; d++) {
    const cells = [...changes.entries()].filter(([, v]) => v === d).map(([cell]) => parseCell(cell)).map(({ r, c }) => [r, c]);
    if (!cells.length) continue;
    await selectCells(cdp, cells);
    await clickPadDigit(cdp, 'jX14q', d);
    await sleep(40);
  }
  // target 0: group by current value and click that same digit to toggle it off
  const zeroCells = [...changes.entries()].filter(([, v]) => v === 0).map(([cell]) => cell);
  if (zeroCells.length) {
    const byVal = new Map();
    for (const cell of zeroCells) {
      const cur = +raw0.values[idx(cell)];
      if (!byVal.has(cur)) byVal.set(cur, []);
      byVal.get(cur).push(parseCell(cell));
    }
    for (const [cur, cells] of byVal) {
      if (!cur) continue;
      await selectCells(cdp, cells.map(({ r, c }) => [r, c]));
      await clickPadDigit(cdp, 'jX14q', cur);
      await sleep(40);
    }
  }
  await sleep(120);
  const raw1 = await readRaw(cdp);
  const bad = [...target.entries()].filter(([cell, digit]) => +raw1.values[idx(cell)] !== digit);
  if (bad.length) throw new Error(`fill verify failed: ${bad.slice(0, 5).map(([c, d]) => `${c}=${raw1.values[idx(c)]}!=${d}`).join(' ')}`);
  console.log(`ok fill ${target.size} (${changes.size} changed)`);
}

async function cmdCand(cdp, args) {
  const target = parseCand(args);
  if (!target.size) throw new Error('nothing to cand');
  await ensureMultiPad(cdp);
  await pressKey(cdp, 'Escape');
  await sleep(100);
  const raw0 = await readRaw(cdp);
  const curOf = (cell) => raw0.cands[cell] || [];
  let changed = 0;
  for (const [cell, want] of target) {
    if (+raw0.values[parseCell(cell).r * 9 + parseCell(cell).c] !== 0) {
      throw new Error(`cand: cell ${cell} already has a digit; clear it first`);
    }
    const cur = curOf(cell);
    if (cur.length === want.length && cur.every((x, i) => x === want[i])) continue;
    changed++;
    const { r, c } = parseCell(cell);
    await selectCells(cdp, [[r, c]]);
    const toRemove = cur.filter((d) => !want.includes(d));
    const toAdd = want.filter((d) => !cur.includes(d));
    for (const d of toRemove) await clickPadDigit(cdp, 'jX11o', d);
    for (const d of toAdd) await clickPadDigit(cdp, 'jX11o', d);
    await sleep(30);
  }
  await sleep(120);
  const raw1 = await readRaw(cdp);
  for (const [cell, want] of target) {
    const got = raw1.cands[cell] || [];
    if (got.length !== want.length || !want.every((d) => got.includes(d))) {
      throw new Error(`cand verify failed at ${cell}: got ${got.join('') || '-'} want ${want.join('') || '-'}`);
    }
  }
  console.log(`ok cand ${target.size} (${changed} changed)`);
}

async function cmdColor(cdp, args) {
  const { target, map } = parseColorArgs(args);
  if (!target.size) throw new Error('nothing to color');
  await ensureMultiPad(cdp);
  await pressKey(cdp, 'Escape');
  await sleep(100);
  const raw0 = await readRaw(cdp);
  const groups = new Map();
  for (const [cell, idx] of target) {
    if (!groups.has(idx)) groups.set(idx, []);
    groups.get(idx).push(cell);
  }
  let changed = 0;
  for (const [idx, cells] of groups) {
    const wantName = idx === null ? null : COLORS[idx];
    const need = cells.filter((cell) => {
      const cur = raw0.colors[cell] || [];
      return idx === null ? cur.length > 0 : !(cur.length === 1 && cur[0] === wantName);
    });
    if (!need.length) continue;
    changed += need.length;
    await selectCells(cdp, need.map((cell) => { const { r, c } = parseCell(cell); return [r, c]; }));
    // Only press the clearing button when at least one selected cell actually has a color.
    if (need.some((cell) => (raw0.colors[cell] || []).length > 0)) await clearSelectedColors(cdp);
    if (idx !== null) await clickColor(cdp, idx);
    await sleep(45);
  }
  await sleep(120);
  const raw1 = await readRaw(cdp);
  for (const [cell, idx] of target) {
    const got = raw1.colors[cell] || [];
    if (idx === null) {
      if (got.length) throw new Error(`color verify failed at ${cell}: got ${got.join(',')} want none`);
    } else {
      const wantName = COLORS[idx];
      if (!(got.length === 1 && got[0] === wantName)) throw new Error(`color verify failed at ${cell}: got ${got.join(',') || '-'} want ${wantName}`);
    }
  }
  console.log(`ok color ${target.size} cells (${changed} changed)`);
}

async function cmdBorder(cdp, args) {
  const spec = parseBorder(args);
  await ensureMultiPad(cdp);
  await pressKey(cdp, 'Escape');
  await sleep(100);
  const raw0 = await readRaw(cdp);
  const curKeys = new Set(raw0.lines);
  if (spec.clear) {
    await clearAllLines(cdp);
    console.log('ok border clear');
    return;
  }
  if (!spec.edges.length) {
    console.log('ok border 0');
    return;
  }
  // Map form is exact: replace any different existing line set.
  // Honour the current quick-draw color (default blueHeavy; user may have changed the palette).
  const drawColor = await evalPage(cdp, `(window.jX3 && window.jX3.jXil) || 'blueHeavy'`);
  let need;
  if (spec.map) {
    const targetKeys = new Set(spec.edges.map((e) => e.key));
    const same = curKeys.size === targetKeys.size
      && [...targetKeys].every((k) => curKeys.has(k) && raw0.lineColors[k] === drawColor);
    if (same) { console.log(`ok border ${spec.edges.length} (0 changed)`); return; }
    if (spec.edges.length === 0) {
      await clearAllLines(cdp);
      console.log('ok border 0 (cleared)');
      return;
    }
    if (curKeys.size) await clearAllLines(cdp);
    need = spec.edges;
  } else {
    // Explicit form is idempotent add/update: skip existing same-colour edges; redraw differing-colour edges.
    need = spec.edges.filter((e) => raw0.lineColors[e.key] !== drawColor);
    if (!need.length) { console.log(`ok border ${spec.edges.length} (0 changed)`); return; }
  }
  const drawEdges = async (edges) => {
    const geo = await getGeo(cdp);
    if (!geo) throw new Error('board geometry unavailable');
    for (const e of edges) {
      const [x1, y1, x2, y2] = e.corner;
      await mouseDrag(cdp, geo.x0 + x1 * geo.cs, geo.y0 + y1 * geo.cs, geo.x0 + x2 * geo.cs, geo.y0 + y2 * geo.cs);
    }
  };
  const activateTool = async () => {
    const out = await evalPage(cdp, `(() => {
      const root = document.getElementById('jX2sb');
      if (!root) return 'no pad';
      const btns = [...root.querySelectorAll('.jXae')];
      if (btns.length < 2) return 'no tool';
      btns[1].click();
      return 'ok';
    })()`);
    if (out !== 'ok') throw new Error(`quick draw tool click failed: ${out}`);
    await sleep(250);
  };
  // Optional retry: draw, verify, redraw missing once.
  let missing = need;
  for (let attempt = 0; attempt < 2; attempt++) {
    await pressKey(cdp, 'Escape');
    await sleep(80);
    await activateTool();
    await drawEdges(missing);
    await pressKey(cdp, 'Escape');
    await sleep(200);
    const raw1 = await readRaw(cdp);
    const nowKeys = new Set(raw1.lines);
    missing = spec.edges.filter((e) => raw1.lineColors[e.key] !== drawColor);
    if (!missing.length && (!spec.map || nowKeys.size === spec.edges.length)) break;
  }
  if (missing.length) throw new Error(`border verify failed: ${missing.length} missing (first ${missing[0].key})`);
  const raw1 = await readRaw(cdp);
  if (spec.map && raw1.lines.length !== spec.edges.length) throw new Error(`border map has extras: got ${raw1.lines.length} want ${spec.edges.length}`);
  console.log(`ok border ${spec.edges.length} edges${spec.map ? '' : ' (+)'}`);
}

// ---------- main ----------
const COMMANDS = {
  init: cmdInit,
  read: cmdRead,
  clear: cmdClear,
  fill: cmdFill,
  cand: cmdCand,
  color: cmdColor,
  border: cmdBorder,
  I: cmdInit,
  R: cmdRead,
  X: cmdClear,
  F: cmdFill,
  C: cmdCand,
  K: cmdColor,
  B: cmdBorder,
};

function usage() {
  console.log(`Usage: sudoku.mjs <I|R|X|F|C|K|B|init|read|clear|fill|cand|color|border> [args...]
  I / init [url]             open puzzle, dismiss dialogs, switch to multi-pad layout
  R / read [--json]          print compact board state (digits, candidates, colors, border count)
  X / clear                  clear all cells, candidates, cell colors and quick-draw lines
  F / fill <cell=digit|grid> fill digits, e.g. r7c1=1  or 563.../891...
  C / cand <cell=digits>     set exact candidates, e.g. r1c1=129  (empty clears)
  K / color <color=cells|map> set exact cell colors, e.g. blue=r1c1,r2c1  or AAB.../...
  B / border <edges|map|clear> draw borders, e.g. r1c1|r2c1  or AAB.../... or clear
Cell refs: r1c1..r9c9 or a1..i9 (a=col1, 1=top row). Colors: blue purple magenta green grey red lime yellow orange white, or A-I.`);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h') { usage(); return; }
  const fn = COMMANDS[cmd];
  if (!fn) throw new Error(`unknown command: ${cmd}`);
  const cdp = await attach();
  try {
    await fn(cdp, args);
  } finally {
    try { cdp.ws.close(); } catch {}
  }
}

main().catch((e) => {
  console.error(`ERR: ${e.message}`);
  process.exit(1);
});
