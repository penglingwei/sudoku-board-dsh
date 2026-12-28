// 续十四 probe：① 双色下点非候选数区域（空白处）应选中该格/已填格切高亮 ② 工具快捷键 QWER + ASDF ③ 去掉盘面 hover <title>
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://127.0.0.1:8802/');
const dir = arg('dir', '/tmp/sudoku-work2/r14-evidence/after');
const tag = arg('tag', 'after');
fs.mkdirSync(dir, { recursive: true });
const p = await openPage({ url: base, port: 9944, profile: '/tmp/sudoku-work2/chrome-r14-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
const shot = async (name, clip) => { const r = await c.send('Page.captureScreenshot', clip ? { format: 'png', clip } : { format: 'png' }); fs.writeFileSync(dir + '/' + name + '.png', Buffer.from(r.data, 'base64')); };
const snap = () => ev(`(() => {
  const q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
  const tabEls = qa('[data-sb-tool]');
  const active = tabEls.find((e) => e.getAttribute('aria-pressed') === 'true');
  const noteEl = q('[data-sb-toolbar-note]');
  const svg = q('figure svg[data-sb-svg]');
  const t = svg ? svg.querySelector(':scope > title') : null;
  return {
    sel: qa('[data-sb-selection]').map((e) => e.getAttribute('data-sb-selection-cell')),
    selFills: qa('[data-sb-selection]').map((e) => e.getAttribute('fill')),
    hl: [...new Set(qa('[data-sb-highlight-cell]').map((e) => e.getAttribute('data-sb-highlight-digit')))].sort(),
    activeTab: active ? active.getAttribute('data-sb-tool') : '',
    tabs: tabEls.map((e) => ({ tool: e.getAttribute('data-sb-tool'), key: (e.querySelector('[data-sb-tool-key]') || { getAttribute: () => null }).getAttribute('data-sb-tool-key'), aria: e.getAttribute('aria-keyshortcuts'), text: e.textContent.trim() })),
    note: noteEl ? noteEl.textContent.trim() : '',
    svgTitles: svg ? svg.querySelectorAll(':scope > title').length : -1,
    svgTitleText: t ? t.textContent : '',
    svgAria: svg ? svg.getAttribute('aria-label') : '',
    cellTitleAttr: (q('[data-cell="r5c5"]') || { getAttribute: () => null }).getAttribute('title'),
  };
})()`);
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
const moveTo = async (sel, fx = 0.5, fy = 0.5) => { const r = await rect(sel); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + r.w * fx, y: r.y + r.h * fy }); await sleep(60); };
const clickAt = async (sel, fx = 0.5, fy = 0.5, wait = 200) => {
  const r = await rect(sel); const x = r.x + r.w * fx, y = r.y + r.h * fy;
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await sleep(25);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(35);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(wait);
};
const key = async (k) => { await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, code: 'Key' + ${JSON.stringify(k.toUpperCase())}, bubbles: true, cancelable: true }))`); await sleep(180); };
const goto = async () => {
  await ev(`localStorage.clear()`).catch(() => {});
  await c.send('Page.navigate', { url: base + '?t=' + Date.now() });
  for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120); }
  await sleep(800);
};
const gotoCandidates = async () => {
  await goto();
  await clickAt('[data-sb-tool="candidate"]', 0.5, 0.5, 300);
  await clickAt('[data-sb-option="candidate:fillAll"]', 0.5, 0.5, 900);
};
const out = { tag, base, steps: {} };

// ---- ① 双色：点非候选数区域 ----
await gotoCandidates();
await clickAt('[data-sb-tool="two"]', 0.5, 0.5, 300);
await clickAt('[data-cell="r1c4"]', 0.5, 0.5, 240);          // 普通点已填 4 → 高亮 4、选中 r1c4
out.steps.two_setup = await snap();
await shot(tag + '-two-A-selected-r1c4-hl4');
await clickAt('[data-cell="r2c1"]', 0.06, 0.06, 260);        // 双色下点空格非候选数区域（左上角空白）
out.steps.two_emptyClick = await snap();
await shot(tag + '-two-B-empty-click');
// 高亮 8 + 选中 r2c3 时点空格
await goto();
await clickAt('[data-sb-tool="candidate"]', 0.5, 0.5, 300); await clickAt('[data-sb-option="candidate:fillAll"]', 0.5, 0.5, 900);
await clickAt('[data-sb-tool="two"]', 0.5, 0.5, 300);
await clickAt('[data-cell="r2c3"]', 0.5, 0.5, 240);          // 已填 8
await clickAt('[data-cell="r2c1"]', 0.06, 0.06, 260);
out.steps.two_emptyClick_hl8 = await snap();
await shot(tag + '-two-C-hl8-then-empty-click');

// ---- ② 快捷键 ----
await goto();
await clickAt('[data-sb-tool="candidate"]', 0.5, 0.5, 300);   // 无选中时 note 行显示快捷键提示
const hintSnap = await snap();
out.steps.keys_tabs = { tabs: hintSnap.tabs, note: hintSnap.note };
const tabsRect = await rect('[data-sb-tabs]');
const tbRect = await rect('[data-sb-toolbar]');
const clip = tbRect ? { x: Math.max(0, tbRect.x - 8), y: Math.max(0, tbRect.y - 8), width: Math.min(1280, tbRect.w + 16), height: Math.min(900, tbRect.h + 16), scale: 1 } : null;
await shot(tag + '-keys-tabs', clip);
await shot(tag + '-keys-full');
await goto();
const keySeq = [];
for (const k of ['r', 'a', 's', 'd', 'f', 'h', 'l', 'k', 't', 'q', 'w', 'e']) {
  await key(k);
  const s = await snap();
  keySeq.push([k, s.activeTab]);
}
out.steps.keys_pressed = keySeq;

// ---- ③ 盘面 hover：SVG <title> ----
await goto();
await moveTo('[data-cell="r5c5"]', 0.5, 0.5); await sleep(900);
const hoverSnap = await snap();
out.steps.hover = { svgTitles: hoverSnap.svgTitles, svgTitleText: hoverSnap.svgTitleText, svgAria: hoverSnap.svgAria, cellTitleAttr: hoverSnap.cellTitleAttr };
await shot(tag + '-hover-cell');

fs.writeFileSync(dir + '/results.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
