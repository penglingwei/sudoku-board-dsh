// 续二十一 probe（同一脚本跑 Before=线上 R20 `7ca5d568` / After=R21）：
//  A) Selected 不再盖住高亮淡蓝：选中高亮格自身仍 .14 淡蓝 + 蓝框；其他高亮格 .14；无 .24 选中底
//  B) 手机顶栏单行重构：品牌+计时 | 关卡+随机+更多；桌面按钮收进「更多」底部面板；/v2/ 链路一行
//  C) 手机功能键字号：工具 5 键+清空所选 13px/650、3 列×2 行 42px；高亮 XY/清除 13px；数字键 17px
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2], outDir = process.argv[3], tag = process.argv[4] || 'after';
fs.mkdirSync(outDir, { recursive: true });
const probePort = 10000 + Math.floor(Math.random() * 800);
const p = await openPage({ url: 'about:blank', port: probePort, profile: '/tmp/sudoku-work2/chrome-r21-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
const viewport = async (w, h) => { await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 960 }); await sleep(340) };
const nav = async (path = '') => {
  await ev(`(()=>{try{localStorage.clear()}catch(e){};return true})()`);
  await c.send('Page.navigate', { url: base + path + (path.includes('?') ? '&' : '?') + 't=' + Date.now() });
  let ok = false;
  for (let i = 0; i < 80; i += 1) { await sleep(400); try { ok = await ev(`!!document.querySelector('figure [data-cell="r1c1"]') && document.readyState === 'complete'`); } catch { ok = false } if (ok) break }
  if (!ok) throw new Error('board not ready: ' + base + path);
  await sleep(1100);
};
const mouseAt = async (x, y) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await sleep(25); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }) };
const click = async (sel) => { const r = JSON.parse(await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'null'; const b = e.getBoundingClientRect(); return JSON.stringify(b.width && b.height ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null) })()`)); if (!r) throw new Error('missing/zero ' + sel); await mouseAt(r.x, r.y) };
const shot = async (name) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/' + name + '.png', Buffer.from(r.data, 'base64')) };
const read = async () => JSON.parse(JSON.stringify(await ev(`(() => {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const rc = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) } };
  const vis = (e) => { if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).display !== 'none' };
  const cs = (e) => { if (!e) return null; const s = getComputedStyle(e); const b = e.getBoundingClientRect(); return { fs: s.fontSize, fw: s.fontWeight, h: Math.round(b.height), w: Math.round(b.width), sw: e.scrollWidth, cw: e.clientWidth, x: Math.round(b.left), y: Math.round(b.top) } };
  const fills = qa('figure svg [fill]').map((e) => (e.getAttribute('fill') || '').replace(/\\s/g, ''));
  const hl = qa('[data-sb-highlight]').map((e) => ({ cell: e.getAttribute('data-sb-highlight-cell'), fill: e.getAttribute('fill'), kind: e.getAttribute('data-sb-highlight'), digit: e.getAttribute('data-sb-highlight-digit') }));
  const sel = qa('[data-sb-selection]').map((e) => ({ cell: e.getAttribute('data-sb-selection-cell'), fill: e.getAttribute('fill'), stroke: e.getAttribute('stroke') }));
  const o = q('[data-sb-selection-outline]');
  const hdr = q('.app-header'), brand = q('.brand'), timer = q('[data-web-timer]'), level = q('[data-web-puzzle-picker]'), rnd = q('[data-web-random-mobile]'), more = q('[data-web-more-open]');
  const hiddenBtns = ['changelog-link', 'help-open', 'export-open', 'state-export-open', 'import-open', 'deploy-prompt-open'].map((c) => ({ c, vis: vis(q('.controls .' + c)) })); hiddenBtns.push({ c: 'gh-link', vis: vis(q('.controls .gh-link')) });
  const men = q('[data-web-more-menu]');
  const items = men ? qa('[data-web-more-item]', men).map((e) => ({ k: e.getAttribute('data-web-more-item'), t: e.innerText.replace(/\\s+/g, ' ').trim().slice(0, 18), ...rc(e), sw: e.scrollWidth, cw: e.clientWidth })) : [];
  const opts = qa('figure [data-sb-options] > button').map((e) => ({ t: e.textContent.trim(), ...cs(e) }));
  return {
    path: location.pathname, vw: innerWidth, vh: innerHeight, scrollW: document.documentElement.scrollWidth,
    hdr: rc(hdr), brand: rc(brand), timer: timer ? { ...rc(timer), row: (timer.closest('[data-web-timer-row]') || {}).getAttribute && timer.closest('[data-web-timer-row]').getAttribute('data-web-timer-row') } : null,
    level: rc(level), levelText: level ? level.innerText.replace(/\\s+/g, '') : '', rnd: rc(rnd), more: rc(more), hiddenBtns,
    timerInHeader: !!(hdr && timer && hdr.contains(timer)),
    board: rc(q('figure [data-sb-web-left]')), bar: rc(q('[data-web-board-bar]')), chain: rc(q('.chain-bar')),
    moreOpen: !!men, moreRect: rc(men), moreItems: items, moreFocused: !!men && document.activeElement === men, hdrInert: !!(hdr && hdr.hasAttribute('inert')),
    sel, outline: o ? { fill: o.getAttribute('fill'), stroke: o.getAttribute('stroke'), w: o.getAttribute('stroke-width') } : null,
    hl, wash24: fills.filter((f) => f === 'rgba(11,79,189,.24)').length, pale14: fills.filter((f) => f === 'rgba(11,79,189,.14)').length,
    optMode: q('figure [data-sb-options]') ? q('figure [data-sb-options]').getAttribute('data-sb-options-mode') : '', opts,
    optRows: [...new Set(opts.map((x) => x.y))].length, optCols: [...new Set(opts.map((x) => x.x))].length,
    tabs: qa('figure [data-sb-tool]').map((e) => e.getAttribute('data-sb-tool') + (e.getAttribute('aria-pressed') === 'true' ? '*' : '')),
    values: qa('figure [data-sb-value]').length, cands: qa('figure [data-sb-candidate]').length,
  };
})()`)));

const out = { tag, base, at: new Date().toISOString() };
// ---------- Desktop 1280: selected + highlight bug ----------
await viewport(1280, 900); await nav('');
await click('figure [data-cell="r1c4"]'); await sleep(320); await shot('d-v1-hl');
out.dHl = await read();

// ---------- Mobile 390x844 V1 fresh + selected highlight ----------
await viewport(390, 844); await nav(''); await shot('m390-v1');
out.m390V1 = await read();
await click('figure [data-cell="r1c4"]'); await sleep(320); await shot('m390-v1-hl');
out.m390Hl = await read();
// more menu (after only; before has no button)
out.m390More = null;
const hasMore = await ev(`!!document.querySelector('[data-web-more-open]')`);
if (hasMore) { await click('[data-web-more-open]'); await sleep(480); await shot('m390-v1-more'); out.m390More = await read(); await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(320) }

// ---------- Mobile 390x844 /v2/ fresh + tools tab ----------
await nav('v2/'); await shot('m390-v2');
out.m390V2 = await read();
await click('figure [data-sb-tool="tools"]'); await sleep(420); await shot('m390-v2-tools');
out.m390V2Tools = await read();

// ---------- Mobile 360x800 V1 ----------
await viewport(360, 800); await nav(''); await shot('m360-v1');
out.m360V1 = await read();

// ---------- Mobile 320x568 V1 + /v2/ ----------
await viewport(320, 568); await nav(''); await shot('m320-v1');
out.m320V1 = await read();
await nav('v2/'); await shot('m320-v2');
out.m320V2 = await read();

// ---------- Tablet 768 (should stay on the existing layout) ----------
await viewport(768, 1024); await nav(''); await shot('t768-v1');
out.t768V1 = await read();

out.ok = true;
fs.writeFileSync(outDir + '/results.json', JSON.stringify(out, null, 2));
const f = (d) => d ? [d.hdr && d.hdr.h, d.timer && [d.timer.l, d.timer.r], d.rnd && d.rnd.w, d.more && d.more.w, d.board && d.board.t, d.pale14].join('/') : 'null';
console.log('probe-r21', tag, '| dHl sel', JSON.stringify(out.dHl.sel), 'hl', out.dHl.hl.map((x) => x.cell + ':' + x.fill).join(','), 'pale14', out.dHl.pale14, '| m390v1', f(out.m390V1), '| v2', f(out.m390V2), '| 320', f(out.m320V1), '| 360', f(out.m360V1), '| menu', out.m390More && out.m390More.moreItems.length);
try { p.ws.close(); p.child.kill('SIGKILL') } catch {}
process.exit(0);
