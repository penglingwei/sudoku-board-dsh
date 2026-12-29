// 续二十五 Before/After probe: 唯一解 family (UR/BUG+1) + 3×3 tools grid + compact hit chip
// Before = 线上续二十四 c0e5dc48047b；After = 本地续二十五
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => a.startsWith('--') ? [a.slice(2), arr[i + 1] || '1'] : null).filter(Boolean));
const base = args.base; const out = args.out; const tag = args.tag || 'run';
const port = 16000 + Math.floor(Math.random() * 90);
fs.mkdirSync(out, { recursive: true });
const root = base.replace(/\/?$/, '/');
const version = await (await fetch(root + 'version.json', { cache: 'no-store' })).json().catch(() => null);
const results = { tag, base, at: new Date().toISOString(), version: version && version.version, cases: {} };
const page = await openPage({ url: 'about:blank', port, profile: '/tmp/sudoku-work2/chrome-r25-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const { c, ev, mouse, rect, clickCell, child } = page;
const generic = (cell) => `(()=>{ const q=(s)=>document.querySelector(s); const R=(e)=>{ if(!e) return null; const r=e.getBoundingClientRect(); return {t:Math.round(r.top),b:Math.round(r.bottom),l:Math.round(r.left),r:Math.round(r.right),w:Math.round(r.width),h:Math.round(r.height)} }; const cands=(cell)=>[...document.querySelectorAll('figure [data-sb-candidate^="'+cell+':"]')].map(e=>e.getAttribute('data-sb-candidate').split(':')[1]).sort().join(''); const mini=q('figure [data-sb-logic-hit-mini]'); const resEl=q('figure [data-sb-logic-result]'); const opts=q('figure [data-sb-options]'); return { sel:q('figure [data-sb-selected]')?.textContent||'', fb:q('[data-sb-tag-feedback]')?.textContent||'', res:(resEl?.textContent||'').slice(0,1200), resStatus:resEl?resEl.getAttribute('data-sb-tool-status'):'', resLabel:resEl?resEl.getAttribute('data-sb-tool-label'):'', resMatched:resEl?resEl.getAttribute('data-sb-tool-matched'):'', hist:[...document.querySelectorAll('[data-sb-history-block]')].map(e=>e.textContent.replace(/\\s+/g,' ').trim()).join(' || '), cands:${JSON.stringify(cell)}+'='+cands(${JSON.stringify(cell)}), allCands:Object.fromEntries([...new Set([...document.querySelectorAll('figure [data-sb-candidate]')].map(e=>e.getAttribute('data-sb-candidate').split(':')[0]))].map(c=>[c,cands(c)])), uniqueBtn:!!q('figure [data-sb-logic-family="unique"]'), fams:[...document.querySelectorAll('figure [data-sb-logic-family]')].map(e=>e.getAttribute('data-sb-logic-family')), mini:mini?{text:mini.textContent.trim(),status:mini.getAttribute('data-sb-logic-hit-status'),names:mini.getAttribute('data-sb-logic-hit-names'),role:mini.getAttribute('role'),rect:R(mini)}:null, clear:(()=>{const e=q('figure [data-sb-option="tool:clear"]'); return e?R(e):null})(), resRect:resEl?R(resEl):null, optsRect:opts?R(opts):null, scrollY:Math.round(scrollY), vh:innerHeight, vw:innerWidth, scrollW:document.documentElement.scrollWidth } })()`;
const read = (cell) => ev(generic(cell));

// ---------- U: 唯一解 · 唯一矩形（真实 Nx56 中盘：36 已填，r4c6/r4c8/r5c6/r5c8 = UR1） ----------
const urState = JSON.parse(fs.readFileSync('/tmp/sudoku-work2/unique-real-state.json', 'utf8')).state;
{
  const editor = { values: urState.values, candidates: urState.candidates };
  const init = `(()=>{ const ls=window.localStorage; ls.clear(); ls.setItem('sudoku-board-web:state:v1', JSON.stringify({v:1,activeId:'Nx56'})); ls.setItem('sudoku-board:edit:v1:web:Nx56:web:0060db5a', JSON.stringify({v:3,base:'0060db5a',editor:${JSON.stringify(editor)},savedAt:Date.now()})); return true })()`;
  const { identifier } = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  await c.send('Page.navigate', { url: root + 'v2/?r25u=' + Date.now() });
  await sleep(2600);
  for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('figure [data-sb-logic-family="chains"]')`)) break; await sleep(250); }
  await sleep(500);
  for (const cell of ['r4c6', 'r4c8', 'r5c6', 'r5c8']) { await clickCell(cell, { corner: true }); await sleep(300); }
  const sel = await ev(`document.querySelector('figure [data-sb-selected]')?.textContent||''`);
  const hasBtn = await ev(`!!document.querySelector('figure [data-sb-logic-family="unique"]')`);
  if (hasBtn) { const r = await rect('figure [data-sb-logic-family="unique"]'); await mouse(r.cx, r.cy); await sleep(1000); }
  const d = await read('r4c6');
  const shot = await c.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${out}/U-${tag}.png`, Buffer.from(shot.data, 'base64'));
  results.cases.U = { note: '唯一解：Nx56 中盘 UR1（r4c6/r4c8/r5c6/r5c8），选 4 角 → 唯一解', sel, clicked: hasBtn, ...d };
  console.log('U | uniqueBtn:', d.uniqueBtn, '| sel:', sel, '| fb:', d.fb.replace(/\n/g, ' ').slice(0, 110), '| r4c6:', d.cands);
  await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
}

// ---------- M: 390×844 — 3×3 逻辑键（7 键 + 清空所选 + 极简命中标签）；Nx25 全标 → r3c1:9 + r6c3:9 → 数链 = X链、摩天楼 ----------
{
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(`(()=>{try{localStorage.clear()}catch(e){}; return true})()`);
  await c.send('Page.navigate', { url: root + 'v2/?r25m=' + Date.now() });
  await sleep(2600);
  for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('figure [data-sb-logic-family="chains"]')`)) break; await sleep(250); }
  await sleep(500);
  const clickAt = async (sel) => { const r = await rect(sel); if (!r) return false; await mouse(r.cx, r.cy); await sleep(320); return true; };
  await clickAt('figure [data-sb-tool="candidate"]');
  await clickAt('figure [data-sb-option="candidate:fillAll"]'); await sleep(900);
  await clickAt('figure [data-sb-tool="tools"]'); await sleep(350);
  await clickAt('figure [data-sb-candidate-hit="r3c1:9"]');
  await clickAt('figure [data-sb-candidate-hit="r6c3:9"]');
  // 先点 唯一解（Nx25 全标无 UR/BUG+1 → 期望 miss/elsewhere，不改盘），再点 数链（hit）
  const hasUnique = await ev(`!!document.querySelector('figure [data-sb-logic-family="unique"]')`);
  let uniqueRes = null;
  if (hasUnique) {
    await clickAt('figure [data-sb-logic-family="unique"]'); await sleep(800);
    const u = await read('r3c1');
    uniqueRes = { label: u.resLabel, status: u.resStatus, fb: u.fb, hist: u.hist, candsR3c1: u.cands };
    await sleep(250);
  }
  await clickAt('figure [data-sb-option="family:chains"]'); await sleep(900);
  const d = await read('r3c1');
  const shot = await c.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${out}/M-${tag}.png`, Buffer.from(shot.data, 'base64'));
  let afterClick = null;
  if (d.mini && d.mini.role === 'button') {
    const r = await rect('figure [data-sb-logic-hit-mini]');
    await mouse(r.cx, r.cy); await sleep(1100);
    afterClick = await read('r3c1');
    const shot2 = await c.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${out}/M-after-click-${tag}.png`, Buffer.from(shot2.data, 'base64'));
  }
  results.cases.M = { note: '390×844：逻辑键 3×3（7 键+清空+策略标签）；Nx25 全标 → r3c1:9+r6c3:9 → 唯一解(先) + 数链= X链、摩天楼', uniqueRes, ...d, afterClick };
  console.log('M | fams:', d.fams.join(','), '| uniqueBtn:', d.uniqueBtn, '| unique miss:', JSON.stringify(uniqueRes && {label: uniqueRes.label, status: uniqueRes.status}), '| mini:', JSON.stringify(d.mini && {text: d.mini.text, rect: d.mini.rect}), '| clear:', JSON.stringify(d.clear), '| res:', JSON.stringify(d.resRect), '| scrollY:', d.scrollY, afterClick ? '→ ' + afterClick.scrollY + ' res ' + JSON.stringify(afterClick.resRect) : '');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
}
fs.writeFileSync(`${out}/results-${tag}.json`, JSON.stringify(results, null, 1));
console.log('saved', `${out}/results-${tag}.json`, 'version', results.version);
try { child.kill(); } catch {}
process.exit(0);
