import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8801/';
const tag = process.argv[3] || 'local';
const out = '/tmp/sudoku-work2/a1hl-' + tag; fs.mkdirSync(out, { recursive: true });
const p = await openPage({ url: base, w: 1280, h: 900, port: 9871 + Math.floor(Math.random() * 30), profile: '/tmp/sudoku-work2/chrome-prof-a1h-' + Date.now() });
const ev = p.ev;
const goto = async () => { await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){};return true})()`); await p.c.send('Page.navigate', { url: base + '?a1h=' + Date.now() }); for (let i = 0; i < 160; i++) { if (await ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`)) break; await sleep(150); } await sleep(800); };
const btn = async (sel) => { const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}})()`); if (!r) throw new Error('missing ' + sel); await p.mouse(r.x, r.y); await sleep(320); };
const cell = async (c) => { const r = await ev(`(()=>{const e=document.querySelector('[data-cell="${c}"]'); const b=e.getBoundingClientRect(); return {x:b.left+12,y:b.top+12}})()`); await p.mouse(r.x, r.y); await sleep(320); };
const key = async (k) => { const map = { key: k, code: 'Digit' + k, text: k, vk: 48 + Number(k) }; await p.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: map.key, code: map.code, text: map.text, windowsVirtualKeyCode: map.vk, nativeVirtualKeyCode: map.vk }); await p.c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: map.key, code: map.code, windowsVirtualKeyCode: map.vk, nativeVirtualKeyCode: map.vk }); await sleep(420); };
const shot = async (n) => { const r = await p.c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '/' + n + '.png', Buffer.from(r.data, 'base64')); };
const dump = (tag) => ev(`(() => {
  const q = (s) => [...document.querySelectorAll(s)];
  const vals = {}; q('text[data-sb-value]').forEach(e => { vals[e.getAttribute('data-sb-value')] = e.textContent.trim() });
  const cands = {}; q('[data-sb-candidate]').forEach(e => { const [c,d] = e.getAttribute('data-sb-candidate').split(':'); (cands[c] = cands[c] || []).push(Number(d)) });
  const hl = q('[data-sb-highlight]').map(e => ({ k: e.getAttribute('data-sb-highlight'), c: e.getAttribute('data-sb-highlight-cell'), d: e.getAttribute('data-sb-highlight-digit') }));
  return { tag: ${JSON.stringify(tag)}, sel: q('[data-sb-selection-cell]').map(e => e.getAttribute('data-sb-selection-cell')), hlDigits: [...new Set(hl.map(x => x.d || x.k))], hlV: hl.filter(x => x.k === 'value').map(x => x.c), hlC: hl.filter(x => x.k === 'candidate').map(x => x.c), vals, cands, auto1: document.querySelector('[data-sb-autosingle-toggle]').getAttribute('aria-pressed'), fb: (document.querySelector('[data-sb-tag-feedback]')||{}).textContent||'' };
})()`);
const res = {};
// A: 删候选引发自动1
await goto();
await btn('[data-sb-tool="candidate"]'); await btn('[data-sb-option="candidate:fillAll"]'); await sleep(900);
await cell('r3c8'); await shot('A0-hl7'); res.A0 = await dump('A0');
await btn('[data-sb-autosingle-toggle]'); await sleep(700);
const d0 = await dump('A1-auto1-on'); res.A1 = d0;
const two = Object.entries(d0.cands).find(([c, ds]) => ds.length === 2 && !ds.includes(7));
const [cell2, ds2] = two; const [delD, fillD] = ds2; res.A_cell = { cell: cell2, delD, fillD };
await cell(cell2); await shot('A2-sel'); res.A2 = await dump('A2');
await key(String(delD)); await shot('A3-after-del'); res.A3 = await dump('A3');
// B: 开自动1 整批
await goto();
await btn('[data-sb-tool="candidate"]'); await btn('[data-sb-option="candidate:fillAll"]'); await sleep(900);
await cell('r3c8');
const e0 = await dump('B0'); res.B0 = e0;
const one = Object.entries(e0.cands).find(([c, ds]) => ds.length === 1 && ds[0] !== 7);
const [cell1, ds1] = one; const fill1 = ds1[0]; res.B_cell = { cell: cell1, fill1 };
await cell(cell1); await shot('B0-sel'); res.B1 = await dump('B1');
await btn('[data-sb-autosingle-toggle]'); await sleep(800); await shot('B2-after-auto1'); res.B2 = await dump('B2');
fs.writeFileSync(out + '/results.json', JSON.stringify(res, null, 2));
const short = (r) => ({ hlDigits: r.hlDigits, hlV: r.hlV, sel: r.sel, r2c6: r.vals['r2c6'], r3c4: r.vals['r3c4'] });
console.log('A cell', JSON.stringify(res.A_cell));
console.log(' A1(auto1 on):', JSON.stringify({ hlDigits: res.A1.hlDigits, hlV: res.A1.hlV }));
console.log(' A3(after del):', JSON.stringify(short(res.A3)), '| fb:', res.A3.fb.slice(0, 70));
console.log('B cell', JSON.stringify(res.B_cell));
console.log(' B1(sel):', JSON.stringify({ hlDigits: res.B1.hlDigits, sel: res.B1.sel }));
console.log(' B2(after auto1):', JSON.stringify(short(res.B2)), '| fb:', res.B2.fb.slice(0, 70));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
