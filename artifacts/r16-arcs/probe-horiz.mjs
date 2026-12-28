import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8802/';
const png = process.argv[3] || '/tmp/sudoku-work2/horiz.png';
const p = await openPage({ url: base, port: 9977, profile: '/tmp/sudoku-work2/chrome-hz-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
await c.send('Page.navigate', { url: base + '?t=' + Date.now() });
for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120); }
await sleep(700);
const click = async (sel) => { const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({block:'center'}); const b = e.getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })()`); if (!r) throw new Error('missing ' + sel); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(180); };
const key = async (k) => { await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k, code: 'Digit' + k, windowsVirtualKeyCode: 48 + Number(k) }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: 'Digit' + k, windowsVirtualKeyCode: 48 + Number(k) }); await sleep(200); };
const candClick = async (cell, digit) => { const sel = `[data-sb-candidate-hit="${cell}:${digit}"]`; const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })()`); if (!r) throw new Error('no hit ' + cell + ':' + digit); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(180); };
const audit = async () => ev(`(() => {
  const svg = document.querySelector('figure svg[data-sb-svg]');
  const cands = {}; [...svg.querySelectorAll('text[data-sb-candidate]')].forEach((e) => { const b = e.getBBox(); cands[e.getAttribute('data-sb-candidate')] = { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  const segMin = (pts, c) => { let m = 1e9; for (let i = 1; i < pts.length; i += 1) { const [ax, ay] = pts[i - 1]; const [bx, by] = pts[i]; const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy; let t = l2 > 0 ? ((c.x - ax) * dx + (c.y - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); m = Math.min(m, Math.hypot(c.x - (ax + dx * t), c.y - (ay + dy * t))); } return m; };
  return [...svg.querySelectorAll('[data-sb-link]')].map((e) => { const len = e.getTotalLength(); const pts = []; for (let t = 0; t <= 1.0001; t += 0.01) { const pt = e.getPointAtLength(len * t); pts.push([pt.x, pt.y]); } const key = e.getAttribute('data-sb-link'); const [aId, bId] = key.split('-'); const a = cands[aId]; const b = cands[bId]; let bulge = 0; const dx = b.x - a.x, dy = b.y - a.y, ln = Math.hypot(dx, dy) || 1; for (const [px, py] of pts) { const dd = Math.abs((px - a.x) * (-dy / ln) + (py - a.y) * (dx / ln)); if (dd > bulge) bulge = dd; } let min = 1e9, minId = '', hits = []; for (const id of Object.keys(cands)) { if (key.includes(id)) continue; const dd = segMin(pts, cands[id]); if (dd < min) { min = dd; minId = id; } if (dd < 8.0) hits.push([id, Math.round(dd * 10) / 10]); } return { key, shape: e.getAttribute('data-sb-link-shape'), avoid: e.getAttribute('data-sb-link-avoid'), d: e.getAttribute('d'), bulge: Math.round(bulge * 10) / 10, min: Math.round(min * 10) / 10, minId, hits }; });
})()`);
// ---- 横链：干净弦（r1c1:1 ↔ r1c3:1，只加这两个候选）----
await click('[data-sb-tool="candidate"]'); await sleep(140);
await click('[data-cell="r1c1"]'); await key('1');
await click('[data-cell="r1c3"]'); await key('1');
await click('[data-sb-tool="link"]'); await sleep(160);
await candClick('r1c1', 1); await candClick('r1c3', 1); await sleep(320);
const clearArc = await audit();
const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(png, Buffer.from(r.data, 'base64'));
// ---- 横链：中间加 r1c2:1 挡住 ----
await click('[data-sb-tool="candidate"]'); await sleep(140);
await click('[data-cell="r1c2"]'); await key('1'); await sleep(200);
await click('[data-sb-tool="link"]'); await sleep(180);
const blockedArc = await audit();
console.log(JSON.stringify({ clearArc, blockedArc }, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
