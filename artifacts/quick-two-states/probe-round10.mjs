import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8801/';
const tag = process.argv[3] || 'local';
const out = '/tmp/sudoku-work2/r10-' + tag; fs.mkdirSync(out, { recursive: true });
const p = await openPage({ url: base, w: 1280, h: 900, port: 9801 + Math.floor(Math.random() * 50), profile: '/tmp/sudoku-work2/chrome-prof-r10-' + Date.now() });
const ev = p.ev;
const goto = async () => {
  await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){};return true})()`);
  await p.c.send('Page.navigate', { url: base + '?r10=' + Date.now() });
  for (let i = 0; i < 160; i++) { if (await ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`)) break; await sleep(150); }
  await sleep(800);
};
const btn = async (sel) => { const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}})()`); if (!r) throw new Error('missing ' + sel); await p.mouse(r.x, r.y); await sleep(300); return r; };
const hover = async (sel) => { const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}})()`); if (!r) throw new Error('missing ' + sel); await p.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await sleep(350); return r; };
const cell = async (c) => { const r = await ev(`(()=>{const e=document.querySelector('[data-cell="${c}"]'); const b=e.getBoundingClientRect(); return {x:b.left+12,y:b.top+12}})()`); await p.mouse(r.x, r.y); await sleep(320); };
const key = async (k) => {
  const map = k === 'Escape' ? { key: 'Escape', code: 'Escape', vk: 27 } : { key: k, code: 'Digit' + k, text: k, vk: 48 + Number(k) };
  await p.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: map.key, code: map.code, text: map.text, windowsVirtualKeyCode: map.vk, nativeVirtualKeyCode: map.vk });
  await p.c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: map.key, code: map.code, windowsVirtualKeyCode: map.vk, nativeVirtualKeyCode: map.vk });
  await sleep(320);
};
const shot = async (n) => { const r = await p.c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '/' + n + '.png', Buffer.from(r.data, 'base64')); };
const quickStyles = () => ev(`(() => {
  const map = { '撤销': 'undo', '双值': 'bilocal', '自动1': 'auto1', '多选': 'multi', '重做': 'reset' };
  return [...document.querySelectorAll('[data-sb-toolbar-info] > button')].map((e) => {
    const c = getComputedStyle(e); const t = (e.textContent || '').replace(/[ZBN]/g, '').trim();
    return { name: map[t] || t, pressed: e.getAttribute('aria-pressed'), hover: e.matches(':hover'), disabled: !!e.disabled, bg: c.backgroundColor, color: c.color, border: c.borderColor, fw: c.fontWeight };
  });
})()`);
const selState = () => ev(`(() => {
  const q = (s) => [...document.querySelectorAll(s)];
  return {
    selection: q('[data-sb-selection-cell]').map((e) => e.getAttribute('data-sb-selection-cell')),
    hlC: q('[data-sb-highlight="candidate"]').map((e) => e.getAttribute('data-sb-highlight-cell')),
    multi: (() => { const e = document.querySelector('[data-sb-multi-toggle]'); return e ? e.getAttribute('aria-pressed') : null })(),
    r1c1cands: q('[data-sb-candidate]').map((e) => e.getAttribute('data-sb-candidate')).filter((x) => /^r[12]c[13]:/.test(x)),
    r1c1Fill: (() => { const e = document.querySelector('[data-sb-selection-cell="r1c1"]'); if (e) return 'selected'; const h = document.querySelector('[data-sb-highlight-cell="r1c1"]'); return h ? 'highlighted' : 'plain'; })(),
  };
})()`);
const res = {};
// ---------- Part A: quick row states ----------
await goto();
await btn('[data-sb-tool="candidate"]'); await sleep(150);
await btn('[data-sb-option="candidate:fillAll"]'); await sleep(900);
await btn('[data-sb-bilocal-toggle]'); await sleep(300);
await btn('[data-sb-multi-toggle]'); await sleep(300);
await cell('r1c1'); await cell('r1c5'); await sleep(200);
await p.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 20, button: 'none' }); await sleep(350);
res.quickRest = await quickStyles(); await shot('A1-quick-rest');
await hover('[data-sb-multi-toggle]'); res.quickHoverMulti = await quickStyles(); await shot('A2-quick-hover-multi');
await hover('[data-sb-bilocal-toggle]'); res.quickHoverBi = await quickStyles();
await hover('[data-sb-undo]'); res.quickHoverUndo = await quickStyles();
await hover('[data-sb-reset]'); res.quickHoverReset = await quickStyles();
// all-off state
await p.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 20, button: 'none' }); await sleep(200);
await btn('[data-sb-bilocal-toggle]'); await btn('[data-sb-multi-toggle]'); await key('Escape');
await p.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 20, button: 'none' }); await sleep(350);
res.quickAllOff = await quickStyles(); await shot('A3-quick-all-off');
// narrow (Pad/phone) quick row: 390x844
await p.c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false }); await sleep(700);
await btn('[data-sb-bilocal-toggle]'); await sleep(250);
await p.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 195, y: 10, button: 'none' }); await sleep(350);
res.quickNarrow = await quickStyles(); await shot('A4-quick-narrow');
await p.c.send('Emulation.clearDeviceMetricsOverride'); await sleep(500);

