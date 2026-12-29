// 续二十六 Before/After：Nx57 带鳍三剑鱼（用户 10:46 盘 3166aabc）—— 选 7 个鱼格（漏鳍 r4c2）+ r6c9 → 点「鱼」
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => a.startsWith('--') ? [a.slice(2), arr[i + 1] || '1'] : null).filter(Boolean));
const base = args.base; const out = args.out; const tag = args.tag || 'run';
fs.mkdirSync(out, { recursive: true });
const root = base.replace(/\/?$/, '/');
const ver = await (await fetch(root + 'version.json', { cache: 'no-store' })).json().catch(() => ({}));
const st = JSON.parse(fs.readFileSync('/tmp/sudoku-work2/nx57-bug-state.json', 'utf8'));
const givens = st.givens; const values = {}; const fresh = {};
for (const [c, d] of Object.entries(st.values)) { values[c] = d; if (!(c in givens)) fresh[c] = true; }
const editor = { values, fresh, candidates: st.candidates, fills: new Array(81).fill(''), borders: [], links: [], candColors: st.candColors, twoNets: st.twoNets, als: [], assumptions: [], variant: 'classic' };
const sel = st.selection;
const p = await openPage({ url: 'about:blank', port: 16600 + Math.floor(Math.random() * 80), profile: '/tmp/sudoku-work2/chrome-r26-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const { c, ev, mouse, child } = p;
const init = `(()=>{ const ls=window.localStorage; ls.clear(); ls.setItem('sudoku-board-web:state:v1', JSON.stringify({v:1,activeId:'Nx57'})); ls.setItem('sudoku-board:edit:v1:web:Nx57:web:baac7b77', JSON.stringify({v:3,base:'baac7b77',editor:${JSON.stringify(editor)},savedAt:Date.now()})); ls.setItem('sudoku-board:edit-ui:v1:web:Nx57:web:baac7b77', JSON.stringify({v:1,base:'baac7b77',selection:${JSON.stringify(sel)},multi:true,savedAt:Date.now()})); return true })()`;
const { identifier } = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
await c.send('Page.navigate', { url: root + 'v2/?r26=' + Date.now() }); await sleep(2700);
for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('figure [data-sb-logic-family="fish"]')`)) break; await sleep(250); }
await sleep(500);
const beforeSel = await ev(`document.querySelector('figure [data-sb-selected]')?.textContent||''`);
const r = await ev(`(()=>{const e=document.querySelector('figure [data-sb-logic-family="fish"]'); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
await mouse(r.x, r.y); await sleep(1200);
const d = await ev(`(()=>{ const q=(s)=>document.querySelector(s); const res=q('figure [data-sb-logic-result]'); const fb=q('[data-sb-tag-feedback]'); const cands=(cell)=>[...document.querySelectorAll('figure [data-sb-candidate^="'+cell+':"]')].map(e=>e.getAttribute('data-sb-candidate').split(':')[1]).sort().join(''); return {
  sel: q('figure [data-sb-selected]')?.textContent||'',
  fb: (fb?.textContent||'').replace(/\\s+/g,' ').trim(),
  res: (res?.textContent||'').replace(/\\s+/g,' ').trim().slice(0,900),
  resStatus: res?.getAttribute('data-sb-tool-status')||'', resLabel: res?.getAttribute('data-sb-tool-label')||'', resMatched: res?.getAttribute('data-sb-tool-matched')||'',
  cands: { r4c2: cands('r4c2'), r5c3: cands('r5c3'), r9c2: cands('r9c2'), r9c3: cands('r9c3') },
  hist: [...document.querySelectorAll('[data-sb-history-block]')].map(e=>e.textContent.replace(/\\s+/g,' ').trim()),
  tl: [...document.querySelectorAll('[data-sb-history-block]')].map(e=>e.getAttribute('data-sb-history-future')||'now'),
  r9c2Text: (q('figure [data-cell="r9c2"]')?.textContent||'').trim().slice(0,40), r5c3Text: (q('figure [data-cell="r5c3"]')?.textContent||'').trim().slice(0,40)
} })()`);
const shot = await c.send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(`${out}/finned-${tag}.png`, Buffer.from(shot.data, 'base64'));
const res = { tag, base, out, at: new Date().toISOString(), version: ver.version, beforeSel, ...d };
fs.writeFileSync(`${out}/results-${tag}.json`, JSON.stringify(res, null, 1));
console.log(tag, '| ver', ver.version, '| sel:', beforeSel, '| status', d.resStatus, '| matched', d.resMatched, '| fb:', d.fb.slice(0, 130), '| r9c2 cands:', d.cands.r9c2, '| r5c3 cands:', d.cands.r5c3, '| hist:', JSON.stringify(d.hist));
await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
try { child.kill(); } catch {}
process.exit(0);
