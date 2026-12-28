// 续十七 probe: info-row shortcut badges/hint + delete-highlight-candidate selection + key map (before = R16 live / after = R17 local)
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8802/';
const outDir = process.argv[3] || '/tmp/sudoku-work2/r17-evidence/after';
const tag = process.argv[4] || 'after';
fs.mkdirSync(outDir, { recursive: true });
const p = await openPage({ url: base, port: 9966, profile: '/tmp/sudoku-work2/chrome-r17-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
const nav = async () => { await c.send('Page.navigate', { url: base + (base.includes('?') ? '&' : '?') + 't=' + Date.now() }); for (let i = 0; i < 120; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120) } await sleep(700) };
const fresh = async () => { await ev(`(() => { try { localStorage.clear() } catch (e) {} return true })()`); await nav() };
const center = async (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, left: b.left, top: b.top } })()`);
const mouse = async (sel, at) => { const r = await center(sel); if (!r) throw new Error('missing ' + sel); const x = at === 'corner' ? r.left + r.w * 0.22 : r.x; const y = at === 'corner' ? r.top + r.h * 0.22 : r.y; await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(190); return r };
const click = async (sel) => mouse(sel);
const cell = async (name) => { const has = await ev(`!!document.querySelector('figure [data-sb-value="${name}"]')`); return mouse(`[data-cell="${name}"]`, has ? 'center' : 'corner') };
const key = async (k) => { const code = /^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase(); const vk = /^[0-9]$/.test(k) ? 48 + Number(k) : k.toUpperCase().charCodeAt(0); await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await sleep(260); };
const hoverBoard = async () => { const r = await center('[data-cell="r1c1"]'); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y + 20, button: 'none' }); await sleep(260) };
const shot = async (name, clip) => { const r = await c.send('Page.captureScreenshot', clip ? { format: 'png', clip } : { format: 'png' }); fs.writeFileSync(outDir + '/' + name + '.png', Buffer.from(r.data, 'base64')); };
const readInfo = () => ev(`(() => {
  const q = (s) => document.querySelector('figure ' + s);
  const attr = (e, n) => (e ? e.getAttribute(n) : null);
  const one = (s, name) => { const e = q(s); const k = e ? e.querySelector('[data-sb-quick-key]') : null; const b = e ? e.getBoundingClientRect() : null; return { name, text: e ? e.textContent : null, aria: attr(e, 'aria-keyshortcuts'), key: k ? k.getAttribute('data-sb-quick-key') : null, x: b ? Math.round(b.left) : null, w: b ? Math.round(b.width) : null } };
  const tb = q('[data-sb-toolbar]');
  return { buttons: [one('[data-sb-undo]', '撤销'), one('[data-sb-bilocal-toggle]', '双值'), one('[data-sb-autosingle-toggle]', '自动1'), one('[data-sb-multi-toggle]', '多选'), one('[data-sb-reset]', '重做')], hint: (q('[data-sb-toolbar-note]') || {}).textContent || '', toolbar: !!tb };
})()`);
const readDelete = () => ev(`(() => {
  const f = document.querySelector('figure'); const svg = f.querySelector('svg[data-sb-svg]');
  const sel = [...svg.querySelectorAll('[data-sb-selection-cell]')].map((e) => e.getAttribute('data-sb-selection-cell'));
  const hl = [...svg.querySelectorAll('[data-sb-highlight-cell]')].map((e) => e.getAttribute('data-sb-highlight-cell') + ':' + (e.getAttribute('data-sb-highlight-digit') || 'xy'));
  const cands = [...svg.querySelectorAll('text[data-sb-candidate]')].map((e) => e.getAttribute('data-sb-candidate')).filter((x) => x.startsWith('r1c1:'));
  const hasCand = (id) => [...svg.querySelectorAll('text[data-sb-candidate]')].some((e) => e.getAttribute('data-sb-candidate') === id);
  return { selection: sel, outlines: svg.querySelectorAll('[data-sb-selection-outline]').length, selFills: svg.querySelectorAll('[data-sb-selection]').length, hl, hlR1c1_7: hl.includes('r1c1:7'), hlOther7: hl.filter((x) => x.endsWith(':7') && !x.startsWith('r1c1:')).length, candsR1c1: cands, r1c1_7: hasCand('r1c1:7'), toolbar: !!f.querySelector('[data-sb-toolbar]'), selectedText: (f.querySelector('[data-sb-selected]') || {}).textContent || '', note: (f.querySelector('[data-sb-toolbar-note]') || {}).textContent || '', feedback: (f.querySelector('[data-sb-tag-feedback]') || {}).textContent || '' };
})()`);

// ---- A. info row + hint ----
await fresh();
await hoverBoard();
const tb = await center('[data-sb-toolbar]');
await click('[data-sb-tool="candidate"]'); await sleep(260);
const info = await readInfo();
const ir = await center('[data-sb-toolbar-info]');
await shot('info-row', { x: Math.max(0, ir.left - 10), y: Math.max(0, ir.top - 8), width: Math.min(1280, ir.w + 20), height: ir.h + 16, scale: 2 });
await shot('full-info', { x: 0, y: Math.max(0, tb.top - 12), width: 1280, height: Math.min(900 - Math.max(0, tb.top - 12), 320), scale: 1 });

// ---- B. delete highlighted candidate: select r1c1, delete 6 then 7 (highlight 7 via clicking filled r3c8) ----
await fresh();
await hoverBoard();
await click('[data-sb-tool="candidate"]'); await sleep(160);
await click('[data-sb-option="candidate:fillAll"]'); await sleep(850);
await cell('r3c8'); await sleep(300); // filled 7 -> highlight 7
await cell('r1c1'); await sleep(280);
const preDel = await readDelete();
await shot('delete-before0', { x: 40, y: 90, width: 520, height: 360, scale: 2 });
await key('6'); await key('7'); await sleep(320);
const del = await readDelete();
await shot('delete-state', { x: 40, y: 90, width: 520, height: 360, scale: 2 });
const tb2 = await center('[data-sb-toolbar]');
await shot('delete-toolbar', { x: 0, y: Math.max(0, tb2.top - 8), width: 1280, height: Math.min(900 - Math.max(0, tb2.top - 8), 260), scale: 1 });
await shot('delete-full', { x: 0, y: 0, width: 1280, height: 900, scale: 1 });

// ---- C. key mapping sequence (recorded independently for old/new builds) ----
const state = () => ev(`(() => {
  const f = document.querySelector('figure'); const svg = f && f.querySelector('svg[data-sb-svg]');
  if (!svg) return null;
  const pressed = [...f.querySelectorAll('[data-sb-option][aria-pressed="true"], [data-sb-tool][aria-pressed="true"]')].map((e) => e.getAttribute('data-sb-option') || ('tool:' + e.getAttribute('data-sb-tool')));
  const q = (s) => f.querySelector(s);
  return { pressed, bilocal: q('[data-sb-bilocal-toggle]') ? q('[data-sb-bilocal-toggle]').getAttribute('aria-pressed') : null, bilocalBoxes: svg.querySelectorAll('[data-sb-bilocal-box]').length, auto1: q('[data-sb-autosingle-toggle]') ? q('[data-sb-autosingle-toggle]').getAttribute('aria-pressed') : null, multi: q('[data-sb-multi-toggle]') ? q('[data-sb-multi-toggle]').getAttribute('aria-pressed') : null, xyCells: svg.querySelectorAll('[data-sb-highlight="xy"]').length, values: svg.querySelectorAll('text[data-sb-value]').length, givens: svg.querySelectorAll('text[data-sb-value][data-sb-given]').length, candidates: svg.querySelectorAll('text[data-sb-candidate]').length, blocks: [...f.querySelectorAll('[data-sb-history-block]')].map((e) => e.getAttribute('data-sb-history-label')), resetDisabled: q('[data-sb-reset]') ? q('[data-sb-reset]').disabled : null };
})()`);
const setup = async (tab) => { await fresh(); await hoverBoard(); await click('[data-sb-tool="candidate"]'); await sleep(160); await click('[data-sb-option="candidate:fillAll"]'); await sleep(850); if (tab && tab !== 'candidate') { await click(`[data-sb-tool="${tab}"]`); await sleep(220) } };
const keys = [];
{ // X in highlight tab
  await setup('highlight'); const b = await state(); await key('x'); const on = await state(); await key('x'); const off = await state();
  keys.push({ key: 'x', mode: 'highlight', before: { bilocal: b.bilocal, xy: b.xyCells, pressed: b.pressed }, after1: { bilocal: on.bilocal, boxes: on.bilocalBoxes, xy: on.xyCells, pressed: on.pressed }, after2: { bilocal: off.bilocal, xy: off.xyCells, pressed: off.pressed } });
}
{ // Y in highlight tab
  await setup('highlight'); const b = await state(); await key('y'); const on = await state(); await key('y'); const off = await state();
  keys.push({ key: 'y', mode: 'highlight', before: { bilocal: b.bilocal, xy: b.xyCells, pressed: b.pressed }, after1: { bilocal: on.bilocal, xy: on.xyCells, pressed: on.pressed }, after2: { xy: off.xyCells, pressed: off.pressed } });
}
{ // N in candidate tab
  await setup('candidate'); const b = await state(); await key('n'); const on = await state(); await key('n'); const off = await state();
  keys.push({ key: 'n', mode: 'candidate', before: { auto1: b.auto1 }, after1: { auto1: on.auto1, values: on.values }, after2: { auto1: off.auto1 } });
}
{ // C in candidate tab
  await setup('candidate'); const b = await state(); await key('c'); const on = await state(); await key('c'); const off = await state();
  keys.push({ key: 'c', mode: 'candidate', before: { auto1: b.auto1 }, after1: { auto1: on.auto1, values: on.values }, after2: { auto1: off.auto1 } });
}
{ // V in candidate tab
  await setup('candidate'); const b = await state(); await key('v'); const on = await state(); await key('v'); const off = await state();
  keys.push({ key: 'v', mode: 'candidate', before: { multi: b.multi }, after1: { multi: on.multi }, after2: { multi: off.multi } });
}
{ // B in candidate tab
  await setup('candidate'); const b = await state(); await key('b'); const on = await state(); await key('b'); const again = await state();
  keys.push({ key: 'b', mode: 'candidate', before: { bilocal: b.bilocal, values: b.values, candidates: b.candidates, blocks: b.blocks, resetDisabled: b.resetDisabled }, after1: { bilocal: on.bilocal, values: on.values, givens: on.givens, candidates: on.candidates, blocks: on.blocks, resetDisabled: on.resetDisabled }, after2: { bilocal: again.bilocal, values: again.values, blocks: again.blocks, resetDisabled: again.resetDisabled } });
}
const out = { tag, base, at: new Date().toISOString(), info, preDel, del, keys };
fs.writeFileSync(outDir + '/results.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL') } catch {}
process.exit(0);
