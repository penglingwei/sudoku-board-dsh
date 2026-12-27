import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8801/';
const tag = process.argv[3] || 'local';
const out = '/tmp/sudoku-work2/r11-' + tag; fs.mkdirSync(out, { recursive: true });
const p = await openPage({ url: base, w: 1280, h: 900, port: 9881 + Math.floor(Math.random() * 30), profile: '/tmp/sudoku-work2/chrome-prof-r11-' + Date.now() });
const ev = p.ev;
const move = async (x, y) => { await p.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await sleep(340) };
const park = async () => move(640, 20);
const click = async (sel) => { const r = await p.rect(sel); if (!r) throw new Error('missing ' + sel); await move(r.cx, r.cy); await p.c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.cx, y: r.cy, button: 'left', buttons: 1, clickCount: 1 }); await sleep(40); await p.c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.cx, y: r.cy, button: 'left', buttons: 0, clickCount: 1 }); await sleep(360) };
const hover = async (sel) => { const r = await p.rect(sel); if (!r) throw new Error('missing ' + sel); await move(r.cx, r.cy) };
const shot = async (name) => { const r = await p.c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '/' + name + '.png', Buffer.from(r.data, 'base64')) };
const crop = async (name) => {
  const r = await ev(`(()=>{const e=document.querySelector('[data-sb-toolbar-info]'); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.left+window.scrollX,y:b.top+window.scrollY,w:b.width,h:b.height}})()`);
  if (!r) throw new Error('no info row');
  const res = await p.c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, r.x - 10), y: Math.max(0, r.y - 8), width: r.w + 20, height: r.h + 16, scale: 1.7 } });
  fs.writeFileSync(out + '/' + name + '.png', Buffer.from(res.data, 'base64'));
};
const qs = () => ev(`(() => {
  const names = [['[data-sb-undo]', 'undo'], ['[data-sb-bilocal-toggle]', 'bilocal'], ['[data-sb-autosingle-toggle]', 'auto1'], ['[data-sb-multi-toggle]', 'multi'], ['[data-sb-reset]', 'reset']];
  const out = {};
  for (const [sel, name] of names) { const e = document.querySelector(sel); if (!e) { out[name] = null; continue; } const c = getComputedStyle(e); out[name] = { pressed: e.getAttribute('aria-pressed'), hover: e.matches(':hover'), bg: c.backgroundColor, color: c.color, border: c.borderColor } }
  return out;
})()`);
const res = {};
const snap = async (key) => { await crop('Q-' + key); res[key] = await qs(); return res[key] };

await p.fresh();
await click('[data-sb-tool="candidate"]'); await click('[data-sb-option="candidate:fillAll"]'); await sleep(900);
// S0 all off
await park(); await snap('S0-off'); await shot('R0-off');
// S1 双值 ON
await click('[data-sb-bilocal-toggle]'); await park(); await snap('S1-on-bi');
// S2 hover ON 双值
await hover('[data-sb-bilocal-toggle]'); await snap('S2-hover-bi');
// S3 双值+多选 ON
await click('[data-sb-multi-toggle]'); await park(); await snap('S3-on-bi-multi'); await shot('R3-on-bi-multi');
// S4 hover ON 多选
await hover('[data-sb-multi-toggle]'); await snap('S4-hover-multi');
// S5 双值+多选+自动1 ON (auto1 fills)
await click('[data-sb-autosingle-toggle]'); await park(); await sleep(700); await snap('S5-on-three'); await shot('R5-on-three');
// S6 all off again (自动1 off → 多选 off → 双值 off)
await click('[data-sb-autosingle-toggle]'); await park();
await click('[data-sb-multi-toggle]'); await park();
await click('[data-sb-bilocal-toggle]'); await park(); await sleep(300); await snap('S6-off-again');
// S7 dark theme ON: 双值 + 多选
await ev(`(()=>{document.documentElement.setAttribute('data-ds-dark-theme','');document.body.setAttribute('data-ds-dark-theme','');return true})()`); await sleep(550);
await click('[data-sb-bilocal-toggle]'); await park();
await click('[data-sb-multi-toggle]'); await park(); await snap('S7-dark-on'); await shot('R7-dark-on');
await hover('[data-sb-multi-toggle]'); await snap('S8-dark-hover-multi');
// dark off, all off
await park(); await ev(`(()=>{document.documentElement.removeAttribute('data-ds-dark-theme');document.body.removeAttribute('data-ds-dark-theme');return true})()`); await sleep(500);
await click('[data-sb-multi-toggle]'); await park(); await click('[data-sb-bilocal-toggle]'); await park();
// S9 narrow 390 ON (双值 + 多选)
await p.c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false }); await sleep(800);
await ev(`(()=>{const e=document.querySelector('[data-sb-toolbar-info]'); e.scrollIntoView({block:'center'}); return true})()`); await sleep(500);
await move(6, 6);
await click('[data-sb-bilocal-toggle]'); await move(6, 6);
await click('[data-sb-multi-toggle]'); await move(6, 6); await sleep(200); await snap('S9-narrow-on'); await shot('R9-narrow-on');
await hover('[data-sb-multi-toggle]'); await snap('S10-narrow-hover-multi');
// S11 narrow all off
await move(6, 6); await click('[data-sb-multi-toggle]'); await move(6, 6); await click('[data-sb-bilocal-toggle]'); await move(6, 6); await sleep(300); await snap('S11-narrow-off');
fs.writeFileSync(out + '/results.json', JSON.stringify(res, null, 2));
for (const k of ['S0-off', 'S1-on-bi', 'S2-hover-bi', 'S3-on-bi-multi', 'S4-hover-multi', 'S5-on-three', 'S6-off-again', 'S7-dark-on', 'S8-dark-hover-multi', 'S9-narrow-on', 'S10-narrow-hover-multi', 'S11-narrow-off']) {
  const s = res[k]; const f = (n) => s[n] ? `${s[n].pressed === 'true' ? 'ON' : 'off'} bg=${s[n].bg} fg=${s[n].color}${s[n].hover ? ' (hover)' : ''}` : '-';
  console.log(k.padEnd(20), '| bi:', f('bilocal'), '| multi:', f('multi'), '| auto1:', f('auto1'), '| undo:', f('undo'));
}
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
