// 续十三 probe：Mac Cmd+click 一次性多选（Cmd 比鼠标左键早松开 / 跨格 / 紧跟普通点击）
// 真实鼠标 CDP；--base <url> --dir <out> --tag before|after|live
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const base = arg('base', 'http://127.0.0.1:8802/');
const dir = arg('dir', '/tmp/sudoku-work2/cmdclick-evidence/after');
const tag = arg('tag', 'after');
fs.mkdirSync(dir, { recursive: true });
const p = await openPage({ url: base, port: 9941, profile: '/tmp/sudoku-work2/chrome-cmdclick-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
const shot = async (name) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(dir + '/' + name + '.png', Buffer.from(r.data, 'base64')); };
const snap = () => ev(`(() => {
  const q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
  const sel = qa('[data-sb-selection]').map((e) => e.getAttribute('data-sb-selection-cell'));
  const selFills = qa('[data-sb-selection]').map((e) => e.getAttribute('fill'));
  return { sel, selFills, multi: (q('[data-sb-multi-toggle]') || {}).getAttribute ? q('[data-sb-multi-toggle]').getAttribute('aria-pressed') : '', hl: [...new Set(qa('[data-sb-highlight-cell]').map((e) => e.getAttribute('data-sb-highlight-digit')))].sort(), selText: q('[data-sb-selected]') ? q('[data-sb-selected]').textContent.trim() : '' };
})()`);
const rectOf = (cell) => ev(`(() => { const r = document.querySelector('[data-cell="${cell}"]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
// pressMods / releaseMods: 4=Meta(Cmd), 0=none. `to` = release target cell (cross-cell press/release).
const click = async (cell, { pressMods = 0, releaseMods = null, gap = 160, holdMs = 45, to = null } = {}) => {
  const r = await rectOf(cell); const x = r.x + r.w / 2, y = r.y + r.h / 2;
  let rx = x, ry = y, r2 = null;
  if (to) { r2 = await rectOf(to); rx = r2.x + r2.w / 2; ry = r2.y + r2.h / 2; }
  const rel = releaseMods === null ? pressMods : releaseMods;
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', modifiers: pressMods }); await sleep(30);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers: pressMods }); await sleep(holdMs);
  if (to) { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rx, y: ry, button: 'left', buttons: 1, modifiers: pressMods }); await sleep(25); }
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rx, y: ry, button: 'left', buttons: 0, clickCount: 1, modifiers: rel }); await sleep(gap);
};
const goto = async () => {
  await ev(`localStorage.clear()`).catch(() => {});
  await c.send('Page.navigate', { url: base + '?t=' + Date.now() });
  for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120); }
  await sleep(700);
  await ev(`document.querySelector('[data-sb-tool="candidate"]').click()`); await sleep(280);
  await ev(`document.querySelector('[data-sb-option="candidate:fillAll"]').click()`); await sleep(800);
};
const out = { tag, base, steps: {} };
// A) 高亮 4 + 选中 r1c4；Cmd+click 已填 8（r2c3），Cmd 在鼠标左键前松开
await goto();
await click('r1c4', { pressMods: 0, gap: 180 });
await shot(tag + '-A1-highlight4-selected-r1c4');
out.steps.A_before = await snap();
await click('r2c3', { pressMods: 4, releaseMods: 0, gap: 220 });
await shot(tag + '-A2-cmdclick-filled8-early-release');
out.steps.A_after = await snap();
// B) 连续 Cmd+click 3 个候选格（r2c1/r2c2/r2c8，都含 4），每次都提前松 Cmd
await goto();
await click('r2c1', { pressMods: 4, releaseMods: 0, gap: 70 });
await click('r2c2', { pressMods: 4, releaseMods: 0, gap: 70 });
await click('r2c8', { pressMods: 4, releaseMods: 0, gap: 220 });
await shot(tag + '-B-cmdclick-3-empty-early-release');
out.steps.B_after = await snap();
// C) 取消选中：Cmd+click r1c1（按住）→ 再 Cmd+click r1c1（提前松 Cmd）
await goto();
await click('r1c1', { pressMods: 4, gap: 160 });
out.steps.C_mid = await snap();
await click('r1c1', { pressMods: 4, releaseMods: 0, gap: 220 });
await shot(tag + '-C-cmdclick-toggle-off-early-release');
out.steps.C_after = await snap();
// D) 跨格按下/松开（按 r1c1 / 松 r1c2）→ 紧跟普通点 r1c3
await goto();
await click('r1c1', { pressMods: 4, to: 'r1c2', gap: 110 });
out.steps.D_mid = await snap();
await click('r1c3', { pressMods: 0, gap: 220 });
await shot(tag + '-D-crosscell-then-plainclick');
out.steps.D_after = await snap();
fs.writeFileSync(dir + '/results.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
