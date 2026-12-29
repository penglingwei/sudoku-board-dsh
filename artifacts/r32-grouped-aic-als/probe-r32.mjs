import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.env.PROBE_BASE || 'http://127.0.0.1:8808/';
const tag = process.env.PROBE_TAG || 'after';
const p = await openPage({ url: 'about:blank', port: 18700 + Math.floor(Math.random() * 40), profile: '/tmp/sudoku-work2/chrome-r32p-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const { c, ev, mouse, child } = p;
const shot = async (n) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync('/tmp/sudoku-work2/r32-' + tag + '-' + n + '.png', Buffer.from(r.data, 'base64')); };
const clickAt = async (sel, wait = 350) => { const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2};})()`); if (!r) throw new Error('missing ' + sel); await mouse(r.x, r.y); await sleep(wait); };
const waitFor = async (sel, ms = 18000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; } catch (e) {} await sleep(200); } throw new Error('timeout ' + sel); };
const fresh = async () => { await c.send('Page.navigate', { url: base + '?r=' + Date.now() }); await sleep(2400); await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){}; return true})()`); await c.send('Page.reload', { ignoreCache: true }); await waitFor('[data-web-puzzle-picker]', 22000); await waitFor('figure [data-sb-value]', 18000); await sleep(900); };
const importState = async (obj) => { await clickAt('[data-web-import-open]', 460); await waitFor('[data-web-import-textarea]', 7000); await ev(`(()=>{const ta=document.querySelector('[data-web-import-textarea]'); const setter=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set; setter.call(ta, ${JSON.stringify(JSON.stringify(obj))}); ta.dispatchEvent(new Event('input',{bubbles:true})); return true})()`); await sleep(280); await clickAt('[data-web-import-submit]', 900); await waitFor('figure [data-sb-value]', 12000); await sleep(800); };
const mouseClick = async (sel) => {
  await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(e) e.scrollIntoView({block:'center',behavior:'instant'}); return true})()`);
  await sleep(220);
  const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); return {l:b.left,t:b.top,w:b.width,h:b.height};})()`);
  if (!r) throw new Error('missing ' + sel);
  let pt = [r.l + r.w / 2, r.t + r.h / 2];
  if (sel.startsWith('[data-cell=')) {
    const pts = [[r.l + r.w / 2, r.t + r.h / 2], [r.l + 3, r.t + 3], [r.l + r.w - 3, r.t + 3], [r.l + 3, r.t + r.h - 3], [r.l + r.w - 3, r.t + r.h - 3]];
    for (const [x, y] of pts) { const onCand = await ev(`(()=>{const e=document.elementFromPoint(${x},${y}); return !!(e&&e.closest&&e.closest('[data-sb-candidate-hit]'))})()`); if (!onCand) { pt = [x, y]; break; } }
  }
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt[0], y: pt[1], button: 'none' });
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt[0], y: pt[1], button: 'left', buttons: 1, clickCount: 1 });
  await sleep(30);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt[0], y: pt[1], button: 'left', buttons: 0, clickCount: 1 });
  await sleep(180);
};
const waitToastGone = async () => { const t0 = Date.now(); while (Date.now() - t0 < 9000) { try { if (!(await ev(`!!document.querySelector('.status')`))) return true; } catch (e) {} await sleep(180); } return false; };
const read = () => ev(`(()=>{const f=document.querySelector('figure'); const q=(s)=>f?f.querySelector(s):null; const qa=(s)=>f?[...f.querySelectorAll(s)]:[]; const res=q('[data-sb-tool-result]'); return {activeTab:(q('[data-sb-tool][aria-pressed="true"]')||{}).getAttribute?q('[data-sb-tool][aria-pressed="true"]').getAttribute('data-sb-tool'):'', options:qa('[data-sb-option]').map(e=>e.getAttribute('data-sb-option')), sel:qa('[data-sb-selection-cell]').map(e=>e.getAttribute('data-sb-selection-cell')), notation:qa('[data-sb-als-notation]').length, legend:qa('[data-sb-als-legend-row]').length, note:(q('[data-sb-toolbar-note]')||{}).textContent||'', fb:(q('[data-sb-tag-feedback]')||{}).textContent||'', result:res?res.textContent:'', cands:qa('[data-sb-candidate-hit]').map(e=>e.getAttribute('data-sb-candidate-hit')), blocks:qa('[data-sb-history-block]').map(e=>e.getAttribute('data-sb-history-label'))};})()`);
const out = { base, tag };
const keyV = () => ev(`(()=>{window.dispatchEvent(new KeyboardEvent('keydown',{key:'v',code:'KeyV',bubbles:true,cancelable:true}));return true})()`);
const clearSel = async () => { await ev(`(()=>{window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));return true})()`); await sleep(220); };
const tools = async () => { await clickAt('figure [data-sb-tool="tools"]', 420); await sleep(280); await clickAt('figure [data-sb-option="tool:clear"]', 320); await sleep(260); };