// ---------- Part B: candidate delete with highlight ----------
await goto();
await btn('[data-sb-tool="candidate"]'); await sleep(150);
await btn('[data-sb-option="candidate:fillAll"]'); await sleep(900);
await cell('r3c8'); await sleep(250); // highlight 7 + select r3c8
await cell('r1c1'); await sleep(250); // select r1c1 ({6,7,9})
res.delBefore7 = await selState(); await shot('B1-del-before7');
await key('7'); res.delAfter7 = await selState(); await shot('B2-del-after7');
// multi: select two more 7-cells r1c3 {2,3,6,7,9} & r2c1 {4,6,7} with multi ON; highlight still 7
await btn('[data-sb-multi-toggle]'); await sleep(250);
await cell('r1c3'); await cell('r2c1'); await sleep(250);
res.multiBefore7 = await selState(); await shot('B3-multi-before7');
await key('7'); res.multiAfter7 = await selState(); await shot('B4-multi-after7');
// non-highlighted delete keeps selection; deleting the highlighted digit clears it; 清空 / 只删 also clear
await key('Escape'); await sleep(150);
const multiAfterEsc = (await selState()).multi;
if (multiAfterEsc === 'true') { await btn('[data-sb-multi-toggle]'); await sleep(250); }
await cell('r1c3'); // r1c3 {2,3,6,9} no 7; selecting it while highlight 7
await sleep(200);
res.plainBeforeDelete = await selState();
await key('6'); res.plainAfterDelete6 = await selState(); await shot('B5-plain-delete6');
await key('7'); res.plainAfterDelete7 = await selState(); await shot('B6-plain-delete7');
const multiAfterEsc2 = res.plainAfterDelete7.multi;
if (multiAfterEsc2 === 'true') { await btn('[data-sb-multi-toggle]'); await sleep(200); }
// clear 清空 on a 7-cell: loses 7 -> selection cleared
await cell('r7c3'); await sleep(200);
res.clearBefore = await selState();
await btn('[data-sb-option="candidate:clear"]'); await sleep(350);
res.clearAfter = await selState(); await shot('B7-clear-after');
// 只删 ON then press 7 on a 7-cell: removed + deselected
await btn('[data-sb-option="candidate:deleteOnly"]'); await sleep(250);
await cell('r7c5'); await sleep(200);
res.delOnlyBefore = await selState();
await key('7'); res.delOnlyAfter = await selState(); await shot('B8-delonly-after');
await btn('[data-sb-option="candidate:deleteOnly"]'); await sleep(200);
fs.writeFileSync(out + '/results.json', JSON.stringify(res, null, 2));
const fmt = (arr) => arr.map((b) => `${b.name}:${b.pressed === 'true' ? 'ON' : (b.pressed === 'false' ? 'off' : '--')}${b.hover ? '@hover' : ''} bg=${b.bg} fg=${b.color}`).join(' | ');
console.log('== quickRest:', fmt(res.quickRest));
console.log('== hoverMulti:', fmt(res.quickHoverMulti));
console.log('== hoverBi:', fmt(res.quickHoverBi));
console.log('== hoverUndo:', fmt(res.quickHoverUndo));
console.log('== hoverReset:', fmt(res.quickHoverReset));
console.log('== allOff:', fmt(res.quickAllOff));
console.log('== narrow:', fmt(res.quickNarrow));
for (const k of ['delBefore7', 'delAfter7', 'multiBefore7', 'multiAfter7', 'plainBeforeDelete', 'plainAfterDelete6', 'plainAfterDelete7', 'clearBefore', 'clearAfter', 'delOnlyBefore', 'delOnlyAfter']) console.log('==', k, JSON.stringify(res[k]));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
