// 续十二 补 probe：高亮 4 → 选中含候选 4 的 r2c1 → 开自动1（自动填 r2c8=4 + 自动清 r2c1 的候选 4）
// → 格是否仍选中/蓝底？真实鼠标；输出 JSON + 截图。--base <url> --dir <out> --tag <before|after>
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const base = arg('base', 'http://127.0.0.1:8802/');
const dir = arg('dir', '/tmp/sudoku-work2/r12-evidence/after-hl');
const tag = arg('tag', 'after');
fs.mkdirSync(dir, { recursive: true });
const p = await openPage({ url: base, port: 9911, profile: '/tmp/sudoku-work2/chrome-r12-hlauto1-' + tag + '-' + Date.now(), w: 1280, h: 900 });
await p.c.send('Page.navigate', { url: base + '?t=' + Date.now() });
await p.ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`); await sleep(1000);
const ev = p.ev;
const shot = async (name) => { const r = await p.c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(dir + '/' + name + '.png', Buffer.from(r.data, 'base64')); };
const click = async (sel) => { await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: 'center', inline: 'center' }) })()`); await sleep(90); await p.clickSel(sel); await sleep(240); };
const snap = () => ev(`(() => {
  const q = (s) => document.querySelector(s);
  const qa = (s) => [...document.querySelectorAll(s)];
  const sel = qa('[data-sb-selection]').map((e) => e.getAttribute('data-sb-selection-cell'));
  const selFills = qa('[data-sb-selection]').map((e) => e.getAttribute('fill'));
  const r2c1Fill = (() => { const e = q('[data-cell="r2c1"]'); return e ? e.getAttribute('fill') : null })();
  const r2c1Cands = qa('[data-sb-candidate]').filter((e) => e.getAttribute('data-sb-candidate').startsWith('r2c1:')).map((e) => e.getAttribute('data-sb-candidate'));
  const r2c1Hl = qa('[data-sb-highlight-cell]').filter((e) => e.getAttribute('data-sb-highlight-cell') === 'r2c1').map((e) => ({ kind: e.getAttribute('data-sb-highlight'), fill: e.getAttribute('fill') }));
  const r2c1Plate = qa('[data-sb-cand-mask]').filter((e) => (e.getAttribute('data-sb-cand-mask') || '').startsWith('r2c1:')).map((e) => e.getAttribute('fill'));
  const v = q('[data-sb-value="r2c8"]');
  return { sel, selFills, r2c1Fill, r2c1Cands, r2c1Hl, r2c1Plate, r2c8: v ? v.textContent.trim() : '', hlDigits: [...new Set(qa('[data-sb-highlight-cell]').map((e) => e.getAttribute('data-sb-highlight-digit')))], auto1: (q('[data-sb-autosingle-toggle]') || {}).getAttribute ? q('[data-sb-autosingle-toggle]').getAttribute('aria-pressed') : '' };
})()`);
const result = { tag, base, steps: {}, shots: {} };
// 1) 候选 → 全标
await click('[data-sb-tool="candidate"]');
await click('[data-sb-option="candidate:fillAll"]'); await sleep(700);
// 2) 点已填 4（r1c4）→ 高亮 4；选 r2c1（候选 4,6,7）
await click('[data-cell="r1c4"]');
await click('[data-cell="r2c1"]');
result.steps.beforeAuto1 = await snap();
await shot(tag + '-1-before-auto1');
// 3) 开自动1 → 自动填 r2c8=4 并自动清 r2c1 的候选 4
await click('[data-sb-autosingle-toggle]'); await sleep(900);
result.steps.afterAuto1 = await snap();
await shot(tag + '-2-after-auto1');
// 4) 撤销自动1
await click('[data-sb-undo]'); await sleep(700);
result.steps.afterUndo = await snap();
await shot(tag + '-3-after-undo');
fs.writeFileSync(dir + '/results.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