// W: W-Wing selection r1c5(filled)+r3c2+r5c3 on user's 1bb81ed3 state
const wwing = JSON.parse(fs.readFileSync('/tmp/sudoku-r32/web/test/fixtures/r32-wwing-state.json', 'utf8'));
await fresh(); await importState(wwing); await sleep(300); await tools();
for (const c of ['r1c5', 'r3c2', 'r5c3']) await mouseClick(`[data-cell="${c}"]`);
await sleep(280); const wSel = await read();
await clickAt('figure [data-sb-option="family:wings"]', 900);
out.W = await read(); out.W.selBefore = wSel.sel; await shot('W');
await clearSel();

// G: grouped X-Chain + same-digit AIC on a635c6d5 state: select candidates r4c2:9 + r9c5:9
const chain = JSON.parse(fs.readFileSync('/tmp/sudoku-r32/web/test/fixtures/r32-chain-state.json', 'utf8'));
await fresh(); await importState(chain); await sleep(300); await tools(); await waitToastGone();
for (const k of ['r4c2:9', 'r9c5:9']) await mouseClick(`[data-sb-candidate-hit="${k}"]`);
await sleep(300); const gSel = await read();
await clickAt('figure [data-sb-option="family:chains"]', 1000);
out.G = await read(); out.G.selBefore = gSel.sel; out.G.toolCandsBefore = gSel.cands.length; await shot('G');
await clearSel();

// F: ALS incomplete selection (only A group 4 cells) on Mefr ALS fixture
const alsPre = JSON.parse(fs.readFileSync('/tmp/sudoku-r32/web/test/fixtures/r30-als-pre-state.json', 'utf8'));
const knownA = ['r4c1', 'r4c4', 'r4c6', 'r4c8'];
const all16 = ['r4c1', 'r4c4', 'r4c6', 'r4c8', 'r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3', 'r2c1', 'r2c2', 'r2c4', 'r2c7', 'r2c8', 'r2c9'];
await fresh(); await importState(alsPre); await sleep(300); await tools();
for (const c of knownA) await mouseClick(`[data-cell="${c}"]`);
await sleep(280); const fSel = await read();
await clickAt('figure [data-sb-option="family:als"]', 1100);
out.F = await read(); out.F.selBefore = fSel.sel; await shot('F');

// A: ALS full selection 16 cells -> auto infer
await fresh(); await importState(alsPre); await sleep(300); await tools();
for (const c of all16) await mouseClick(`[data-cell="${c}"]`);
await sleep(320); const aSel = await read();
await clickAt('figure [data-sb-option="family:als"]', 1300);
out.A = await read(); out.A.selBefore = aSel.sel; await shot('A');

fs.writeFileSync('/tmp/sudoku-work2/r32-probe-' + tag + '.json', JSON.stringify(out, null, 1));
for (const k of ['W', 'G', 'F', 'A']) console.log('== ' + k, JSON.stringify({ tab: out[k].activeTab, selBefore: out[k].selBefore, opts: out[k].options.slice(0, 5), notation: out[k].notation, legend: out[k].legend, cands: out[k].cands.length, fb: out[k].fb.slice(0, 90), result: out[k].result.slice(0, 180) }));
try { child.kill(); } catch {}
process.exit(0);
