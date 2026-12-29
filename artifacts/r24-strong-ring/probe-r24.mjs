// 续二十四 Before/After probe: 数链 → 强链环 删数（同格冲突 / 同色互见）
// Before = 线上 续二十三 22cbe43f4400；After = 本地 续二十四
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => a.startsWith('--') ? [a.slice(2), arr[i + 1] || '1'] : null).filter(Boolean));
const base = args.base; const out = args.out; const tag = args.tag || 'run';
const port = 15600 + Math.floor(Math.random() * 100);
fs.mkdirSync(out, { recursive: true });
const states = {
  A: JSON.parse(fs.readFileSync('/tmp/sudoku-work2/nx56-state3.json', 'utf8')),
  B: JSON.parse(fs.readFileSync('/tmp/sudoku-work2/nx56-state4.json', 'utf8')),
};
const CASES = [
  { key: 'A', state: 'A', picks: ['r5c5:2', 'r5c5:6'], note: '6ad76ad7：选 r5c5:2 + r5c5:6 → 数链' },
  { key: 'B', state: 'B', picks: ['r2c5:2', 'r2c5:4'], note: '5110ff80：选 r2c5:2 + r2c5:4 → 数链' },
];
const page = await openPage({ url: 'about:blank', port, profile: '/tmp/sudoku-work2/chrome-r24-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const { c, ev, mouse, rect } = page;
const results = { tag, base, at: new Date().toISOString(), cases: {} };
const root = base.replace(/\/?$/, '/');
const version = await (await fetch(root + 'version.json', { cache: 'no-store' })).json().catch(() => null);
results.version = version && version.version;
for (const kase of CASES) {
  const st = states[kase.state];
  const editor = { values: st.values, candidates: st.candidates, twoNets: { 'navy-yellow': 'r4c1:8' } };
  const init = `(()=>{ const ls=window.localStorage; ls.clear(); ls.setItem('sudoku-board-web:state:v1', JSON.stringify({v:1,activeId:'Nx56'})); ls.setItem('sudoku-board:edit:v1:web:Nx56:web:0060db5a', JSON.stringify({v:3,base:'0060db5a',editor:${JSON.stringify(editor)},savedAt:Date.now()})); return true })()`;
  // fresh doc with init script
  const { identifier } = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  await c.send('Page.navigate', { url: root + 'v2/?r24=' + Date.now() + '&c=' + kase.key });
  await sleep(2600);
  for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('figure [data-sb-logic-family="chains"]')`)) break; await sleep(250); }
  await sleep(500);
  // click candidate picks
  const pickInfo = [];
  for (const pick of kase.picks) {
    const r = await rect(`figure [data-sb-candidate-hit="${pick}"]`);
    if (!r) { pickInfo.push({ pick, ok: false }); continue; }
    await mouse(r.cx, r.cy); await sleep(350);
    pickInfo.push({ pick, ok: true });
  }
  const sel = await ev(`document.querySelector('figure [data-sb-selected]')?.textContent || ''`);
  const family = await rect('figure [data-sb-logic-family="chains"]');
  if (!family) { console.log('NO family; url=', await ev('location.href'), 'title=', await ev('document.title'), 'body=', (await ev('document.body.innerText')).slice(0, 160)); process.exit(2); }
  await mouse(family.cx, family.cy); await sleep(1000);
  const read = await ev(`(()=>{ const q=(s)=>document.querySelector(s); const cands=(cell)=>[...document.querySelectorAll('figure [data-sb-candidate^="'+cell+':"]')].map(e=>e.getAttribute('data-sb-candidate').split(':')[1]).sort().join(''); return { sel:q('figure [data-sb-selected]')?.textContent||'', fb:q('[data-sb-tag-feedback]')?.textContent||'', res:(q('[data-sb-logic-result]')?.textContent||'').slice(0,900), hist:[...document.querySelectorAll('[data-sb-history-block]')].map(e=>e.textContent.replace(/\\s+/g,' ').trim()).join(' || '), candsR5c5:cands('r5c5'), candsR2c5:cands('r2c5'), candsR9c9:cands('r9c9'), candsR4c1:cands('r4c1'), valsR2c5:q('figure [data-sb-value][data-cell="r2c5"]')?.textContent||'', valsR5c5:q('figure [data-sb-value][data-cell="r5c5"]')?.textContent||'' } })()`);
  const shot = await c.send('Page.captureScreenshot', { format: 'png' });
  const shotPath = `${out}/${kase.key}-${tag}.png`;
  fs.writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
  results.cases[kase.key] = { note: kase.note, picks: pickInfo, selection: sel, ...read, shot: shotPath };
  await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  console.log(kase.key, '| sel:', sel, '| fb:', read.fb.replace(/\n/g, ' ').slice(0, 130), '| r5c5:', read.candsR5c5, '| r2c5:', read.candsR2c5, '| r4c1:', read.candsR4c1);
}

// --- M: mobile 390×844 — 逻辑页「清空所选」+ 极简命中策略（Nx25 全标 → 选 r3c1:9 + r6c3:9 → 数链 = X链/摩天楼）
await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await ev(`(()=>{try{localStorage.clear()}catch(e){}; return true})()`);
await c.send('Page.navigate', { url: root + 'v2/?r24m=' + Date.now() });
await sleep(2600);
for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('figure [data-sb-logic-family="chains"]')`)) break; await sleep(250); }
await sleep(500);
const clickAt = async (sel) => { const r = await rect(sel); if (!r) return false; await mouse(r.cx, r.cy); await sleep(320); return true; };
const clicks = {};
clicks.candidateTab = await clickAt('figure [data-sb-tool="candidate"]');
clicks.fillAll = await clickAt('figure [data-sb-option="candidate:fillAll"]'); await sleep(900);
clicks.toolsTab = await clickAt('figure [data-sb-tool="tools"]'); await sleep(350);
clicks.c1 = await clickAt('figure [data-sb-candidate-hit="r3c1:9"]');
clicks.c2 = await clickAt('figure [data-sb-candidate-hit="r6c3:9"]');
clicks.chains = await clickAt('figure [data-sb-option="family:chains"]'); await sleep(900);
const readMobile = () => ev(`(()=>{ const q=(s)=>document.querySelector(s); const R=(e)=>{ if(!e) return null; const r=e.getBoundingClientRect(); return {t:Math.round(r.top),b:Math.round(r.bottom),l:Math.round(r.left),r:Math.round(r.right),w:Math.round(r.width),h:Math.round(r.height)} }; const mini=q('figure [data-sb-logic-hit-mini]'); const clr=q('figure [data-sb-option="tool:clear"]'); const res=q('figure [data-sb-logic-result]'); const opts=q('figure [data-sb-options]'); return { vw:innerWidth, vh:innerHeight, scrollY:Math.round(scrollY), scrollW:document.documentElement.scrollWidth, mini:mini?{text:mini.textContent.trim(),status:mini.getAttribute('data-sb-logic-hit-status'),names:mini.getAttribute('data-sb-logic-hit-names'),rect:R(mini),role:mini.getAttribute('role')}:null, clear: clr?{text:clr.textContent.trim(),rect:R(clr),disabled:clr.disabled}:null, res: res?{status:res.getAttribute('data-sb-tool-status'),matched:res.getAttribute('data-sb-tool-matched'),rect:R(res)}:null, opts:R(opts), sel:q('figure [data-sb-selected]')?.textContent||'' } })()`);
const m1 = await readMobile();
const shotM = await c.send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(`${out}/M-${tag}.png`, Buffer.from(shotM.data, 'base64'));
let m2 = null;
if (m1.mini && m1.mini.role === 'button') {
  const r = await rect('figure [data-sb-logic-hit-mini]');
  await mouse(r.cx, r.cy); await sleep(1100);
  m2 = await readMobile();
  const shotM2 = await c.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${out}/M-after-click-${tag}.png`, Buffer.from(shotM2.data, 'base64'));
}
results.cases.M = { note: '390×844：Nx25 全标 → 选 r3c1:9 + r6c3:9 → 数链（X链、摩天楼）', clicks, before: m1, afterChipClick: m2 };
console.log('M | mini:', JSON.stringify(m1.mini && { text: m1.mini.text, status: m1.mini.status, rect: m1.mini.rect, role: m1.mini.role }), '| clear:', JSON.stringify(m1.clear && { text: m1.clear.text, rect: m1.clear.rect }), '| res:', JSON.stringify(m1.res && { status: m1.res.status, matched: m1.res.matched, rect: m1.res.rect }), '| scrollY:', m1.scrollY, m2 ? '→ afterClick scrollY '+m2.scrollY+' res '+JSON.stringify(m2.res && m2.res.rect) : '');
fs.writeFileSync(`${out}/results-${tag}.json`, JSON.stringify(results, null, 1));
console.log('saved', `${out}/results-${tag}.json`, 'version', results.version);
try { page.child.kill(); } catch {}
process.exit(0);
