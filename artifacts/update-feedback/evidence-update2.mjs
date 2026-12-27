// 续七 evidence (matched Before/After): slow-server delays the ?v= reload document by 7s and
// app.js?v= by 3s (like GitHub Pages cold app.js 5–7s), so both builds walk the same timeline:
//  +300ms / +6300ms  old page (After: loading + slow hint; Before: unchanged idle toast)
//  +7600ms / +9200ms new document while app.js loads (After: inline splash; Before: blank page)
//  +~10.4s           after app mount (After: 「已更新到最新版本」 confirmation; Before: nothing)
//  +~13.8s           confirmation auto-hidden
import fs from 'node:fs';
import path from 'node:path';
import { openPage, sleep } from './hl-lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const tag = opt('--tag', 'after');
const base = opt('--url', 'http://127.0.0.1:8812/');
const port = Number(opt('--port', 9751));
const outDir = path.join('/tmp/sudoku-work2/evidence-update', tag);
fs.mkdirSync(outDir, { recursive: true });
const p = await openPage({ url: base, w: 1280, h: 900, port, profile: '/tmp/sudoku-work2/chrome-prof-evu2-' + tag });
const ev = p.ev; const send = (m, q) => p.c.send(m, q);
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(outDir, name), Buffer.from(r.data, 'base64')); return name; };
let mode = 'same'; let local = '';
const onMsg = (e) => {
  try {
    const m = JSON.parse(e.data);
    if (m.method !== 'Fetch.requestPaused') return;
    const q = m.params || {}; const url = q.request?.url || '';
    if (!/version\.json/.test(url)) { send('Fetch.continueRequest', { requestId: q.requestId }).catch(() => {}); return; }
    const body = JSON.stringify({ app: 'sudoku-board-web', version: mode === 'same' ? local : local + '-next', builtAt: new Date().toISOString() });
    send('Fetch.fulfillRequest', { requestId: q.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(body).toString('base64') }).catch(() => {});
  } catch {}
};
p.c.ws.addEventListener('message', onMsg);
await send('Fetch.enable', { patterns: [{ urlPattern: '*version.json*', requestStage: 'Request' }] });
const state = () => ev(`(() => { try {
  const q = (s) => document.querySelector(s);
  const toast = q('[data-web-update-toast]'); const b = toast ? toast.querySelector('[data-web-update-refresh]') : null;
  const done = q('[data-web-update-done]'); const splash = q('#boot-splash'); const sp = splash && !splash.hidden ? splash : null;
  const pbar = toast ? toast.querySelector('[data-web-update-progress]') : null; const spin = toast ? toast.querySelector('[data-web-update-spinner],[data-web-update-btn-spinner]') : null;
  return {
    url: location.pathname + location.search, toast: !!toast, phase: toast ? toast.getAttribute('data-web-update-phase') : null,
    heading: toast && q('[data-web-update-heading]') ? q('[data-web-update-heading]').textContent : '',
    sub: toast && q('[data-web-update-sub]') ? q('[data-web-update-sub]').textContent : '',
    pill: toast && q('[data-web-update-pill]') ? q('[data-web-update-pill]').textContent : '',
    btn: b ? b.textContent.trim() : null, btnDisabled: b ? b.disabled : null, toastBusy: toast ? toast.getAttribute('aria-busy') : null,
    ghost: toast ? !!toast.querySelector('[data-web-update-dismiss]') : null, progress: !!pbar, spinner: !!spin,
    done: !!done, doneText: done ? done.textContent : '',
    splash: !!sp, splashTitle: sp && sp.querySelector('.boot-title') ? sp.querySelector('.boot-title').textContent : '',
    splashSub: sp && sp.querySelector('.boot-sub') ? sp.querySelector('.boot-sub').textContent : '',
    splashLogo: !!(sp && sp.querySelector('.boot-logo')), splashBar: !!(sp && sp.querySelector('.boot-bar')),
    board: !!q('figure svg[data-sb-svg] [data-cell="r1c1"]'), ready: document.readyState, title: document.title,
    flag: (() => { try { return sessionStorage.getItem('sudoku-board-web:update-reloading:v1') } catch (e) { return 'ERR' } })(),
    vw: innerWidth, scrollW: document.documentElement.scrollWidth,
  };
} catch (e) { return { blank: true, err: String((e && e.message) || e), url: (() => { try { return location.pathname + location.search } catch (_) { return '' } })(), ready: (() => { try { return document.readyState } catch (_) { return '' } })() }; } })()`);
const shotState = async (name) => { const s = await state(); return { ...s, file: await shot(name) }; };
const run = async (kind) => {
  const res = { steps: {} };
  await send('Emulation.setDeviceMetricsOverride', { width: kind === 'phone' ? 390 : 1280, height: kind === 'phone' ? 844 : 900, deviceScaleFactor: kind === 'phone' ? 2 : 1, mobile: kind === 'phone' });
  await send('Emulation.setTouchEmulationEnabled', { enabled: kind === 'phone', maxTouchPoints: 5 });
  await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){};return true})()`);
  mode = 'same';
  await send('Page.navigate', { url: base + '?probe=' + Date.now() });
  for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`)) break; await sleep(140); }
  await sleep(800);
  local = await ev(`(document.querySelector('meta[name="sb-version"]') || {}).content || ''`); res.local = local;
  mode = 'newer';
  await ev(`(window.dispatchEvent(new Event('online')), true)`);
  for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('[data-web-update-toast]')`)) break; await sleep(120); }
  for (let i = 0; i < 50; i++) { if (await ev(`(() => { const i = document.querySelector('.sb-update-icon img'); return !!(i && i.complete && i.naturalWidth > 0) })()`)) break; await sleep(100); }
  await sleep(600);
  res.steps.beforeClick = await shotState(`upd-${tag}-${kind}-0-toast-before.png`);
  const r = await ev(`(() => { const b = document.querySelector('[data-web-update-refresh]'); const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 } })()`);
  const t0 = Date.now();
  if (kind === 'phone') {
    const pt = (x, y) => ({ x, y, radiusX: 14, radiusY: 14, force: 1, id: 1 });
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(r.x, r.y)] }); await sleep(70);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await sleep(25);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
  }
  mode = 'same' // after the reload the page is "new" (mock latest == local again) → no notice loop
  const at = async (ms) => { const w = ms - (Date.now() - t0); if (w > 0) await sleep(w); };
  await at(180); res.steps.t180 = await shotState(`upd-${tag}-${kind}-1-oldpage-180ms.png`);
  await at(700); res.steps.t700 = await shotState(`upd-${tag}-${kind}-2-gap-700ms.png`);
  await at(1500); res.steps.t1500 = await shotState(`upd-${tag}-${kind}-3-newdoc-1500ms.png`);
  await at(2600); res.steps.t2600 = await shotState(`upd-${tag}-${kind}-4-newdoc-2600ms.png`);
  let mountedAt = null;
  for (let i = 0; i < 250; i++) { if (await ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`)) { mountedAt = Date.now() - t0; break; } await sleep(120); }
  await sleep(650);
  res.steps.afterReload = await shotState(`upd-${tag}-${kind}-5-after-reload.png`); res.steps.afterReload.mountedAtMs = mountedAt;
  await at(Math.max(Date.now() - t0 + 300, mountedAt + 3400));
  res.steps.afterDone = await shotState(`upd-${tag}-${kind}-6-after-done.png`); res.steps.afterDone.atMs = Date.now() - t0;
  res.totalMs = Date.now() - t0;
  return res;
};
const result = { tag, base, desktop: await run('desktop'), phone: await run('phone') };
await send('Emulation.setTouchEmulationEnabled', { enabled: false });
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(result, null, 2));
const f = (s) => s ? { blank: s.blank || false, toast: s.toast, phase: s.phase, heading: s.heading, sub: s.sub && s.sub.slice(0, 24), pill: s.pill, btn: s.btn, dis: s.btnDisabled, busy: s.toastBusy, prog: s.progress, spin: s.spinner, ghost: s.ghost, splash: s.splash, splashTitle: s.splashTitle, done: s.done, doneText: s.doneText && s.doneText.slice(0, 30), board: s.board, ready: s.ready, flag: s.flag } : null;
const brief = (x) => ({ local: x.local, t180: f(x.steps.t180), t700: f(x.steps.t700), t1500: f(x.steps.t1500), t2600: f(x.steps.t2600), afterReload: f(x.steps.afterReload), mountedAtMs: x.steps.afterReload && x.steps.afterReload.mountedAtMs, afterDone: f(x.steps.afterDone), atMs: x.steps.afterDone && x.steps.afterDone.atMs, totalMs: x.totalMs });
console.log('DONE', tag, JSON.stringify({ desktop: brief(result.desktop), phone: brief(result.phone) }, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
