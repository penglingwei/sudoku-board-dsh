// 续十七-b probe: 双色颜色对选中蓝高亮 + 链/候选色点候选框空白=选中该格且高亮保持 (before=live R16 / after=R17 local)
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8802/';
const outDir = process.argv[3] || '/tmp/sudoku-work2/r17b-evidence/after';
const tag = process.argv[4] || 'after';
fs.mkdirSync(outDir, { recursive: true });
const p = await openPage({ url: base, port: 9967, profile: '/tmp/sudoku-work2/chrome-r17b-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
const nav = async () => { await c.send('Page.navigate', { url: base + (base.includes('?') ? '&' : '?') + 't=' + Date.now() }); for (let i = 0; i < 120; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120) } await sleep(700) };
const fresh = async () => { await ev(`(() => { try { localStorage.clear() } catch (e) {} return true })()`); await nav() };
const rect = async (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })()`);
const mouseAt = async (x, y) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(200) };
const click = async (sel) => { const r = await rect(sel); if (!r) throw new Error('missing ' + sel); await mouseAt(r.x + r.w / 2, r.y + r.h / 2) };
const clickCorner = async (sel, fx = 0.2, fy = 0.2) => { const r = await rect(sel); if (!r) throw new Error('missing ' + sel); await mouseAt(r.x + r.w * fx, r.y + r.h * fy) };
const shot = async (name, clip) => { const r = await c.send('Page.captureScreenshot', clip ? { format: 'png', clip } : { format: 'png' }); fs.writeFileSync(outDir + '/' + name + '.png', Buffer.from(r.data, 'base64')) };
const pairState = () => ev(`(() => [...document.querySelectorAll('figure [data-sb-two-preset]')].map((b) => { const cs = getComputedStyle(b); return { id: b.getAttribute('data-sb-two-preset'), active: b.getAttribute('data-sb-two-active'), pressed: b.getAttribute('aria-pressed'), start: b.getAttribute('data-sb-two-start'), bg: cs.backgroundColor, color: cs.color, border: cs.borderColor, text: b.textContent }; }))()`);
const readBoard = () => ev(`(() => { const f = document.querySelector('figure'); const svg = f.querySelector('svg[data-sb-svg]'); const hl = [...svg.querySelectorAll('[data-sb-highlight-cell]')].map((e) => e.getAttribute('data-sb-highlight-cell') + ':' + (e.getAttribute('data-sb-highlight-digit') || 'xy')); return { selection: [...svg.querySelectorAll('[data-sb-selection-cell]')].map((e) => e.getAttribute('data-sb-selection-cell')), outlines: svg.querySelectorAll('[data-sb-selection-outline]').length, hl, selectedText: (f.querySelector('[data-sb-selected]') || {}).textContent || '', note: (f.querySelector('[data-sb-toolbar-note]') || {}).textContent || '', feedback: (f.querySelector('[data-sb-tag-feedback]') || {}).textContent || '' }; })()`);
const fillAll = async () => { await click('[data-sb-tool="candidate"]'); await sleep(160); await click('[data-sb-option="candidate:fillAll"]'); await sleep(850) };

// ---- A. 双色 pair selected state ----
await fresh(); await fillAll();
await click('[data-sb-tool="two"]'); await sleep(260);
const optRect = await rect('figure [data-sb-options]');
const clipOpts = optRect ? { x: Math.max(0, optRect.x - 10), y: Math.max(0, optRect.y - 10), width: Math.min(1280, optRect.w + 20), height: optRect.h + 20, scale: 2 } : null;
const two = { initial: await pairState() };
await shot('two-0', clipOpts);
await click('[data-sb-two-preset="pine-pink"]'); await sleep(280);
two.pineSelected = await pairState();
await shot('two-pine', clipOpts);
// set a start for pine-pink (first bivalue candidate in the DOM) → net shown
const startKey = await ev(`(() => { const m = {}; for (const e of document.querySelectorAll('figure text[data-sb-candidate]')) { const k = e.getAttribute('data-sb-candidate'); const c = k.split(':')[0]; (m[c] = m[c] || []).push(k); } const hit = Object.values(m).find((a) => a.length === 2); return hit ? hit[0] : null; })()`);
let candHit = null;
if (startKey) {
  const sel = `[data-sb-candidate-hit="${startKey}"]`;
  const r = await rect(sel);
  if (r) { await mouseAt(r.x + r.w / 2, r.y + r.h / 2); await sleep(320) }
  two.netStart = startKey;
  two.pineWithNet = await pairState();
  await click('[data-sb-two-preset="navy-yellow"]'); await sleep(280);
  two.navySelectedPineUsed = await pairState();
  await shot('two-used', clipOpts);
}
two.optRect = optRect;

// ---- B. 链 / 候选色 点候选框空白 = 选中该格 + 高亮保持 ----
const blank = {};
for (const tool of ['link', 'candcolor']) {
  await fresh(); await fillAll();
  await click('[data-sb-tool="highlight"]'); await sleep(140);
  await clickCorner('[data-cell="r1c4"]', 0.5, 0.5); await sleep(260); // filled 4 → highlight 4
  await click('[data-sb-tool="' + tool + '"]'); await sleep(240);
  const before = await readBoard();
  await clickCorner('[data-cell="r2c1"]', 0.16, 0.16); await sleep(300);
  const after = await readBoard();
  await shot('blank-' + tool, { x: 40, y: 80, width: 560, height: 420, scale: 2 });
  await shot('blank-' + tool + '-panel', (() => { const r = null; return null })() || undefined);
  blank[tool] = { before, after };
}
const out = { tag, base, at: new Date().toISOString(), two, blank };
fs.writeFileSync(outDir + '/results.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify({ tag, twoInit: two.initial.map((x) => x.id + ':' + x.active + '/' + x.pressed + ' bg=' + x.bg), pineSel: two.pineSelected.map((x) => x.id + ':' + x.active + '/' + x.pressed + ' bg=' + x.bg + ' fg=' + x.color), used: two.navySelectedPineUsed ? two.navySelectedPineUsed.map((x) => x.id + ':' + x.active + '/' + x.pressed + ' bg=' + x.bg + ' fg=' + x.color) : null, blank: Object.fromEntries(Object.entries(blank).map(([k, v]) => [k, { before: { hl: v.before.hl.length, sel: v.before.selection }, after: { hl: v.after.hl.length, sel: v.after.selection, outline: v.after.outlines } }])) }, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL') } catch {}
process.exit(0);
