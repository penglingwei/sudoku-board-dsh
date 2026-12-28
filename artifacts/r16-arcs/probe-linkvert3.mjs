import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8802/';
const p = await openPage({ url: base, port: 9967, profile: '/tmp/sudoku-work2/chrome-lv2-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
await c.send('Page.navigate', { url: base + '?t=' + Date.now() });
for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120); }
await sleep(800);
const click = async (sel) => { const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({block:'center'}); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`); if (!r) throw new Error('missing ' + sel); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(180); };
const candClick = async (cell, digit) => { const sel = `[data-sb-candidate-hit="${cell}:${digit}"]`; const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`); if (!r) throw new Error('no hit ' + cell + ':' + digit); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(180); };
await click('[data-sb-tool="candidate"]'); await click('[data-sb-option="candidate:fillAll"]'); await sleep(900);
const info = await ev(`(() => {
  const svg = document.querySelector('figure svg[data-sb-svg]');
  const cs = {}; svg.querySelectorAll('text[data-sb-candidate]').forEach((e) => { const [c, d] = e.getAttribute('data-sb-candidate').split(':'); (cs[c] = cs[c] || []).push(Number(d)); });
  const sample = svg.querySelector('text[data-sb-candidate="r1c2:2"]');
  return { cs: { r1c2: cs.r1c2, r2c2: cs.r2c2, r3c2: cs.r3c2, r4c2: cs.r4c2, r1c1: cs.r1c1, r1c3: cs.r1c3 }, sample: sample ? { x: sample.getAttribute('x'), y: sample.getAttribute('y'), bbox: (() => { const b = sample.getBBox(); return [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 10) / 10); })() } : null, viewBox: svg.getAttribute('viewBox') };
})()`);
const cs = info.cs;
const pairs = [];
function findSame(cells) { const inter = cells.map((c) => cs[c] || []).reduce((a, b) => a.filter((x) => b.includes(x)), cs[cells[0]] || []); return inter; }
for (const col of ['c2', 'c3', 'c4', 'c5']) { const d = findSame(['r1' + col, 'r3' + col])[0]; if (d) { pairs.push({ id: 'V2_gap2_' + col, from: 'r1' + col + ':' + d, to: 'r3' + col + ':' + d }); break; } }
for (const col of ['c2', 'c3', 'c4', 'c5']) { const d = findSame(['r1' + col, 'r4' + col])[0]; if (d) { pairs.push({ id: 'V3_gap3_' + col, from: 'r1' + col + ':' + d, to: 'r4' + col + ':' + d }); break; } }
for (const col of ['c2', 'c3', 'c4']) { const d = findSame(['r2' + col, 'r4' + col])[0]; if (d) { pairs.push({ id: 'V5_gap2b_' + col, from: 'r2' + col + ':' + d, to: 'r4' + col + ':' + d }); break; } }
pairs.push({ id: 'Vc1_gap3', from: 'r1c1:9', to: 'r4c1:9' });
await click('[data-sb-tool="link"]'); await sleep(200);
for (const pr of pairs) { const [fc, fd] = pr.from.split(':'); const [tc, td] = pr.to.split(':'); await candClick(fc, Number(fd)); await candClick(tc, Number(td)); await sleep(280); }
const out = await ev(`(() => {
  const svg = document.querySelector('figure svg[data-sb-svg]');
  const cands = [...svg.querySelectorAll('text[data-sb-candidate]')].map((e) => { const b = e.getBBox(); return { id: e.getAttribute('data-sb-candidate'), x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  const paths = [...svg.querySelectorAll('[data-sb-link]')].map((e) => { const len = e.getTotalLength(); const pts = []; for (let t = 0; t <= 1.0001; t += 0.01) { const pt = e.getPointAtLength(len * t); pts.push({ x: pt.x, y: pt.y }); } return { key: e.getAttribute('data-sb-link'), shape: e.getAttribute('data-sb-link-shape'), avoid: e.getAttribute('data-sb-link-avoid'), d: e.getAttribute('d'), pts }; });
  const res = [];
  for (const path of paths) {
    const hits = [];
    for (const cand of cands) {
      if (path.key.includes(cand.id)) continue;
      let best = 1e9;
      for (let i = 1; i < path.pts.length; i++) { const a = path.pts[i - 1], b = path.pts[i]; const dx = b.x - a.x, dy = b.y - a.y; const l2 = dx * dx + dy * dy; let t = l2 > 0 ? ((cand.x - a.x) * dx + (cand.y - a.y) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); best = Math.min(best, Math.hypot(cand.x - (a.x + dx * t), cand.y - (a.y + dy * t))); }
      if (best < 12) hits.push([cand.id, Math.round(best * 10) / 10]);
    }
    res.push({ key: path.key, shape: path.shape, avoid: path.avoid, d: path.d, hits });
  }
  return res;
})()`);
console.log(JSON.stringify({ info, pairs, links: out }, null, 1));
const r = await c.send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(process.argv[3] || '/tmp/sudoku-work2/linkvert3-local.png', Buffer.from(r.data, 'base64'));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
