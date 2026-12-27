// Probe: what happens (and what the user sees) after clicking 「立即刷新」.
// Mocks version.json via CDP Fetch so the toast appears against a real (live/local) build,
// records every load milestone + screenshots between click and the reloaded board, for
// desktop mouse and phone real touch.
import fs from 'node:fs';
import path from 'node:path';
import { openPage, sleep } from './hl-lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const tag = opt('--tag', 'live');
const base = opt('--url', 'https://penglingwei.github.io/sudoku-board-dsh/');
const out = path.join('/tmp/sudoku-work2/evidence-update', tag);
fs.mkdirSync(out, { recursive: true });
const port = Number(opt('--port', 9711));
const p = await openPage({ url: base, w: 1280, h: 900, port, profile: '/tmp/sudoku-work2/chrome-prof-upd-' + tag });
const ev = p.ev;
const send = (m, params) => p.c.send(m, params);
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name), Buffer.from(r.data, 'base64')); return name; };
let mode = 'same'; let local = '';
const events = [];
const T0 = { t: 0 };
const onMsg = (e) => {
  try {
    const m = JSON.parse(e.data);
    if (!m.method) return;
    const now = Date.now() - T0.t;
    if (m.method === 'Fetch.requestPaused') {
      const url = m.params?.request?.url || '';
      if (!/version\.json/.test(url)) { send('Fetch.continueRequest', { requestId: m.params.requestId }).catch(() => {}); return; }
      const body = JSON.stringify({ app: 'sudoku-board-web', version: mode === 'same' ? local : local + '-probe', builtAt: new Date().toISOString() });
      send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(body).toString('base64') }).catch(() => {});
      events.push({ t: now, k: 'version.json' });
      return;
    }
    if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) events.push({ t: now, k: 'nav', url: m.params.frame.url });
    if (m.method === 'Page.frameStartedLoading') events.push({ t: now, k: 'startLoading' });
    if (m.method === 'Page.domContentEventFired') events.push({ t: now, k: 'domContent' });
    if (m.method === 'Page.loadEventFired') events.push({ t: now, k: 'load' });
    if (m.method === 'Network.requestWillBeSent' && /version\.json|\?v=|index\.html|app\.js|styles\.css|vendor|\.js(\?|$)/.test(m.params?.request?.url || '')) events.push({ t: now, k: 'req', url: m.params.request.url.replace(base, '') });
    if (m.method === 'Network.loadingFinished') events.push({ t: now, k: 'finish', id: m.params.requestId });
    if (m.method === 'Network.responseReceived' && /version\.json|\?v=|index\.html|app\.js|styles\.css/.test(m.params?.response?.url || '')) events.push({ t: now, k: 'resp', url: m.params.response.url.replace(base, ''), status: m.params.response.status });
  } catch {}
};
p.c.ws.addEventListener('message', onMsg);
await send('Fetch.enable', { patterns: [{ urlPattern: '*version.json*', requestStage: 'Request' }] });
await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){};return true})()`);
await send('Page.navigate', { url: base + '?probe=' + Date.now() });
for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`)) break; await sleep(150); }
await sleep(900);
local = await ev(`(document.querySelector('meta[name="sb-version"]') || {}).content || ''`);
const toastInfo = () => ev(`(() => { const t = document.querySelector('[data-web-update-toast]'); if (!t) return null; const b = t.querySelector('[data-web-update-refresh]'); const d = t.querySelector('[data-web-update-dismiss]'); const r = t.getBoundingClientRect(); return { text: t.textContent, btn: b ? b.textContent : null, btnDisabled: b ? b.disabled : null, btnAriaBusy: b ? b.getAttribute('aria-busy') : null, btnRect: b ? (()=>{const x=b.getBoundingClientRect();return {x:x.left,y:x.top,w:x.width,h:x.height}})() : null, dismiss: d && d.textContent, toastRect: { x: r.left, y: r.top, w: r.width, h: r.height }, active: document.activeElement && document.activeElement.getAttribute ? (document.activeElement.getAttribute('data-web-update-refresh') !== null ? 'refresh-btn' : document.activeElement.tagName) : null, readyState: document.readyState, search: location.search, vw: innerWidth, vh: innerHeight } })()`);
const sample = async () => ev(`(() => { const t = document.querySelector('[data-web-update-toast]'); const b = t ? t.querySelector('[data-web-update-refresh]') : null; const loading = document.querySelector('[data-web-update-loading],.sb-update-loading,[data-web-update-progress]'); return { toast: !!t, btn: b ? b.textContent : null, btnDisabled: b ? b.disabled : null, ariaBusy: b ? b.getAttribute('aria-busy') : null, loading: loading ? loading.textContent : null, overlay: !!document.querySelector('[data-web-update-overlay]'), board: !!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]'), ready: document.readyState, search: location.search, title: document.title } })()`);

