// 续二十 probe（同一脚本跑 Before=线上 R19 / After=R20 本地或线上）：
//  A) 页签：ALS 一级页签去掉、工具页签到原来 ALS 的位置（最后，F）；ALS 在工具键里
//  B) 计时器：电脑端在右栏工具条上方；手机端卡在左上角图标下面
//  C) Selected：只蓝边框、无淡蓝底；淡蓝底仍用于高亮
//  D) 工具：先选候选数再判定（未选点鱼/数对只提示先选；不圈 pattern 框）；选对组合才命中
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2], outDir = process.argv[3], tag = process.argv[4] || 'after';
fs.mkdirSync(outDir, { recursive: true });
const probePort = 10000 + Math.floor(Math.random() * 800);
const p = await openPage({ url: 'about:blank', port: probePort, profile: '/tmp/sudoku-work2/chrome-r20-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
const viewport = async (w, h) => { await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 960 }); await sleep(320) };
const nav = async (path = '') => {
  await ev(`(()=>{try{localStorage.clear()}catch(e){};return true})()`);
  await c.send('Page.navigate', { url: base + path + (path.includes('?') ? '&' : '?') + 't=' + Date.now() });
  let ok = false;
  for (let i = 0; i < 80; i += 1) { await sleep(400); try { ok = await ev(`!!document.querySelector('figure [data-cell="r1c1"]') && document.readyState === 'complete'`); } catch { ok = false } if (ok) break }
  await sleep(1100);
};
const rect = async (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; let b = e.getBoundingClientRect(); if (!b.width || !b.height) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; })()`);
const mouseAt = async (x, y) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await sleep(25); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(35); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(120) };
const click = async (sel) => { const r = await rect(sel); if (!r) throw new Error('missing/zero ' + sel); await mouseAt(r.cx, r.cy) };
const shot = async (name) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/' + name + '.png', Buffer.from(r.data, 'base64')) };
const read = async () => JSON.parse(JSON.stringify(await ev(`(() => {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const vis = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
  const res = q('figure [data-sb-tool-result]');
  const t = q('[data-web-timer]'), row = t ? t.closest('[data-web-timer-row]') : null;
  const tb = q('figure [data-sb-toolbar]'), right = q('figure [data-sb-web-right]'), brand = q('.brand'), ctrl = q('.controls'), hdr = q('.app-header');
  const rct = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
  const fills = qa('figure svg [fill]').map((e) => (e.getAttribute('fill') || '').replace(/\\s/g, ''));
  const selRects = qa('[data-sb-selection]').map((e) => ({ cell: e.getAttribute('data-sb-selection-cell'), fill: e.getAttribute('fill'), stroke: e.getAttribute('stroke') }));
  const outline = q('[data-sb-selection-outline]');
  const hl = qa('[data-sb-highlight]').map((e) => ({ cell: e.getAttribute('data-sb-highlight-cell'), fill: e.getAttribute('fill') }));
  return {
    path: location.pathname,
    tabs: qa('figure [data-sb-tool]').map((e) => e.getAttribute('data-sb-tool') + (e.getAttribute('aria-pressed') === 'true' ? '*' : '') + ':' + ((e.querySelector('[data-sb-tool-key]') || {}).textContent || '')),
    mode: q('figure [data-sb-options]') ? q('figure [data-sb-options]').getAttribute('data-sb-options-mode') : '',
    opts: qa('figure [data-sb-option]').map((e) => e.getAttribute('data-sb-option') + (e.disabled ? ':dis' : '')),
    optLabels: qa('figure [data-sb-option]').map((e) => e.textContent.trim()),
    fams: qa('figure [data-sb-logic-family]').map((e) => e.getAttribute('data-sb-logic-family')),
    selectedText: (q('figure [data-sb-selected]') || {}).textContent || '',
    pairs: qa('figure [data-sb-two-preset]').map((b) => ({ label: (b.querySelector('span') || {}).textContent || '', sw: [...b.querySelectorAll('span')].filter((x) => getComputedStyle(x).width === '12px').map((x) => getComputedStyle(x).backgroundColor), pressed: b.getAttribute('aria-pressed') })),
    strategy: (q('figure [data-sb-tool-strategy]') || {}).textContent || '', famTag: (q('figure [data-sb-tool-family]') || {}).textContent || '',
    note: (q('figure [data-sb-toolbar-note]') || {}).textContent || '',
    result: res ? { status: res.getAttribute('data-sb-tool-status'), label: res.getAttribute('data-sb-tool-label'), matched: res.getAttribute('data-sb-tool-matched'), elim: res.getAttribute('data-sb-tool-elim'), text: (q('figure [data-sb-tool-text]') || {}).textContent || '' } : null,
    blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
    toolCands: qa('figure [data-sb-tool-cand]').map((e) => e.getAttribute('data-sb-tool-cand')),
    pat: qa('figure [data-sb-tool-pattern-cell]').length,
    values: qa('figure [data-sb-value]').length, cands: qa('figure [data-sb-candidate]').length,
    selRects, outline: outline ? { fill: outline.getAttribute('fill'), stroke: outline.getAttribute('stroke'), w: outline.getAttribute('stroke-width') } : null,
    wash24: fills.filter((f) => f === 'rgba(11,79,189,.24)').length, pale14: fills.filter((f) => f === 'rgba(11,79,189,.14)').length, hl,
    timer: t ? { ...vis(t), row: row ? row.getAttribute('data-web-timer-row') : null, rowRect: rct(row), inRight: !!(right && right.contains(t)), inHeader: !!(hdr && hdr.contains(t)), tbTop: tb ? Math.round(tb.getBoundingClientRect().top) : null, brandRect: rct(brand), ctrlRect: rct(ctrl), hdrRect: rct(hdr), barAbsent: !q('[data-web-board-bar]'), paused: t.getAttribute('data-web-timer-paused') === 'true' } : null,
    board: rct(q('figure [data-sb-web-left]')), rightRect: rct(right),
    fb: (q('figure [data-sb-tag-feedback]') || {}).textContent || '',
    scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
  };
})()`)));
const out = { tag, base, at: new Date().toISOString() };
const selKey = async (key) => { await click('figure [data-sb-candidate-hit="' + key + '"]'); await sleep(120) };

// ---------- Desktop 1280×900 V1 ----------
await viewport(1280, 900); await nav('');
out.dV1 = await read();
await click('figure [data-cell="r5c5"]'); await sleep(260); await shot('d-v1-sel');
out.dV1Sel = await read();
await click('figure [data-cell="r1c4"]'); await sleep(300); await shot('d-v1-hl');
out.dV1Hl = await read();
// 双色 tab: 4 preset pairs (before: old colours; after: 夜航蓝/亮黄 · 深绿/亮绿 · 紫/亮粉 · 中国红/晴空蓝)
await click('figure [data-sb-tool="two"]'); await sleep(340); await shot('d-v1-two');
out.dV1Two = await read();
// tools tab (before: first G; after: last F) → click 鱼 without any selected candidate
await click('figure [data-sb-tool="tools"]'); await sleep(340); await shot('d-v1-tools');
out.dV1Tools = await read();
await click('figure [data-sb-option="family:fish"]'); await sleep(760); await shot('d-v1-fish');
out.dV1Fish = await read();
await click('figure [data-sb-option="family:als"]'); await sleep(520); await shot('d-v1-als');
out.dV1Als = await read();

// ---------- Desktop 1280×900 /v2/ ----------
await nav('v2/'); out.dV2 = await read(); await shot('d-v2');
await click('figure [data-sb-option="family="]').catch(() => {});
await click('figure [data-sb-option="family:fish"]'); await sleep(760); await shot('d-v2-fish');
out.dV2Fish = await read();
// fill all candidates, select the naked-pair cells r6c6:5 + r8c6:6, run 数对
await click('figure [data-sb-tool="digit"]'); await sleep(120);
await click('figure [data-sb-tool="candidate"]'); await sleep(260);
await click('figure [data-sb-option="candidate:fillAll"]'); await sleep(1000);
out.dV2Filled = await read();
await click('figure [data-sb-tool="tools"]'); await sleep(300);
await selKey('r6c6:5'); await selKey('r8c6:6');
out.dV2Sel = await read();
await click('figure [data-sb-option="family:subsets"]'); await sleep(820); await shot('d-v2-subset');
out.dV2Subset = await read();

// ---------- Mobile 390×844 V1 + /v2/ ----------
await viewport(390, 844); await nav('');
await click('figure [data-cell="r5c5"]'); await sleep(280); await shot('m-v1');
out.mV1 = await read();
await nav('v2/'); await shot('m-v2');
out.mV2 = await read();

// ---------- Tablet 768×1024 V1 ----------
await viewport(768, 1024); await nav(''); await shot('t-v1');
out.tV1 = await read();
out.ok = true;
fs.writeFileSync(outDir + '/results.json', JSON.stringify(out, null, 2));
console.log('probe-r20', tag, '→', outDir, '| V1 tabs', (out.dV1.tabs || []).join(' '), '| V2 tabs', (out.dV2.tabs || []).join(' '));
try { p.ws.close(); p.child.kill('SIGKILL') } catch {}
process.exit(0);
