// 续二十二 Before/After probe（同一脚本跑 Before=线上 R21 `e22c9efd5385` / After=R22 本地）：
// A 手机顶栏+计时胶囊圆形图标按钮（暂停/继续）  B 手机 逻辑页（6 键+清空/3×3/默认多选）  C 剩余（宫/行列）
// D 多选格+宽容匹配（3 格 Y-wing）  E 图标统一（左上/ favicon / apple-touch / manifest）
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2], outDir = process.argv[3], tag = process.argv[4] || 'after';
fs.mkdirSync(outDir, { recursive: true });
const port = 13600 + Math.floor(Math.random() * 300);
const p = await openPage({ url: 'about:blank', port, profile: '/tmp/sudoku-work2/chrome-r22-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const { c, ev, clickSel, waitBoard } = p;
const viewport = async (w, h) => { await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 960 }); await sleep(320); };
const nav = async (path = '') => {
  await ev(`(()=>{try{localStorage.clear()}catch(e){};return true})()`);
  await c.send('Page.navigate', { url: base + path + (path.includes('?') ? '&' : '?') + 't=' + Date.now() });
  await sleep(2200); await waitBoard(); await sleep(700);
};
const shot = async (name) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/' + name + '.png', Buffer.from(r.data, 'base64')); };
const rectOf = async (sel) => await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.left,y:b.top,w:b.width,h:b.height,l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),h2:Math.round(b.height),w2:Math.round(b.width)}})()`);
// click an empty cell at a candidate-free point (center, then corners/edges)
const clickCellSafe = async (cell) => {
  const r = await rectOf(`[data-cell="${cell}"]`); if (!r) throw new Error('no cell ' + cell);
  const pts = [[r.x + r.w / 2, r.y + r.h / 2], [r.x + 3, r.y + 3], [r.x + r.w - 3, r.y + 3], [r.x + 3, r.y + r.h - 3], [r.x + r.w - 3, r.y + r.h - 3], [r.x + r.w / 2, r.y + 3], [r.x + r.w / 2, r.y + r.h - 3], [r.x + 3, r.y + r.h / 2], [r.x + r.w - 3, r.y + r.h / 2]];
  let pick = pts[0];
  for (const [x, y] of pts) { const onCand = await ev(`(()=>{const e=document.elementFromPoint(${x},${y}); return !!(e&&e.closest&&e.closest('[data-sb-candidate-hit]'))})()`); if (!onCand) { pick = [x, y]; break } }
  await p.mouse(pick[0], pick[1]); await sleep(170);
};
const clickAt = async (sel, x, y) => { const r = await rectOf(sel); if (!r) throw new Error('missing ' + sel); await p.mouse(x === undefined ? r.x + r.w / 2 : r.x + x, y === undefined ? r.y + r.h / 2 : r.y + y); await sleep(260); };
const read = async () => await ev(`(() => {
  const q=(s,r=document)=>r.querySelector(s), qa=(s,r=document)=>[...r.querySelectorAll(s)];
  const rc=(e)=>{ if(!e) return null; const b=e.getBoundingClientRect(); return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height)} };
  const timer=q('[data-web-timer]'), bar=timer?timer.getBoundingClientRect():null, tog=q('[data-web-timer-toggle]'), tb=tog?tog.getBoundingClientRect():null, tcs=tog?getComputedStyle(tog):null, tsvg=tog?tog.querySelector('svg'):null, tl=tog?tog.querySelector('.timer-toggle-label'):null;
  const res=q('[data-sb-tool-result]');
  const optBtns=qa('figure [data-sb-options] > button');
  const oRects=optBtns.map((e)=>{const b=e.getBoundingClientRect(); return {t:e.textContent.trim(), x:Math.round(b.left), y:Math.round(b.top), w:Math.round(b.width), h:Math.round(b.height)}});
  const meta={ apple:[...qa('link[rel="apple-touch-icon"]')].map(e=>({sizes:e.getAttribute('sizes'), href:e.getAttribute('href')})), icons:[...qa('link[rel="icon"]')].map(e=>({sizes:e.getAttribute('sizes'), href:e.getAttribute('href')})), manifest:q('link[rel="manifest"]')?.getAttribute('href'), brand:q('.brand-mark')?.getAttribute('src') };
  return {
    path:location.pathname, vw:innerWidth, sw:document.documentElement.scrollWidth,
    hdr:rc(q('.app-header')), board:rc(q('figure [data-sb-web-left]')), more:rc(q('[data-web-more-open]')), rnd:!!q('[data-web-random-mobile]'), randomBtn:!!q('[data-web-random]'),
    timer: timer ? { bar:rc(timer), barRadius:getComputedStyle(timer).borderRadius, paused:timer.getAttribute('data-web-timer-paused')==='true', text:timer.textContent.replace(/\\s+/g,' ').trim(), toggle: tb?{w:Math.round(tb.width),h:Math.round(tb.height),radius:tcs.borderRadius,inside:tb.left>=bar.left-1&&tb.right<=bar.right+1&&tb.top>=bar.top-1&&tb.bottom<=bar.bottom+1,gapRight:Math.round(bar.right-tb.right),svg:!!tsvg,svgKids:tsvg?[...tsvg.children].map(n=>n.tagName.toLowerCase()).join(','):'',labelW:tl?Math.round(tl.getBoundingClientRect().width):-1,labelText:tog.textContent.trim(),aria:tog.getAttribute('aria-label'),title:tog.getAttribute('title')}:null } : null,
    tabs: qa('[data-sb-tool]').map(e=>e.getAttribute('data-sb-tool')+(e.getAttribute('aria-pressed')==='true'?'*':'')),
    tabsText: qa('[data-sb-tool]').map(e=>e.textContent.trim().replace(/\\s+/g,'')),
    fams: qa('figure [data-sb-logic-family]').map(e=>e.getAttribute('data-sb-logic-family')),
    famLabels: qa('figure [data-sb-logic-family]').map(e=>e.textContent.trim()),
    opts: optBtns.map(e=>e.getAttribute('data-sb-option')+(e.disabled?':dis':'')),
    optLayout: { rows:[...new Set(oRects.map(b=>b.y))].length, cols:[...new Set(oRects.map(b=>b.x))].length, rects:oRects },
    multi: q('[data-sb-multi-toggle]')?.getAttribute('aria-pressed'),
    sel: q('[data-sb-selected]')?.textContent||'', note: q('[data-sb-toolbar-note]')?.textContent||'',
    result: res?{status:res.getAttribute('data-sb-tool-status'),label:res.getAttribute('data-sb-tool-label'),matched:res.getAttribute('data-sb-tool-matched'),elim:res.getAttribute('data-sb-tool-elim'),text:res.innerText.replace(/\\s+/g,' ').slice(0,220)}:null,
    cands: qa('[data-sb-candidate-hit]').length, meta,
    iconDims: qa('link[rel="apple-touch-icon"]').map(e=>e.getAttribute('sizes')).filter(Boolean),
  };
})()`);
const results = { tag, base, generatedAt: new Date().toISOString() };

// ---------- A. mobile 390×844 topbar + timer pill + circular icon toggle ----------
await viewport(390, 844); await nav('v2/');
let d = await read(); results.mobileTop = { hdr: d.hdr, board: d.board, more: d.more, rnd: d.rnd, timer: d.timer, sel: d.sel, tabs: d.tabs, tabsText: d.tabsText };
await shot('m390-top');
await clickSel('[data-web-timer-toggle]'); await sleep(420);
d = await read(); results.mobilePaused = { paused: d.timer.paused, toggle: d.timer.toggle, text: d.timer.text, timerBar: d.timer.bar };
await shot('m390-paused');
await clickSel('[data-web-timer-toggle]'); await sleep(320);

// ---------- B. mobile 逻辑 tab ----------
d = await read(); results.mobileTools = { fams: d.fams, famLabels: d.famLabels, opts: d.opts, optLayout: { rows: d.optLayout.rows, cols: d.optLayout.cols, rects: d.optLayout.rects }, multi: d.multi, sel: d.sel, note: d.note };
await shot('m390-tools');

// ---------- E. icons / manifest ----------
results.icons = { ...d.meta, manifestJson: await ev(`fetch('./site.webmanifest').then((r)=>r.text()).then((t)=>{ try { return JSON.parse(t).icons.map((i)=>i.src+' '+i.sizes+' '+i.purpose) } catch(e){ return [] } })`) };
results.iconProbe = await ev(`(async () => { const out=[]; for (const u of ['./icons/favicon.svg', './icons/apple-touch-icon-180-v9.png', './icons/apple-touch-icon-180-v8.png', './icons/icon-512-v9.png', './icons/icon-maskable-512-v9.png']) { try { const r=await fetch(u, {cache:'no-store'}); if (!r.ok) { out.push({u, ok:false, status:r.status}); continue } const b=await r.blob(); let dims=null; if (b.type==='image/png') { const bmp=await createImageBitmap(b); dims={w:bmp.width,h:bmp.height}; bmp.close?.(); } out.push({u, ok:true, bytes:b.size, type:b.type, dims}); } catch(e){ out.push({u, err:String(e)}) } } return out })()`);

// ---------- C. desktop /v2/ → picker Nx25: 剩余（宫剩余 / 行列剩余） ----------
const choosePuzzle = async (id) => { await clickSel('[data-web-puzzle-picker]'); await sleep(480); await clickSel(`[data-puzzle-id="${id}"]`); await sleep(950); await waitBoard(); await sleep(350); };
await viewport(1280, 900); await nav('v2/'); await choosePuzzle('Nx25');
await clickSel('figure [data-sb-tool="candidate"]'); await sleep(250); await clickSel('figure [data-sb-option="candidate:fillAll"]'); await sleep(1000); await clickSel('figure [data-sb-tool="tools"]'); await sleep(450);
await clickCellSafe('r4c7'); await clickCellSafe('r4c8'); await sleep(180);
let selBefore = await read(); results.desktopRemainder = { sel: selBefore.sel, beforeHasRemainders: selBefore.fams.includes('remainders') };
if (selBefore.fams.includes('remainders')) {
  await clickSel('figure [data-sb-option="family:remainders"]'); await sleep(650);
  d = await read(); results.desktopRemainder.box = { result: d.result, sel: d.sel };
  await shot('d-remainder-box');
  await clickSel('[data-sb-undo]'); await sleep(650);
  await clickCellSafe('r3c1'); await clickCellSafe('r3c2'); await sleep(180);
  await clickSel('figure [data-sb-option="family:remainders"]'); await sleep(650);
  d = await read(); results.desktopRemainder.line = { result: d.result, sel: d.sel };
  await shot('d-remainder-line');
  await clickSel('[data-sb-undo]'); await sleep(600);
} else {
  await shot('d-remainder-before');
}

// ---------- D. desktop /v2/ → picker Nx34: 多选 3 格（Y-wing r2c5/r2c2/r3c4）→ 翼 ----------
await nav('v2/'); await choosePuzzle('Nx34');
await clickSel('figure [data-sb-tool="candidate"]'); await sleep(250); await clickSel('figure [data-sb-option="candidate:fillAll"]'); await sleep(1000); await clickSel('figure [data-sb-tool="tools"]'); await sleep(450);
await clickCellSafe('r2c5'); await clickCellSafe('r2c2'); await clickCellSafe('r3c4'); await sleep(200);
d = await read(); results.desktopYwing = { sel: d.sel, multi: d.multi };
await clickSel('figure [data-sb-option="family:wings"]'); await sleep(750);
d = await read(); results.desktopYwing.result = d.result; results.desktopYwing.selAfter = d.sel;
await shot('d-ywing-3cells');

fs.writeFileSync(outDir + '/results.json', JSON.stringify(results, null, 2) + '\n');
console.log(JSON.stringify({ tag, mobileTop: results.mobileTop, mobileToolsFams: results.mobileTools.fams, optLayout: { rows: results.mobileTools.optLayout.rows, cols: results.mobileTools.optLayout.cols }, timerToggle: results.mobileTop.timer && results.mobileTop.timer.toggle, paused: results.mobilePaused, desktopRemainder: results.desktopRemainder, desktopYwing: results.desktopYwing, icons: { brand: results.icons.brand, apple: results.icons.apple, manifest: results.icons.manifestJson }, iconProbe: results.iconProbe }, null, 1));
p.child.kill(); process.exit(0);