const result = { tag, base, local, desktop: {}, phone: {} };

// ============ Desktop mouse ============
mode = 'newer';
await ev(`(window.dispatchEvent(new Event('online')), true)`);
for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('[data-web-update-toast]')`)) break; await sleep(120); }
await sleep(600);
result.desktop.toastBefore = await toastInfo();
await shot('upd-desktop-0-toast-before.png');
const r = result.desktop.toastBefore.btnRect;
const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
events.length = 0; T0.t = Date.now();
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy, button: 'none' }); await sleep(25);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', buttons: 0, clickCount: 1 });
const tClick = Date.now();
mode = 'same';
result.desktop.timeline = [];
const marks = [120, 350, 700, 1200, 2000, 3200, 5000];
let captured = 0;
for (const ms of marks) {
  const wait = ms - (Date.now() - tClick);
  if (wait > 0) await sleep(wait);
  const s = await sample();
  result.desktop.timeline.push({ at: ms, ...s });
  await shot(`upd-desktop-1-at-${ms}ms.png`);
  captured += 1;
  if (s.board && s.search.includes('v=') && s.toast === false) { if (ms >= 2000) break; }
}
// wait until reloaded board mounted + settle
let reloadedAt = null;
for (let i = 0; i < 120; i++) { const s = await sample(); if (s.board && s.search.includes('v=') && s.toast === false) { reloadedAt = Date.now() - tClick; break; } await sleep(120); }
const tAfter = Date.now() - tClick;
await sleep(700);
result.desktop.after = { ...(await sample()), reloadedAtMs: reloadedAt, tAfterMs: tAfter };
result.desktop.events = events.slice();
await shot('upd-desktop-2-after-reload.png');

// ============ Phone real touch 390x844 ============
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){};return true})()`);
mode = 'same';
await send('Page.navigate', { url: base + '?probe=' + Date.now() });
for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`)) break; await sleep(150); }
await sleep(900);
mode = 'newer';
await ev(`(window.dispatchEvent(new Event('online')), true)`);
for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('[data-web-update-toast]')`)) break; await sleep(120); }
await sleep(700);
result.phone.toastBefore = await toastInfo();
await shot('upd-phone-0-toast-before.png');
const pr = result.phone.toastBefore.btnRect;
const px = pr.x + pr.w / 2, py = pr.y + pr.h / 2;
events.length = 0; T0.t = Date.now();
const touchPt = (x, y) => ({ x, y, radiusX: 14, radiusY: 14, force: 1, id: 1 });
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPt(px, py)] }); await sleep(70);
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const ptClick = Date.now();
mode = 'same';
result.phone.timeline = [];
for (const ms of [150, 400, 800, 1400, 2200, 3500, 5000]) {
  const wait = ms - (Date.now() - ptClick);
  if (wait > 0) await sleep(wait);
  const s = await sample();
  result.phone.timeline.push({ at: ms, ...s });
  await shot(`upd-phone-1-at-${ms}ms.png`);
  if (s.board && s.search.includes('v=') && s.toast === false && ms > 1000) break;
}
let pReloadedAt = null;
for (let i = 0; i < 120; i++) { const s = await sample(); if (s.board && s.search.includes('v=') && s.toast === false) { pReloadedAt = Date.now() - ptClick; break; } await sleep(120); }
await sleep(700);
result.phone.after = { ...(await sample()), reloadedAtMs: pReloadedAt, tAfterMs: Date.now() - ptClick };
result.phone.events = events.slice();
await shot('upd-phone-2-after-reload.png');
await send('Emulation.setTouchEmulationEnabled', { enabled: false });

fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(result, null, 2));
console.log('DONE', tag, JSON.stringify({
  local,
  desktop: { toastBefore: result.desktop.toastBefore && { text: result.desktop.toastBefore.text, btn: result.desktop.toastBefore.btn }, timeline: result.desktop.timeline.map(x => ({ at: x.at, toast: x.toast, btn: x.btn, loading: x.loading, overlay: x.overlay, board: x.board, ready: x.ready, search: x.search })), reloadedAtMs: result.desktop.after.reloadedAtMs, tAfterMs: result.desktop.after.tAfterMs, events: result.desktop.events },
  phone: { toastBefore: result.phone.toastBefore && { text: result.phone.toastBefore.text, btn: result.phone.toastBefore.btn }, timeline: result.phone.timeline.map(x => ({ at: x.at, toast: x.toast, btn: x.btn, loading: x.loading, overlay: x.overlay, board: x.board, ready: x.ready, search: x.search })), reloadedAtMs: result.phone.after.reloadedAtMs, tAfterMs: result.phone.after.tAfterMs, events: result.phone.events },
}, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
