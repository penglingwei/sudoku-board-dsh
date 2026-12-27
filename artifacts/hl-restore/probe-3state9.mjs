// 续九 probe: highlight background restored on candidate cells (paleness) + selected 双值格
// uniform blue (no darker candidate plate). Same click flow as probe-3state.mjs; adds DOM-rect
// pixel sampling for cell / candidate plate / 双值 white box.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'https://penglingwei.github.io/sudoku-board-dsh/';
const tag = process.argv[3] || 'local9';
const out = '/tmp/sudoku-work2/probe3s-' + tag; fs.mkdirSync(out, { recursive: true });
const p = await openPage({ url: base, w: 1280, h: 900, port: 9740 + Math.floor(Math.random() * 50), profile: '/tmp/sudoku-work2/chrome-prof-p3s9-' + tag });
const { ev } = p;
await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){};return true})()`);
await p.c.send('Page.navigate', { url: base + '?probe=' + Date.now() });
for (let i = 0; i < 120; i++) { if (await ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`)) break; await sleep(150); }
await sleep(800);
const btn = async (sel) => { const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}})()`); if (!r) throw new Error('no ' + sel); await p.mouse(r.x, r.y); };
const cell = async (c) => { const r = await ev(`(()=>{const e=document.querySelector('[data-cell="${c}"]'); const b=e.getBoundingClientRect(); return {x:b.left+12,y:b.top+12}})()`); await p.mouse(r.x, r.y); await sleep(300); };
const shot = async (n) => { const r = await p.c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '/' + n + '.png', Buffer.from(r.data, 'base64')); };
const st = () => ev(`(() => {
  const qa = (s) => [...document.querySelectorAll(s)];
  const sel = qa('[data-sb-selection]').map((e) => ({ c: e.getAttribute('data-sb-selection-cell'), fill: e.getAttribute('fill'), primary: e.hasAttribute('data-sb-selection-primary') }));
  const hlV = qa('[data-sb-highlight="value"]').map((e) => e.getAttribute('data-sb-highlight-cell'));
  const hlC = qa('[data-sb-highlight="candidate"]').map((e) => ({ c: e.getAttribute('data-sb-highlight-cell'), fill: e.getAttribute('fill') }));
  const hlCv = qa('[data-sb-highlight="value"]').map((e) => ({ c: e.getAttribute('data-sb-highlight-cell'), fill: e.getAttribute('fill') }));
  const shades = qa('[data-sb-cand-mask-shade]').map((e) => ({ id: e.getAttribute('data-sb-cand-mask-shade'), fill: e.getAttribute('fill') }));
  const boxes = qa('[data-sb-bilocal-box]').map((e) => e.getAttribute('data-sb-bilocal-box'));
  return { sel, selFills: sel.map(x=>x.fill), hlV, hlC, hlCv, shades, boxes: boxes.slice(0, 12), pressed: qa('[data-sb-option][aria-pressed="true"]').map(e=>e.getAttribute('data-sb-option')), fb: (document.querySelector('[data-sb-tag-feedback]')||{}).textContent || '' };
})()`);
// DOM rects for pixel sampling (CSS px; screenshot is 1280x900 @1x)
const rects = await ev(`(() => {
  const R = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
  return {
    c_r1c1: R('[data-cell="r1c1"]'), c_r2c1: R('[data-cell="r2c1"]'), c_r1c5: R('[data-cell="r1c5"]'), c_r2c5: R('[data-cell="r2c5"]'), c_r3c8: R('[data-cell="r3c8"]'), c_r3c4: R('[data-cell="r3c4"]'),
    m_r1c1_6: R('[data-sb-cand-mask="r1c1:6"]'), m_r1c1_7: R('[data-sb-cand-mask="r1c1:7"]'),
    box_r1c1_7: R('[data-sb-bilocal-box="r1c1:7"]'), box_r1c5_7: R('[data-sb-bilocal-box="r1c5:7"]'),
    box_r1c1_5: R('[data-sb-bilocal-box="r1c1:5"]'),
  };
})()`);
const P = (x, y) => [Math.round(x), Math.round(y)];
const pts = {
  'cell r1c1': rects.c_r1c1 ? P(rects.c_r1c1.x + 10, rects.c_r1c1.y + 12) : null,
  'cell r2c1': rects.c_r2c1 ? P(rects.c_r2c1.x + 10, rects.c_r2c1.y + 12) : null,
  'cell r1c5': rects.c_r1c5 ? P(rects.c_r1c5.x + 10, rects.c_r1c5.y + 10) : null,
  'cell r2c5': rects.c_r2c5 ? P(rects.c_r2c5.x + 10, rects.c_r2c5.y + 10) : null,
  'cell r3c8': rects.c_r3c8 ? P(rects.c_r3c8.x + 12, rects.c_r3c8.y + 12) : null,
  'cell r3c4': rects.c_r3c4 ? P(rects.c_r3c4.x + 12, rects.c_r3c4.y + 12) : null,
  'plate r1c1:6 TL': rects.m_r1c1_6 ? P(rects.m_r1c1_6.x + 4, rects.m_r1c1_6.y + 4) : null,
  'plate r1c1:6 BR': rects.m_r1c1_6 ? P(rects.m_r1c1_6.x + rects.m_r1c1_6.w - 4, rects.m_r1c1_6.y + rects.m_r1c1_6.h - 4) : null,
  'box r1c1:7 TL': rects.box_r1c1_7 ? P(rects.box_r1c1_7.x + 4, rects.box_r1c1_7.y + 4) : null,
  'box r1c1:7 BR': rects.box_r1c1_7 ? P(rects.box_r1c1_7.x + rects.box_r1c1_7.w - 4, rects.box_r1c1_7.y + rects.box_r1c1_7.h - 4) : null,
  'box r1c5:7 TL': rects.box_r1c5_7 ? P(rects.box_r1c5_7.x + 4, rects.box_r1c5_7.y + 4) : null,
};
const px = (img, x, y) => { try { const b = execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', img, '-vf', `crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }); return [b[0], b[1], b[2]]; } catch { return null; } };
const sample = async (n) => { const img = out + '/' + n + '.png'; const o = {}; for (const [k, pt] of Object.entries(pts)) { if (!pt) { o[k] = null; continue; } o[k] = { pt, rgb: px(img, pt[0], pt[1]) }; } return o; };
const res = { base, tag, rects, steps: {} };
const step = async (name, saveName) => { const s = await st(); await shot(saveName); s.samples = await sample(saveName); res.steps[name] = s; };
await btn('[data-sb-tool="candidate"]'); await btn('[data-sb-option="candidate:fillAll"]'); await sleep(700);
await btn('[data-sb-bilocal-toggle]'); await sleep(400);
await btn('[data-sb-autosingle-toggle]'); await sleep(1100);
await btn('[data-sb-multi-toggle]'); await sleep(300);
await step('setup', '0-setup');
await cell('r1c1'); await step('s1_clickR1c1', '1-click-r1c1');
await cell('r2c1'); await step('s2_clickR2c1', '2-click-r2c1');
await cell('r3c8'); await step('s3_clickFilled7', '3-click-r3c8-filled7');
await cell('r1c1'); await step('s4_clickR1c1_hl7', '4-click-r1c1-again');
await cell('r3c4'); await step('s5_clickFilled6', '5-click-r3c4-filled6');
await cell('r1c1'); await step('s6_clickR1c1_hl6', '6-click-r1c1-hl6');
fs.writeFileSync(out + '/results.json', JSON.stringify(res, null, 2));
const fmt = (v) => v ? v.sel.map(x => `${x.c}:${x.fill.replace('rgba(11,79,189,', '').replace(')', '')}${x.primary ? '*' : ''}`).join(' ') : '';
for (const [k, v] of Object.entries(res.steps)) {
  const sm = Object.entries(v.samples || {}).map(([n, o]) => o ? `${n}=${o.rgb.join(',')}` : `${n}=null`).join(' | ');
  console.log('==', k, '| sel:', fmt(v), '| hlV:', v.hlV.join(','), '| hlC:', v.hlC.map(x => x.c + ':' + x.fill.replace('rgba(11,79,189,.14)', '.14').replace('none', 'none')).join(','), '| shades:', v.shades.map(x => x.id + ':' + x.fill.replace('rgba(11,79,189,.14)', '.14')).join(','));
  console.log('   ', sm);
}
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
